// Kid citizen science: rain gauge and snow ruler readings, sky cover and
// "what's falling" reports. Each reading is saved for the family (kept a year),
// checked against the weather model on the spot, and comes back with the real
// science program that takes that kind of report (CoCoRaHS, mPING, NASA GLOBE).
import { SCIENCE_KINDS, SKY_COVER, FALLING_IDS, CLOUD_IDS, PROGRAMS, compareReading, reportLine, scienceStreak } from '../../shared/science.js';
import { sumHours, hourAt } from './week.js';
import { dayAt } from './homeday.js';

const DAY = 86_400_000;
const KEEP_DAYS = 366;
const GAP_MS = 5 * 60_000; // one reading of each kind every 5 minutes
const FAMILY_DAYS = 7;
const MAX_PER_USER = 2000;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS science_obs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  day TEXT NOT NULL,
  data TEXT NOT NULL,
  units TEXT NOT NULL,
  lat REAL NOT NULL,
  lon REAL NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS science_obs_user ON science_obs(user_id, created_at);
CREATE INDEX IF NOT EXISTS science_obs_time ON science_obs(created_at);
`;

const bad = (msg, code = 400) => Object.assign(new Error(msg), { statusCode: code });
const r2 = (n) => Math.round(n * 100) / 100; // about half a mile: not anyone's front door
const firstName = (s) => (s || 'Someone').split(/\s+/)[0];

// Check and tidy one reading from the app. Returns { kind, reading }.
export function cleanReading(body) {
  const kind = body?.kind;
  if (!SCIENCE_KINDS[kind]) throw bad('Pick what you measured.');
  const metric = body.units === 'metric';
  if (kind === 'rain' || kind === 'snow') {
    const v = Number(body.value);
    const max = kind === 'rain' ? (metric ? 500 : 20) : (metric ? 250 : 100);
    if (!Number.isFinite(v) || v < 0 || v > max) throw bad(kind === 'rain' ? 'Type how much rain is in the gauge, like 0.25.' : 'Type how much new snow you measured, like 2.5.');
    return { kind, reading: { value: Math.round(v * 100) / 100 } };
  }
  if (kind === 'sky') {
    if (!SKY_COVER.some((c) => c.id === body.cover)) throw bad('Pick how much of the sky is cloudy.');
    const clouds = [...new Set((Array.isArray(body.clouds) ? body.clouds : []).filter((c) => CLOUD_IDS.includes(c)))].slice(0, 5);
    return { kind, reading: { cover: body.cover, clouds } };
  }
  if (!FALLING_IDS.includes(body.type)) throw bad('Pick what is falling.');
  return { kind, reading: { type: body.type } };
}

// The weather model's view, from the week data (same units) and the forecast's current weather code.
export function modelView(kind, week, fc, now = Date.now()) {
  if (kind === 'rain') return { precip24: sumHours(week?.hours, 'precip', now - DAY, now) };
  if (kind === 'snow') return { snow24: sumHours(week?.hours, 'snow', now - DAY, now) };
  if (kind === 'sky') return { cloud: hourAt(week?.hours, now)?.cloud ?? fc?.current?.cloudCover ?? null };
  return { code: fc?.current?.code ?? null };
}

export function shareFor(kind, reading, { units, when }) {
  const p = PROGRAMS[SCIENCE_KINDS[kind].program];
  return { program: SCIENCE_KINDS[kind].program, name: p.name, url: p.url, what: p.what, line: reportLine(kind, reading, { units, when }) };
}

export class ScienceService {
  constructor(db, { week, forecast, log = console } = {}) {
    this.db = db;
    this.week = week; // (l) => cached week data
    this.forecast = forecast; // (l) => cached forecast
    this.log = log;
    db.exec(SCHEMA);
  }

  view(r, { mine = false } = {}) {
    const data = JSON.parse(r.data);
    const k = SCIENCE_KINDS[r.kind];
    return {
      id: r.id,
      kind: r.kind,
      emoji: k.emoji,
      name: k.name,
      day: r.day,
      units: r.units,
      reading: data.reading,
      compare: data.compare || null,
      share: mine ? shareFor(r.kind, data.reading, { units: r.units, when: data.when || '' }) : undefined,
      by: firstName(r.display_name),
      userId: r.user_id,
      lat: r.lat,
      lon: r.lon,
      t: r.created_at,
    };
  }

  async add(user, body, now = Date.now()) {
    const { kind, reading } = cleanReading(body);
    const lat = Number(body.lat);
    const lon = Number(body.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) throw bad('Pick a place first.');
    const units = body.units === 'metric' ? 'metric' : 'imperial';
    const last = this.db.prepare('SELECT created_at FROM science_obs WHERE user_id = ? AND kind = ? ORDER BY created_at DESC LIMIT 1').get(user.id, kind);
    if (last && now - last.created_at < GAP_MS) throw bad('Got it! You just sent that one. Try again in a few minutes.', 429);
    if (this.db.prepare('SELECT COUNT(*) AS n FROM science_obs WHERE user_id = ?').get(user.id).n >= MAX_PER_USER) throw bad('Your science log is full. Delete a few old readings first.', 409);
    const l = { lat: r2(lat), lon: r2(lon), units };
    let week = null;
    let fc = null;
    try {
      [week, fc] = await Promise.all([this.week(l).catch(() => null), this.forecast(l).catch(() => null)]);
    } catch {
      // compare without them
    }
    const compare = compareReading(kind, reading, modelView(kind, week, fc, now), units);
    const offset = fc?.utcOffsetSeconds ?? week?.utcOffsetSeconds ?? 0;
    const local = new Date(now + offset * 1000);
    const day = typeof body.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.day) ? body.day : local.toISOString().slice(0, 10);
    const when = `${local.toLocaleString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}`;
    const info = this.db.prepare('INSERT INTO science_obs (user_id, kind, day, data, units, lat, lon, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(user.id, kind, day, JSON.stringify({ reading, compare, when }), units, l.lat, l.lon, now);
    this.db.prepare('DELETE FROM science_obs WHERE created_at < ?').run(now - KEEP_DAYS * DAY);
    return this.one(Number(info.lastInsertRowid), true);
  }

  one(id, mine = false) {
    const r = this.db.prepare('SELECT s.*, u.display_name FROM science_obs s LEFT JOIN users u ON u.id = s.user_id WHERE s.id = ?').get(id);
    return r ? this.view(r, { mine }) : null;
  }

  remove(user, id) {
    const r = this.db.prepare('SELECT user_id FROM science_obs WHERE id = ?').get(Number(id));
    if (!r) throw bad('That reading is already gone.', 404);
    if (r.user_id !== user.id && !user.is_admin) throw bad('You can only remove your own readings.', 403);
    this.db.prepare('DELETE FROM science_obs WHERE id = ?').run(Number(id));
    return { ok: true };
  }

  // My log (newest first), my stats, and the whole family's readings this week.
  summary(user, today, now = Date.now()) {
    const mine = this.db.prepare('SELECT s.*, u.display_name FROM science_obs s LEFT JOIN users u ON u.id = s.user_id WHERE s.user_id = ? ORDER BY s.created_at DESC LIMIT 60')
      .all(user.id).map((r) => this.view(r, { mine: true }));
    const all = this.db.prepare('SELECT kind, day, data FROM science_obs WHERE user_id = ?').all(user.id);
    const days = [...new Set(all.map((r) => r.day))];
    const byKind = Object.fromEntries(Object.keys(SCIENCE_KINDS).map((k) => [k, all.filter((r) => r.kind === k).length]));
    const matches = all.filter((r) => {
      try {
        return JSON.parse(r.data).compare?.match === true;
      } catch {
        return false;
      }
    }).length;
    const family = this.db.prepare('SELECT s.*, u.display_name FROM science_obs s LEFT JOIN users u ON u.id = s.user_id WHERE s.created_at >= ? ORDER BY s.created_at DESC LIMIT 200')
      .all(now - FAMILY_DAYS * DAY).map((r) => this.view(r));
    const scientists = {};
    for (const f of family) scientists[f.by] = (scientists[f.by] || 0) + 1;
    return {
      mine,
      stats: { total: all.length, days: days.length, streak: scienceStreak(days, today), byKind, matches },
      family,
      leaderboard: Object.entries(scientists).map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n),
      programs: PROGRAMS,
    };
  }

  // Readings in a week window, for the family recap.
  between(from, to) {
    return this.db.prepare('SELECT s.kind, s.user_id, u.display_name FROM science_obs s LEFT JOIN users u ON u.id = s.user_id WHERE s.created_at >= ? AND s.created_at < ?').all(from, to);
  }
}

export function registerScience(app, { science, requireUser, forecast, loc, homeToday = async () => dayAt() }) {
  app.get('/api/science', {
    preHandler: requireUser,
    schema: { querystring: { type: 'object', properties: { lat: { type: 'number', minimum: -90, maximum: 90 }, lon: { type: 'number', minimum: -180, maximum: 180 }, units: { type: 'string', enum: ['imperial', 'metric'] } } } },
  }, async (req) => {
    let today = await homeToday();
    if (req.query.lat != null && req.query.lon != null) {
      const fc = await forecast(loc(req.query)).catch(() => null);
      if (fc?.current?.time) today = fc.current.time.slice(0, 10);
    }
    return science.summary(req.user, today);
  });
  app.post('/api/science', {
    preHandler: requireUser,
    schema: {
      body: {
        type: 'object',
        required: ['kind', 'lat', 'lon'],
        properties: {
          kind: { type: 'string', maxLength: 20 },
          value: { type: ['number', 'null'] },
          cover: { type: 'string', maxLength: 20 },
          clouds: { type: 'array', maxItems: 12, items: { type: 'string', maxLength: 20 } },
          type: { type: 'string', maxLength: 20 },
          lat: { type: 'number' },
          lon: { type: 'number' },
          units: { type: 'string', enum: ['imperial', 'metric'] },
          day: { type: 'string', maxLength: 10 },
        },
        additionalProperties: false,
      },
    },
  }, async (req, reply) => reply.code(201).send(await science.add(req.user, req.body)));
  app.delete('/api/science/:id', { preHandler: requireUser }, async (req) => science.remove(req.user, req.params.id));
}
