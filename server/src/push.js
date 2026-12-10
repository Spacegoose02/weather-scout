// Severe weather push notifications (Web Push). Each browser or phone that turns
// alerts on stores a subscription for one place. A background loop checks NWS
// alerts for every subscribed place and sends each new alert once.
import fs from 'node:fs';
import path from 'node:path';
import webpush from 'web-push';
import { WINDOW_MIN, dirWord } from '../../shared/lightning.js';
import { cleanRules, evaluateRules, anyRule } from '../../shared/thresholds.js';
import { recapDue, recapPush } from './recap.js';

export const LEVELS = ['warning', 'watch', 'advisory'];
const MAX_SUBSCRIPTIONS = 200;
export const MAX_ALSO_PLACES = 4;
// A "wherever I am" place older than this is not used: the phone may be far away by now.
export const FOLLOW_FRESH_MS = 24 * 3600_000;
const round2 = (n) => Math.round(Number(n) * 100) / 100;
const validPlace = (p) => {
  const lat = round2(p?.lat);
  const lon = round2(p?.lon);
  return Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon, name: String(p?.name || '').slice(0, 80) } : null;
};
// Rough miles between two places, enough to tell "the same town" apart.
const milesApart = (a, b) => {
  const dLat = (a.lat - b.lat) * 69;
  const dLon = (a.lon - b.lon) * 69 * Math.cos(((a.lat + b.lat) / 2) * Math.PI / 180);
  return Math.hypot(dLat, dLon);
};

export function cleanAlsoPlaces(list, main) {
  const out = [];
  for (const p of Array.isArray(list) ? list : []) {
    const v = validPlace(p);
    if (!v) continue;
    if (main && v.lat === main.lat && v.lon === main.lon) continue;
    if (out.some((o) => o.lat === v.lat && o.lon === v.lon)) continue;
    out.push(v);
    if (out.length === MAX_ALSO_PLACES) break;
  }
  return out;
}

// Every place a device gets NWS alerts for: its own place, the extra places and,
// with follow me on, where the device last said it was (if fresh and not already covered).
export function alertTargets(row, now = Date.now()) {
  const main = { lat: row.lat, lon: row.lon, name: row.place_name || '', kind: 'place' };
  const targets = [main];
  let also = [];
  try {
    also = row.also_places ? JSON.parse(row.also_places) : [];
  } catch {
    also = [];
  }
  for (const p of also) targets.push({ ...p, kind: 'also' });
  if (row.follow && row.follow_lat != null && row.follow_at && now - row.follow_at < FOLLOW_FRESH_MS) {
    const here = { lat: row.follow_lat, lon: row.follow_lon, name: row.follow_name || '', kind: 'here' };
    if (!targets.some((t) => milesApart(t, here) < 3)) targets.push(here);
  }
  return targets;
}

export const targetLabel = (t) => (t.kind === 'here' ? (t.name ? `where you are (near ${t.name})` : 'where you are') : t.name);
const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;
// A briefing that could not go out on time (server down) is still sent up to
// this long after the chosen time, and skipped after that.
const BRIEFING_GRACE_MIN = 90;

const minutesOf = (hhmm) => {
  const m = TIME.exec(hhmm || '');
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

// Local date and minutes-after-midnight at a place, from its UTC offset.
export function localClock(offsetSeconds, now = Date.now()) {
  const d = new Date(now + offsetSeconds * 1000);
  return { date: d.toISOString().slice(0, 10), minutes: d.getUTCHours() * 60 + d.getUTCMinutes() };
}

// Is a briefing due for this subscription right now?
export function briefingDue(row, offsetSeconds, now = Date.now()) {
  const at = minutesOf(row.briefing_time);
  if (at == null || offsetSeconds == null) return false;
  const { date, minutes } = localClock(offsetSeconds, now);
  return row.briefing_sent !== date && minutes >= at && minutes < at + BRIEFING_GRACE_MIN;
}

// warning: tornado, severe thunderstorm, flash flood, high wind warnings...
// watch:   tornado watch, winter storm watch...
// advisory: everything else (wind advisory, special weather statement...)
export function alertLevel(alert) {
  // Alerts from outside the US (Canada, MeteoAlarm) say their own level.
  if (['warning', 'watch', 'advisory'].includes(alert.level)) return alert.level;
  const event = alert.event || '';
  if (/warning|emergency/i.test(event) || alert.severity === 'Extreme') return 'warning';
  if (/watch/i.test(event)) return 'watch';
  return 'advisory';
}

// `shelter` is the family's spot from the safety plan ("Shelter: the basement"),
// added under warnings so the notification itself says where to go.
export function alertPayload(alert, place, shelter = '') {
  const where = place ? ` for ${place}` : '';
  const body = alert.headline || alert.kid || 'The National Weather Service issued an alert.';
  return {
    title: `${alertLevel(alert) === 'warning' ? '⚠️ ' : ''}${alert.event}${where}`,
    body: shelter ? `${shelter}. ${body}` : body,
    tag: `alert:${alert.id}`,
    url: shelter ? '/?shelter=1' : '/',
    requireInteraction: alertLevel(alert) === 'warning',
  };
}

const ago = (min) => (min <= 0 ? 'just now' : `${min} minute${min === 1 ? '' : 's'} ago`);

// "Lightning 4 miles away": sent once when a storm's lightning first comes inside the circle.
export function lightningPayload(near, place) {
  const s = near.nearest;
  const miles = s.miles < 1 ? 'less than 1 mile' : `${Math.round(s.miles)} mile${Math.round(s.miles) === 1 ? '' : 's'}`;
  const where = place ? ` of ${place}` : '';
  return {
    title: `⚡ Lightning ${s.miles < 1 ? 'overhead' : `${Math.round(s.miles)} mi away`}`,
    body: `Lightning struck ${miles} ${dirWord(s.dir)}${where} ${ago(s.ageMin)}. Head indoors and stay in until 30 minutes after the last thunder.`.replace(/\s+/g, ' '),
    tag: 'lightning',
    url: '/?lightning=1',
    requireInteraction: s.miles <= 10,
  };
}

// The 30-30 rule's second half: 30 minutes with no lightning inside the circle.
export function lightningClearPayload(miles, place) {
  return {
    title: '✅ Lightning all clear',
    body: `No lightning within ${miles} miles${place ? ` of ${place}` : ''} for ${WINDOW_MIN} minutes. It is OK to head back outside. If you hear thunder again, go back in.`,
    tag: 'lightning',
    url: '/?lightning=1',
    requireInteraction: false,
  };
}

// VAPID keys identify this server to the browsers' push services. They come from
// the environment, or are generated once and kept in the data volume.
export function loadVapid(cfg) {
  const { env } = cfg;
  if (env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY) return { publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY };
  const file = path.join(cfg.dataDir, '.vapid.json');
  try {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (saved.publicKey && saved.privateKey) return saved;
  } catch { /* first start */ }
  const keys = webpush.generateVAPIDKeys();
  fs.mkdirSync(cfg.dataDir, { recursive: true });
  fs.writeFileSync(file, JSON.stringify(keys), { mode: 0o600 });
  return keys;
}

function vapidSubject(cfg) {
  if (cfg.env.VAPID_SUBJECT) return cfg.env.VAPID_SUBJECT;
  const email = cfg.nwsUserAgent.match(/[\w.+-]+@[\w-]+\.[\w.-]+/)?.[0];
  return email ? `mailto:${email}` : 'mailto:weather-scout@localhost';
}

function parseRules(s) {
  if (!s) return null;
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}

// Tapping the briefing opens the app on that device's briefing place.
export const briefingLink = (row) => `/?${new URLSearchParams({ briefing: '1', lat: row.lat, lon: row.lon, place: row.place_name || '' })}`;

export class PushService {
  constructor(db, cfg, { send = webpush.sendNotification.bind(webpush), log = console } = {}) {
    this.db = db;
    this.cfg = cfg;
    this.log = log;
    this.vapid = loadVapid(cfg);
    this.send = send;
    this.options = { vapidDetails: { subject: vapidSubject(cfg), ...this.vapid }, TTL: 6 * 3600 };
  }

  get publicKey() {
    return this.vapid.publicKey;
  }

  subscribe({ subscription, place, levels, briefingTime, lightningMiles, rules, units, alsoPlaces, follow, here }, userId = null) {
    const { endpoint, keys } = subscription || {};
    if (!/^https:\/\//.test(endpoint || '') || !keys?.p256dh || !keys?.auth) throw Object.assign(new Error('That is not a valid push subscription.'), { statusCode: 400 });
    const lv = (levels || ['warning']).filter((l) => LEVELS.includes(l));
    const briefing = briefingTime ? (TIME.test(briefingTime) ? briefingTime : null) : null;
    if (briefingTime && !briefing) throw Object.assign(new Error('Pick a time for the morning briefing, like 07:00.'), { statusCode: 400 });
    const lightning = Number.isInteger(lightningMiles) && lightningMiles > 0 ? Math.min(100, lightningMiles) : null;
    const personal = cleanRules(rules, units);
    if (!lv.length && !briefing && !lightning && !personal) throw Object.assign(new Error('Pick at least one kind of alert, or the morning briefing.'), { statusCode: 400 });
    const lat = Math.round(Number(place?.lat) * 100) / 100;
    const lon = Math.round(Number(place?.lon) * 100) / 100;
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) throw Object.assign(new Error('Pick a place for alerts.'), { statusCode: 400 });
    const name = String(place?.name || '').slice(0, 80);
    const also = cleanAlsoPlaces(alsoPlaces, { lat, lon });
    const followOn = follow ? 1 : 0;
    const herePlace = followOn ? validPlace(here) : null;
    const exists = this.db.prepare('SELECT 1 FROM push_subscriptions WHERE endpoint = ?').get(endpoint);
    if (!exists && this.count() >= MAX_SUBSCRIPTIONS) throw Object.assign(new Error('This server has too many devices signed up for alerts.'), { statusCode: 429 });
    // Changing the place or time clears the stored offset and "sent today" mark,
    // so a new time later today still gets its briefing.
    this.db.prepare(`
      INSERT INTO push_subscriptions (endpoint, p256dh, auth, user_id, lat, lon, place_name, levels, briefing_time, lightning_miles, rules, also_places, follow)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(endpoint) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth, user_id = excluded.user_id,
        utc_offset = CASE WHEN lat = excluded.lat AND lon = excluded.lon THEN utc_offset ELSE NULL END,
        briefing_sent = CASE WHEN briefing_time IS excluded.briefing_time AND lat = excluded.lat AND lon = excluded.lon THEN briefing_sent ELSE NULL END,
        lightning_alert_at = CASE WHEN lat = excluded.lat AND lon = excluded.lon AND lightning_miles IS excluded.lightning_miles THEN lightning_alert_at ELSE NULL END,
        lat = excluded.lat, lon = excluded.lon, place_name = excluded.place_name, levels = excluded.levels, briefing_time = excluded.briefing_time,
        lightning_miles = excluded.lightning_miles, rules = excluded.rules, also_places = excluded.also_places, follow = excluded.follow,
        follow_lat = CASE WHEN excluded.follow = 1 THEN follow_lat ELSE NULL END, follow_lon = CASE WHEN excluded.follow = 1 THEN follow_lon ELSE NULL END,
        follow_name = CASE WHEN excluded.follow = 1 THEN follow_name ELSE NULL END, follow_at = CASE WHEN excluded.follow = 1 THEN follow_at ELSE NULL END
    `).run(endpoint, keys.p256dh, keys.auth, userId, lat, lon, name, JSON.stringify(lv), briefing, lightning, personal ? JSON.stringify(personal) : null, also.length ? JSON.stringify(also) : null, followOn);
    if (herePlace) this.setLocation(endpoint, herePlace);
    return this.status(endpoint);
  }

  // Follow me: the device says where it is now. Ignored unless follow me is on.
  setLocation(endpoint, place, now = Date.now()) {
    const p = validPlace(place);
    if (!p) throw Object.assign(new Error('That is not a place.'), { statusCode: 400 });
    const row = this.db.prepare('SELECT follow FROM push_subscriptions WHERE endpoint = ?').get(endpoint);
    if (!row) throw Object.assign(new Error('This device is not signed up for alerts.'), { statusCode: 404 });
    if (!row.follow) return { ...this.status(endpoint), updated: false };
    this.db.prepare('UPDATE push_subscriptions SET follow_lat = ?, follow_lon = ?, follow_name = ?, follow_at = ? WHERE endpoint = ?').run(p.lat, p.lon, p.name || null, now, endpoint);
    return { ...this.status(endpoint), updated: true };
  }

  status(endpoint) {
    const r = this.db.prepare('SELECT lat, lon, place_name, levels, last_sent_at, briefing_time, lightning_miles, rules, also_places, follow, follow_lat, follow_lon, follow_name, follow_at FROM push_subscriptions WHERE endpoint = ?').get(endpoint);
    if (!r) return { subscribed: false };
    let also = [];
    try {
      also = r.also_places ? JSON.parse(r.also_places) : [];
    } catch {
      also = [];
    }
    return {
      subscribed: true, place: { lat: r.lat, lon: r.lon, name: r.place_name }, levels: JSON.parse(r.levels), lastSentAt: r.last_sent_at,
      briefingTime: r.briefing_time || null, lightningMiles: r.lightning_miles || null, rules: parseRules(r.rules),
      alsoPlaces: also, follow: !!r.follow,
      here: r.follow && r.follow_lat != null ? { lat: r.follow_lat, lon: r.follow_lon, name: r.follow_name || '', at: r.follow_at ? new Date(r.follow_at).toISOString() : null } : null,
    };
  }

  unsubscribe(endpoint) {
    return this.db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').run(endpoint).changes > 0;
  }

  count() {
    return this.db.prepare('SELECT COUNT(*) AS n FROM push_subscriptions').get().n;
  }

  lightningCount() {
    return this.db.prepare('SELECT COUNT(*) AS n FROM push_subscriptions WHERE lightning_miles > 0').get().n;
  }

  async deliver(row, payload) {
    try {
      await this.send({ endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } }, JSON.stringify(payload), { ...this.options, urgency: payload.requireInteraction ? 'high' : 'normal' });
      this.db.prepare("UPDATE push_subscriptions SET last_sent_at = datetime('now') WHERE id = ?").run(row.id);
      return true;
    } catch (err) {
      // 404/410: the browser dropped this subscription (app removed, permission revoked).
      if (err.statusCode === 404 || err.statusCode === 410) {
        this.db.prepare('DELETE FROM push_subscriptions WHERE id = ?').run(row.id);
      } else {
        this.log.warn?.({ err: err.message, status: err.statusCode }, 'push send failed');
      }
      return false;
    }
  }

  async test(endpoint) {
    const row = this.db.prepare('SELECT * FROM push_subscriptions WHERE endpoint = ?').get(endpoint);
    if (!row) throw Object.assign(new Error('This device is not signed up for alerts.'), { statusCode: 404 });
    const ok = await this.deliver(row, {
      title: '🦝 Rocky here!',
      body: `Weather alerts are on for ${row.place_name || 'your place'}. I'll ping you when the weather service sends one.`,
      tag: 'test',
      url: '/',
    });
    if (!ok) throw Object.assign(new Error('The push service did not accept the test. Try turning alerts off and on again.'), { statusCode: 502 });
    return { ok };
  }

  async testBriefing(endpoint, getBriefing) {
    const row = this.db.prepare('SELECT s.*, u.display_name FROM push_subscriptions s LEFT JOIN users u ON u.id = s.user_id WHERE s.endpoint = ?').get(endpoint);
    if (!row) throw Object.assign(new Error('This device is not signed up for notifications.'), { statusCode: 404 });
    const { briefing: b } = await getBriefing({ lat: row.lat, lon: row.lon, place: row.place_name, name: row.display_name || '' });
    const ok = await this.deliver(row, { title: b.title, body: b.short, tag: 'briefing', url: briefingLink(row) });
    if (!ok) throw Object.assign(new Error('The push service did not accept the test. Try turning notifications off and on again.'), { statusCode: 502 });
    return { ok, briefing: b };
  }

  // One pass: fetch alerts once per place (each device's place, its extra places and,
  // with follow me, where it is now) and send anything new. An alert covering two of
  // a device's places goes out once.
  async check(getAlerts, now = Date.now()) {
    const rows = this.db.prepare('SELECT * FROM push_subscriptions').all();
    const places = new Map();
    for (const r of rows) {
      for (const t of alertTargets(r, now)) {
        const k = `${t.lat},${t.lon}`;
        if (!places.has(k)) places.set(k, []);
        places.get(k).push({ sub: r, target: t });
      }
    }
    const sentBefore = this.db.prepare('SELECT 1 FROM push_sent WHERE subscription_id = ? AND alert_id = ?');
    const markSent = this.db.prepare('INSERT OR IGNORE INTO push_sent (subscription_id, alert_id) VALUES (?, ?)');
    let sent = 0;
    for (const [k, list] of places) {
      const [lat, lon] = k.split(',').map(Number);
      let alerts;
      try {
        alerts = (await getAlerts({ lat, lon })).alerts || [];
      } catch (err) {
        this.log.warn?.({ err: err.message, place: k }, 'push: could not fetch alerts');
        continue;
      }
      for (const { sub, target } of list) {
        const levels = JSON.parse(sub.levels);
        for (const a of alerts) {
          if (!a.id || !levels.includes(alertLevel(a)) || sentBefore.get(sub.id, a.id)) continue;
          markSent.run(sub.id, a.id);
          // The family shelter spot only makes sense at home or wherever the phone is now.
          const shelter = target.kind === 'also' ? '' : this.shelterFor?.(a) || '';
          if (await this.deliver(sub, alertPayload(a, targetLabel(target), shelter))) sent++;
        }
      }
    }
    this.db.prepare("DELETE FROM push_sent WHERE sent_at < datetime('now', '-7 days')").run();
    return { places: places.size, sent };
  }

  // Rocky's morning briefing. getBriefing({ lat, lon, place, name }) returns
  // { utcOffsetSeconds, briefing } for a place (the forecast is cached, so this is cheap).
  // A place is only looked up when one of its devices might be due.
  async checkBriefings(getBriefing, now = Date.now()) {
    const rows = this.db.prepare(`
      SELECT s.*, u.display_name FROM push_subscriptions s LEFT JOIN users u ON u.id = s.user_id
      WHERE s.briefing_time IS NOT NULL
    `).all();
    const places = new Map();
    for (const r of rows) {
      // Unknown offset: look it up. Known: only when the clock says it is time.
      if (r.utc_offset != null && !briefingDue(r, r.utc_offset, now)) continue;
      const k = `${r.lat},${r.lon}`;
      if (!places.has(k)) places.set(k, []);
      places.get(k).push(r);
    }
    const setOffset = this.db.prepare('UPDATE push_subscriptions SET utc_offset = ? WHERE id = ?');
    const markSent = this.db.prepare('UPDATE push_subscriptions SET briefing_sent = ? WHERE id = ?');
    let sent = 0;
    for (const [k, subs] of places) {
      const [lat, lon] = k.split(',').map(Number);
      let offset;
      for (const sub of subs) {
        let b;
        try {
          b = await getBriefing({ lat, lon, place: sub.place_name, name: sub.display_name || '' });
        } catch (err) {
          this.log.warn?.({ err: err.message, place: k }, 'push: could not build the morning briefing');
          break;
        }
        offset = b.utcOffsetSeconds ?? 0;
        if (sub.utc_offset !== offset) setOffset.run(offset, sub.id);
        if (!briefingDue(sub, offset, now)) continue;
        markSent.run(localClock(offset, now).date, sub.id);
        const payload = { title: b.briefing.title, body: b.briefing.short, tag: 'briefing', url: briefingLink(sub), requireInteraction: false };
        if (await this.deliver(sub, payload)) sent++;
      }
    }
    return { places: places.size, sent };
  }

  // Lightning near each device's place: one alert when strikes first come inside
  // its circle (fresh ones, last 10 minutes), then one all-clear after 30 quiet
  // minutes. Nothing is sent while the lightning data itself is stale, so an
  // outage never looks like an all-clear.
  async checkLightning(lightning, now = Date.now()) {
    if (!lightning?.enabled || !lightning.healthy()) return { sent: 0, skipped: true };
    const rows = this.db.prepare('SELECT * FROM push_subscriptions WHERE lightning_miles > 0').all();
    const setAlert = this.db.prepare('UPDATE push_subscriptions SET lightning_alert_at = ?, lightning_last_strike = ? WHERE id = ?');
    let sent = 0;
    for (const sub of rows) {
      const near = lightning.near({ lat: sub.lat, lon: sub.lon }, sub.lightning_miles);
      const newest = near.newest?.t ?? null;
      if (sub.lightning_alert_at == null) {
        if (!near.last10 || !near.nearest) continue;
        setAlert.run(now, newest, sub.id);
        if (await this.deliver(sub, lightningPayload(near, sub.place_name))) sent++;
        continue;
      }
      const last = Math.max(sub.lightning_last_strike || 0, newest || 0, sub.lightning_alert_at);
      if (now - last >= WINDOW_MIN * 60_000) {
        setAlert.run(null, null, sub.id);
        if (await this.deliver(sub, lightningClearPayload(sub.lightning_miles, sub.place_name))) sent++;
      } else if (last !== sub.lightning_last_strike) {
        setAlert.run(sub.lightning_alert_at, last, sub.id);
      }
    }
    return { sent };
  }

  // Personal alerts (rain soon, frost, gusts, heat, snow, aurora). getForecast({ lat, lon, units })
  // is the server's cached forecast; getAurora(place, fc) the aurora outlook (optional).
  // Each event goes out once per device, keyed in push_sent like NWS alerts.
  async checkRules(getForecast, getAurora, now = Date.now()) {
    const rows = this.db.prepare('SELECT * FROM push_subscriptions WHERE rules IS NOT NULL').all();
    const groups = new Map();
    for (const r of rows) {
      const rules = parseRules(r.rules);
      if (!anyRule(rules)) continue;
      const k = `${r.lat},${r.lon},${rules.units}`;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push({ sub: r, rules });
    }
    const sentBefore = this.db.prepare('SELECT 1 FROM push_sent WHERE subscription_id = ? AND alert_id = ?');
    const markSent = this.db.prepare('INSERT OR IGNORE INTO push_sent (subscription_id, alert_id) VALUES (?, ?)');
    let sent = 0;
    for (const [k, list] of groups) {
      const [lat, lon, units] = k.split(',');
      const place = { lat: Number(lat), lon: Number(lon), units };
      let fc;
      try {
        fc = await getForecast(place);
      } catch (err) {
        this.log.warn?.({ err: err.message, place: k }, 'push: could not fetch the forecast for personal alerts');
        continue;
      }
      let aurora = null;
      if (getAurora && list.some((x) => x.rules.aurora)) {
        try {
          aurora = await getAurora(place, fc);
        } catch {
          aurora = null;
        }
      }
      // A storm cell on the radar heading for this place (optional).
      let cell = null;
      if (this.cellsFor && list.some((x) => x.rules.cell)) {
        try {
          cell = await this.cellsFor(place);
        } catch {
          cell = null;
        }
      }
      for (const { sub, rules } of list) {
        for (const ev of evaluateRules(fc, rules, { now, aurora, cell })) {
          const id = `rule:${ev.key}`;
          if (sentBefore.get(sub.id, id)) continue;
          markSent.run(sub.id, id);
          const payload = {
            title: ev.title,
            body: ev.body.replace('{place}', sub.place_name || 'you'),
            tag: `rule:${ev.rule}`,
            url: ev.url || '/',
            requireInteraction: false,
          };
          if (await this.deliver(sub, payload)) sent++;
        }
      }
      // The weekly family recap, Sunday evening at the place.
      const recapDate = this.recapFor ? recapDue(fc.utcOffsetSeconds, now) : null;
      if (recapDate) {
        let recap;
        for (const { sub, rules } of list) {
          const id = `rule:recap:${recapDate}`;
          if (!rules.recap || sentBefore.get(sub.id, id)) continue;
          try {
            recap ||= await this.recapFor(place, { now });
          } catch (err) {
            this.log.warn?.({ err: err.message, place: k }, 'push: could not build the weekly recap');
            break;
          }
          markSent.run(sub.id, id);
          if (await this.deliver(sub, recapPush(recap, sub.place_name))) sent++;
        }
      }
    }
    return { places: groups.size, sent };
  }

  // Send one event to every device that turned a personal alert on (school closings),
  // once per device per key.
  async broadcastRule(rule, key, payload) {
    const rows = this.db.prepare('SELECT * FROM push_subscriptions WHERE rules IS NOT NULL').all();
    const sentBefore = this.db.prepare('SELECT 1 FROM push_sent WHERE subscription_id = ? AND alert_id = ?');
    const markSent = this.db.prepare('INSERT OR IGNORE INTO push_sent (subscription_id, alert_id) VALUES (?, ?)');
    let sent = 0;
    for (const sub of rows) {
      if (!parseRules(sub.rules)?.[rule] || sentBefore.get(sub.id, key)) continue;
      markSent.run(sub.id, key);
      if (await this.deliver(sub, payload)) sent++;
    }
    return { sent };
  }

  start(getAlerts, everyMs, getBriefing, lightning, getForecast, getAurora) {
    const run = () => this.check(getAlerts).catch((err) => this.log.error?.(err, 'push check failed'));
    this.timer = setInterval(run, everyMs);
    this.timer.unref?.();
    setTimeout(run, 5000).unref?.();
    if (getBriefing) {
      const brief = () => this.checkBriefings(getBriefing).catch((err) => this.log.error?.(err, 'briefing check failed'));
      this.briefTimer = setInterval(brief, 60_000);
      this.briefTimer.unref?.();
      setTimeout(brief, 8000).unref?.();
    }
    if (getForecast) {
      const rules = () => this.checkRules(getForecast, getAurora).catch((err) => this.log.error?.(err, 'personal alert check failed'));
      this.rulesTimer = setInterval(rules, 5 * 60_000);
      this.rulesTimer.unref?.();
      setTimeout(rules, 12_000).unref?.();
    }
    if (lightning) {
      const bolt = () => this.checkLightning(lightning).catch((err) => this.log.error?.(err, 'lightning alert check failed'));
      this.boltTimer = setInterval(bolt, 60_000);
      this.boltTimer.unref?.();
    }
  }

  stop() {
    clearInterval(this.timer);
    clearInterval(this.briefTimer);
    clearInterval(this.boltTimer);
    clearInterval(this.rulesTimer);
  }
}
