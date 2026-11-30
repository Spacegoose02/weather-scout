// Outbound webhooks for smart homes and scripts: Weather Scout POSTs a small
// JSON message to a URL (a Home Assistant webhook trigger, Node-RED, n8n, IFTTT,
// a script) when something happens at a place:
//  - "alert": a new NWS (or Canada/MeteoAlarm) warning, watch or advisory
//  - "threshold": one of the personal-alert rules (frost tonight, gusts at your
//    number, heat, rain in the next hour, snow, storm heading your way...)
//  - "lightning": lightning inside the chosen distance, then "lightning_clear"
// Each event goes to each webhook once. With a secret, the body is signed:
// X-WeatherScout-Signature: sha256=<hex HMAC of the raw body>.
import crypto from 'node:crypto';
import { LEVELS, alertLevel } from './push.js';
import { cleanRules, evaluateRules, anyRule } from '../../shared/thresholds.js';
import { WINDOW_MIN } from '../../shared/lightning.js';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS webhooks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  url TEXT NOT NULL,
  secret TEXT,
  lat REAL NOT NULL,
  lon REAL NOT NULL,
  place_name TEXT,
  levels TEXT NOT NULL DEFAULT '[]',
  rules TEXT,
  lightning_miles INTEGER,
  lightning_at INTEGER,
  lightning_last INTEGER,
  enabled INTEGER NOT NULL DEFAULT 1,
  last_at TEXT,
  last_status TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS webhook_sent (
  webhook_id INTEGER NOT NULL REFERENCES webhooks(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  sent_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (webhook_id, key)
);`;

export const MAX_WEBHOOKS = 20;
const bad = (msg) => Object.assign(new Error(msg), { statusCode: 400 });

export function sign(secret, body) {
  return `sha256=${crypto.createHmac('sha256', secret).update(body).digest('hex')}`;
}

export function cleanWebhook(input, units) {
  const name = String(input?.name || '').trim().slice(0, 60);
  if (!name) throw bad('Give the webhook a name.');
  let url;
  try {
    url = new URL(String(input?.url || ''));
  } catch {
    throw bad('That is not a web address.');
  }
  if (!/^https?:$/.test(url.protocol)) throw bad('The address must start with http:// or https://.');
  const lat = Math.round(Number(input?.place?.lat) * 100) / 100;
  const lon = Math.round(Number(input?.place?.lon) * 100) / 100;
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) throw bad('Pick a place.');
  const levels = (Array.isArray(input?.levels) ? input.levels : []).filter((l) => LEVELS.includes(l));
  // Automations usually want events at night too, so quiet hours are off unless asked for.
  const rules = cleanRules(input?.rules ? { quiet: false, ...input.rules } : null, units);
  const miles = Number(input?.lightningMiles);
  const lightning = Number.isInteger(miles) && miles > 0 ? Math.min(100, miles) : null;
  if (!levels.length && !anyRule(rules) && !lightning) throw bad('Pick at least one thing to send.');
  const secret = input?.secret === undefined ? undefined : String(input.secret || '').slice(0, 200);
  return { name, url: url.toString(), lat, lon, placeName: String(input?.place?.name || '').slice(0, 80), levels, rules, lightning, secret, enabled: input?.enabled !== false };
}

export class WebhookService {
  constructor(db, { fetchImpl = fetch, log = console, units = 'imperial' } = {}) {
    Object.assign(this, { db, fetchImpl, log, units });
    db.exec(SCHEMA);
  }

  lightningCount() {
    return this.db.prepare('SELECT COUNT(*) AS n FROM webhooks WHERE enabled = 1 AND lightning_miles > 0').get().n;
  }

  list() {
    return this.db.prepare('SELECT * FROM webhooks ORDER BY id').all().map((r) => this.view(r));
  }

  view(r) {
    return {
      id: r.id, name: r.name, url: r.url, hasSecret: !!r.secret, place: { lat: r.lat, lon: r.lon, name: r.place_name || '' },
      levels: JSON.parse(r.levels || '[]'), rules: r.rules ? JSON.parse(r.rules) : null, lightningMiles: r.lightning_miles || null,
      enabled: !!r.enabled, lastAt: r.last_at, lastStatus: r.last_status,
    };
  }

  get(id) {
    const r = this.db.prepare('SELECT * FROM webhooks WHERE id = ?').get(id);
    if (!r) throw Object.assign(new Error('No such webhook.'), { statusCode: 404 });
    return r;
  }

  create(input) {
    const w = cleanWebhook(input, input?.rules?.units || this.units);
    if (this.db.prepare('SELECT COUNT(*) AS n FROM webhooks').get().n >= MAX_WEBHOOKS) throw bad(`Up to ${MAX_WEBHOOKS} webhooks.`);
    const r = this.db.prepare(`INSERT INTO webhooks (name, url, secret, lat, lon, place_name, levels, rules, lightning_miles, enabled)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(w.name, w.url, w.secret || null, w.lat, w.lon, w.placeName, JSON.stringify(w.levels), w.rules ? JSON.stringify(w.rules) : null, w.lightning, w.enabled ? 1 : 0);
    return this.view(this.get(Number(r.lastInsertRowid)));
  }

  update(id, input) {
    const old = this.view(this.get(id));
    const merged = { ...old, ...input, place: input.place || old.place, rules: input.rules === undefined ? old.rules : input.rules };
    const w = cleanWebhook(merged, merged.rules?.units || this.units);
    // A blank secret field leaves the saved secret alone; secret: null removes it.
    const secret = input.secret === null ? null : input.secret ? w.secret : this.get(id).secret;
    this.db.prepare(`UPDATE webhooks SET name = ?, url = ?, secret = ?, lat = ?, lon = ?, place_name = ?, levels = ?, rules = ?, lightning_miles = ?, enabled = ? WHERE id = ?`)
      .run(w.name, w.url, secret, w.lat, w.lon, w.placeName, JSON.stringify(w.levels), w.rules ? JSON.stringify(w.rules) : null, w.lightning, w.enabled ? 1 : 0, id);
    return this.view(this.get(id));
  }

  remove(id) {
    this.get(id);
    this.db.prepare('DELETE FROM webhooks WHERE id = ?').run(id);
    return { ok: true };
  }

  async deliver(row, payload) {
    const body = JSON.stringify({ source: 'weather-scout', place: { name: row.place_name || '', lat: row.lat, lon: row.lon }, sentAt: new Date().toISOString(), ...payload });
    const headers = { 'content-type': 'application/json', 'user-agent': 'WeatherScout-Webhook/1', 'x-weatherscout-event': payload.event };
    if (row.secret) headers['x-weatherscout-signature'] = sign(row.secret, body);
    let status;
    try {
      const res = await this.fetchImpl(row.url, { method: 'POST', headers, body, signal: AbortSignal.timeout(10_000) });
      status = res.ok ? `ok ${res.status}` : `failed ${res.status}`;
      return { ok: res.ok, status };
    } catch (err) {
      status = `failed: ${err.message}`.slice(0, 120);
      this.log.warn?.({ err: err.message, webhook: row.id }, 'webhook failed');
      return { ok: false, status };
    } finally {
      this.db.prepare("UPDATE webhooks SET last_at = datetime('now'), last_status = ? WHERE id = ?").run(status, row.id);
    }
  }

  async test(id) {
    const row = this.get(id);
    const r = await this.deliver(row, { event: 'test', title: '🦝 Test from Weather Scout', message: `Webhook "${row.name}" works. Real events for ${row.place_name || 'this place'} will look like this.` });
    if (!r.ok) throw Object.assign(new Error(`The webhook did not accept it (${r.status}).`), { statusCode: 502 });
    return r;
  }

  once(row, key) {
    const hit = this.db.prepare('SELECT 1 FROM webhook_sent WHERE webhook_id = ? AND key = ?').get(row.id, key);
    if (hit) return false;
    this.db.prepare('INSERT OR IGNORE INTO webhook_sent (webhook_id, key) VALUES (?, ?)').run(row.id, key);
    return true;
  }

  /**
   * One pass over every webhook. deps: { getAlerts(place), getForecast(place with units),
   * getAurora?(place, fc), cellsFor?(place), lightning? }.
   */
  async check({ getAlerts, getForecast, getAurora, cellsFor, lightning }, now = Date.now()) {
    const rows = this.db.prepare('SELECT * FROM webhooks WHERE enabled = 1').all();
    let sent = 0;
    for (const row of rows) {
      const place = { lat: row.lat, lon: row.lon };
      const levels = JSON.parse(row.levels || '[]');
      if (levels.length && getAlerts) {
        try {
          for (const a of (await getAlerts(place)).alerts || []) {
            const level = alertLevel(a);
            if (!a.id || !levels.includes(level) || !this.once(row, `alert:${a.id}`)) continue;
            const r = await this.deliver(row, {
              event: 'alert', level, title: a.event, message: a.headline || a.event,
              alert: { id: a.id, event: a.event, severity: a.severity, urgency: a.urgency, headline: a.headline, areaDesc: a.areaDesc, onset: a.onset, ends: a.ends, instruction: a.instruction || '' },
            });
            if (r.ok) sent++;
          }
        } catch (err) {
          this.log.warn?.({ err: err.message, webhook: row.id }, 'webhook: alerts failed');
        }
      }
      const rules = row.rules ? JSON.parse(row.rules) : null;
      if (anyRule(rules) && getForecast) {
        try {
          const fc = await getForecast({ ...place, units: rules.units });
          const aurora = rules.aurora && getAurora ? await getAurora(place, fc).catch(() => null) : null;
          const cell = rules.cell && cellsFor ? await Promise.resolve(cellsFor(place)).catch(() => null) : null;
          for (const ev of evaluateRules(fc, rules, { now, aurora, cell })) {
            if (!this.once(row, `rule:${ev.key}`)) continue;
            const r = await this.deliver(row, { event: 'threshold', rule: ev.rule, key: ev.key, title: ev.title, message: ev.body.replace('{place}', row.place_name || 'your place') });
            if (r.ok) sent++;
          }
        } catch (err) {
          this.log.warn?.({ err: err.message, webhook: row.id }, 'webhook: rules failed');
        }
      }
      if (row.lightning_miles && lightning?.enabled && lightning.healthy?.()) {
        const near = lightning.near(place, row.lightning_miles);
        const newest = near.newest?.t ?? null;
        const set = this.db.prepare('UPDATE webhooks SET lightning_at = ?, lightning_last = ? WHERE id = ?');
        if (row.lightning_at == null) {
          if (near.last10 && near.nearest) {
            set.run(now, newest, row.id);
            const miles = Math.round(near.nearest.miles ?? 0);
            const r = await this.deliver(row, { event: 'lightning', title: '⚡ Lightning nearby', message: `Lightning struck about ${miles} miles from ${row.place_name || 'your place'}.`, lightning: { miles, strikes10min: near.last10 } });
            if (r.ok) sent++;
          }
        } else {
          const last = Math.max(row.lightning_last || 0, newest || 0, row.lightning_at);
          if (now - last >= WINDOW_MIN * 60_000) {
            set.run(null, null, row.id);
            const r = await this.deliver(row, { event: 'lightning_clear', title: '✅ Lightning all clear', message: `No lightning within ${row.lightning_miles} miles for ${WINDOW_MIN} minutes.` });
            if (r.ok) sent++;
          } else if (last !== row.lightning_last) set.run(row.lightning_at, last, row.id);
        }
      }
    }
    this.db.prepare("DELETE FROM webhook_sent WHERE sent_at < datetime('now', '-7 days')").run();
    return { webhooks: rows.length, sent };
  }

  start(deps, everyMs) {
    this.stop();
    const run = () => this.check(deps).catch((err) => this.log.error?.(err, 'webhook check failed'));
    this.timer = setInterval(run, everyMs);
    this.timer.unref?.();
    setTimeout(run, 20_000).unref?.();
  }

  stop() {
    clearInterval(this.timer);
    this.timer = null;
  }
}

export function registerWebhooks(app, { webhooks, requireAdmin }) {
  const idParam = { params: { type: 'object', properties: { id: { type: 'integer' } } } };
  app.get('/api/admin/webhooks', { preHandler: requireAdmin }, async () => ({ webhooks: webhooks.list(), levels: LEVELS }));
  app.post('/api/admin/webhooks', { preHandler: requireAdmin }, async (req, reply) => reply.code(201).send(webhooks.create(req.body || {})));
  app.patch('/api/admin/webhooks/:id', { preHandler: requireAdmin, schema: idParam }, async (req) => webhooks.update(req.params.id, req.body || {}));
  app.delete('/api/admin/webhooks/:id', { preHandler: requireAdmin, schema: idParam }, async (req) => webhooks.remove(req.params.id));
  app.post('/api/admin/webhooks/:id/test', { preHandler: requireAdmin, schema: idParam }, async (req) => webhooks.test(req.params.id));
}
