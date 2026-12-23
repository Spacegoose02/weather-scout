// Family backups: everything the family has made in Weather Scout (people,
// journals, Seasons photos, badges, dashboards, the safety plan, settings) lives
// in one SQLite file. This keeps copies of it and puts it back.
//
// A backup is a consistent copy of that file (VACUUM INTO, safe while the app
// runs) with two extra tables: backup_info (what made it, and when) and
// backup_files (the few small files in the data folder that belong with it, like
// the push keys). Any copy of weather-scout.db, such as one from an Unraid
// appdata backup, can be restored too.
//
// Restoring copies every table from the backup into the live database inside one
// transaction, so the app keeps running and nothing is half-restored if it
// fails. A backup of the current data is saved first, so a restore can be undone.
//
// The family export is different: one person's own things (journal, photos,
// badges, dashboard) as a .zip of plain files they can keep or open anywhere.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { DatabaseSync } from 'node:sqlite';

const HOUR = 3600_000;
export const BACKUP_FORMAT = 1;
// Files in the data folder that travel with a backup.
const DATA_FILES = ['.vapid.json', 'cameras.json'];
const NAME_RE = /^weather-scout-\d{8}-\d{6}-(manual|daily|before-restore|uploaded)(-\d+)?\.db$/;
const KEEP_BEFORE_RESTORE = 3;
export const MAX_UPLOAD_BYTES = 4 * 1024 ** 3;

export class BackupError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
  }
}

const stamp = (d = new Date()) => d.toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);

export class BackupService {
  constructor(db, cfg, { log, now = () => Date.now() } = {}) {
    this.db = db;
    this.cfg = cfg;
    this.dir = cfg.backup.dir;
    this.keep = cfg.backup.keep;
    this.log = log;
    this.now = now;
    this.timer = null;
    this.lastError = null;
  }

  // ---- saved backups ----------------------------------------------------------------
  list() {
    let names = [];
    try {
      names = fs.readdirSync(this.dir).filter((n) => NAME_RE.test(n));
    } catch { /* no backups yet */ }
    return names
      .map((name) => {
        const st = fs.statSync(path.join(this.dir, name));
        return { name, kind: name.match(NAME_RE)[1], size: st.size, createdAt: st.mtime.toISOString() };
      })
      .sort((a, b) => b.name.localeCompare(a.name));
  }

  file(name) {
    if (!NAME_RE.test(String(name))) throw new BackupError('No such backup.', 404);
    const file = path.join(this.dir, name);
    if (!fs.existsSync(file)) throw new BackupError('No such backup.', 404);
    return file;
  }

  remove(name) {
    fs.rmSync(this.file(name));
  }

  freeName(kind) {
    const base = `weather-scout-${stamp(new Date(this.now()))}-${kind}`;
    for (let i = 0; ; i++) {
      const name = `${base}${i ? `-${i}` : ''}.db`;
      if (!fs.existsSync(path.join(this.dir, name))) return name;
    }
  }

  /** Save a backup of the live data. kind: manual | daily | before-restore. */
  create(kind = 'manual') {
    fs.mkdirSync(this.dir, { recursive: true });
    const name = this.freeName(kind);
    const file = path.join(this.dir, name);
    const tmp = `${file}.partial`;
    fs.rmSync(tmp, { force: true });
    try {
      this.db.prepare('VACUUM INTO ?').run(tmp);
      const snap = new DatabaseSync(tmp);
      try {
        snap.exec('PRAGMA journal_mode = DELETE');
        snap.exec(`
          CREATE TABLE backup_info (key TEXT PRIMARY KEY, value TEXT NOT NULL);
          CREATE TABLE backup_files (name TEXT PRIMARY KEY, content BLOB NOT NULL);`);
        const info = snap.prepare('INSERT INTO backup_info (key, value) VALUES (?, ?)');
        info.run('format', String(BACKUP_FORMAT));
        info.run('created_at', new Date(this.now()).toISOString());
        info.run('kind', kind);
        const add = snap.prepare('INSERT INTO backup_files (name, content) VALUES (?, ?)');
        for (const f of DATA_FILES) {
          const src = this.dataFile(f);
          if (src && fs.existsSync(src)) add.run(f, fs.readFileSync(src));
        }
      } finally {
        snap.close();
      }
      fs.chmodSync(tmp, 0o600); // password hashes and API keys are in here
      fs.renameSync(tmp, file);
    } catch (err) {
      fs.rmSync(tmp, { force: true });
      throw err;
    }
    this.prune();
    return this.list().find((b) => b.name === name);
  }

  dataFile(name) {
    if (this.cfg.dataDir === ':memory:') return null;
    if (name === 'cameras.json') return this.cfg.camerasFile;
    return path.join(this.cfg.dataDir, name);
  }

  // Daily backups: the newest `keep`. Before-restore copies: the newest 3. Ones
  // made by hand or uploaded stay until someone deletes them.
  prune() {
    const all = this.list();
    const drop = [
      ...all.filter((b) => b.kind === 'daily').slice(this.keep),
      ...all.filter((b) => b.kind === 'before-restore').slice(KEEP_BEFORE_RESTORE),
    ];
    for (const b of drop) fs.rmSync(path.join(this.dir, b.name), { force: true });
  }

  // ---- the daily backup ----------------------------------------------------------------
  dailyDue() {
    if (!this.keep) return false;
    const last = this.list().find((b) => b.kind === 'daily');
    return !last || this.now() - Date.parse(last.createdAt) > 23 * HOUR;
  }

  runDaily() {
    if (!this.dailyDue()) return null;
    try {
      const b = this.create('daily');
      this.lastError = null;
      this.log?.info({ backup: b.name }, 'daily backup saved');
      return b;
    } catch (err) {
      this.lastError = err.message;
      this.log?.error({ err }, 'daily backup failed');
      return null;
    }
  }

  start() {
    if (!this.keep || this.timer) return;
    const tick = () => this.runDaily();
    this.first = setTimeout(tick, 2 * 60_000);
    this.timer = setInterval(tick, HOUR);
    this.first.unref?.();
    this.timer.unref?.();
  }

  stop() {
    clearTimeout(this.first);
    clearInterval(this.timer);
    this.timer = null;
  }

  status() {
    return { dir: this.dir, keep: this.keep, lastError: this.lastError, backups: this.list() };
  }

  // ---- checking and restoring ------------------------------------------------------------
  /** What's in a backup file. Throws BackupError when it can't be restored. */
  inspect(file) {
    let snap;
    try {
      snap = new DatabaseSync(file, { readOnly: true });
      const check = snap.prepare('PRAGMA quick_check').all().map((r) => Object.values(r)[0]);
      if (check.join() !== 'ok') throw new BackupError('That backup file is damaged, so it was not restored.');
      const tables = new Set(snap.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((r) => r.name));
      if (!tables.has('users')) throw new BackupError('That file is not a Weather Scout backup.');
      const info = tables.has('backup_info')
        ? Object.fromEntries(snap.prepare('SELECT key, value FROM backup_info').all().map((r) => [r.key, r.value]))
        : {};
      if (Number(info.format) > BACKUP_FORMAT) throw new BackupError('That backup is from a newer Weather Scout. Update this server first, then restore it.');
      const count = (t) => (tables.has(t) ? snap.prepare(`SELECT COUNT(*) AS n FROM "${t}"`).get().n : 0);
      return {
        createdAt: info.created_at || null,
        people: count('users'),
        journalEntries: count('journal_entries'),
        photos: count('kid_photos'),
        dashboards: count('dashboards'),
      };
    } catch (err) {
      if (err instanceof BackupError) throw err;
      throw new BackupError('That file is not a Weather Scout backup.');
    } finally {
      snap?.close();
    }
  }

  /**
   * Put a backup back. Every table in the live database gets the backup's rows
   * (tables the backup doesn't have yet are emptied, so the data matches the day
   * it was made). Returns what was restored and whether a restart is needed.
   */
  restore(file) {
    const summary = this.inspect(file);
    const undo = this.create('before-restore');
    const db = this.db;
    const q = (n) => `"${n.replace(/"/g, '""')}"`;
    db.exec('PRAGMA foreign_keys = OFF');
    db.prepare("ATTACH DATABASE ? AS bk").run(file);
    let files = [];
    try {
      const liveTables = db.prepare("SELECT name FROM main.sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all().map((r) => r.name);
      const bkTables = new Set(db.prepare("SELECT name FROM bk.sqlite_master WHERE type = 'table'").all().map((r) => r.name));
      const cols = (schema, t) => db.prepare(`PRAGMA ${schema}.table_info(${q(t)})`).all();
      db.exec('BEGIN IMMEDIATE');
      try {
        for (const t of liveTables) {
          db.exec(`DELETE FROM main.${q(t)}`);
          if (!bkTables.has(t)) continue;
          const have = new Set(cols('bk', t).map((c) => c.name));
          const shared = cols('main', t).filter((c) => have.has(c.name)).map((c) => q(c.name)).join(', ');
          if (shared) db.exec(`INSERT INTO main.${q(t)} (${shared}) SELECT ${shared} FROM bk.${q(t)}`);
        }
        // Keep AUTOINCREMENT counters, so new rows never reuse an old id.
        const hasSeq = (s) => db.prepare(`SELECT 1 FROM ${s}.sqlite_master WHERE name = 'sqlite_sequence'`).get();
        if (hasSeq('main') && hasSeq('bk')) {
          db.exec('DELETE FROM main.sqlite_sequence');
          db.exec('INSERT INTO main.sqlite_sequence (name, seq) SELECT name, seq FROM bk.sqlite_sequence');
        }
        const broken = db.prepare('PRAGMA main.foreign_key_check').all();
        if (broken.length) throw new BackupError(`That backup has ${broken.length} broken link${broken.length === 1 ? '' : 's'} between tables, so it was not restored.`);
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
      if (bkTables.has('backup_files')) files = db.prepare('SELECT name, content FROM bk.backup_files').all();
    } finally {
      db.exec('DETACH DATABASE bk');
      db.exec('PRAGMA foreign_keys = ON');
    }
    // The data-folder files. Push keys only matter if the env doesn't set them.
    let restartNeeded = false;
    for (const { name, content } of files) {
      if (!DATA_FILES.includes(name)) continue;
      if (name === '.vapid.json' && this.cfg.env.VAPID_PUBLIC_KEY) continue;
      const dest = this.dataFile(name);
      if (!dest) continue;
      const buf = Buffer.from(content);
      const old = fs.existsSync(dest) ? fs.readFileSync(dest) : null;
      if (old?.equals(buf)) continue;
      if (old) fs.writeFileSync(`${dest}.before-restore`, old, { mode: 0o600 });
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, buf, { mode: 0o600 });
      restartNeeded = true; // push keys and camera feeds are read at start
    }
    return { ...summary, undo: undo.name, restartNeeded };
  }

  /** Save an uploaded backup (a stream) into the backups folder, checked. */
  async saveUpload(stream) {
    fs.mkdirSync(this.dir, { recursive: true });
    const name = this.freeName('uploaded');
    const file = path.join(this.dir, name);
    const tmp = `${file}.partial`;
    let size = 0;
    try {
      await pipeline(
        stream,
        async function* limit(src) {
          for await (const chunk of src) {
            size += chunk.length;
            if (size > MAX_UPLOAD_BYTES) throw new BackupError('That file is too big to be a Weather Scout backup.', 413);
            yield chunk;
          }
        },
        fs.createWriteStream(tmp, { mode: 0o600 }),
      );
      if (!size) throw new BackupError('Pick a backup file to restore.');
      // A copy of a live weather-scout.db may be in WAL mode: make it one plain file.
      try {
        const d = new DatabaseSync(tmp);
        try {
          d.exec('PRAGMA journal_mode = DELETE');
        } finally {
          d.close();
        }
      } catch {
        throw new BackupError('That file is not a Weather Scout backup.');
      }
      this.inspect(tmp);
      fs.renameSync(tmp, file);
    } catch (err) {
      fs.rmSync(tmp, { force: true });
      throw err;
    }
    return name;
  }
}

// ---- a small .zip writer (no extra packages) -------------------------------------------
// Photos are stored as they are (already compressed), text is deflated.
function dosTime(d) {
  return {
    time: (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2),
    date: ((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
  };
}

export async function* zipEntries(entries) {
  const central = [];
  let offset = 0;
  for await (const e of entries) {
    const name = Buffer.from(e.name, 'utf8');
    const raw = Buffer.isBuffer(e.data) ? e.data : Buffer.from(e.data);
    const deflate = e.compress !== false && raw.length > 64;
    const body = deflate ? zlib.deflateRawSync(raw) : raw;
    const crc = zlib.crc32(raw) >>> 0;
    const { time, date } = dosTime(e.date || new Date());
    const method = deflate ? 8 : 0;
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0);
    head.writeUInt16LE(20, 4);
    head.writeUInt16LE(0x0800, 6); // UTF-8 names
    head.writeUInt16LE(method, 8);
    head.writeUInt16LE(time, 10);
    head.writeUInt16LE(date, 12);
    head.writeUInt32LE(crc, 14);
    head.writeUInt32LE(body.length, 18);
    head.writeUInt32LE(raw.length, 22);
    head.writeUInt16LE(name.length, 26);
    head.writeUInt16LE(0, 28);
    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(0x0800, 8);
    cd.writeUInt16LE(method, 10);
    cd.writeUInt16LE(time, 12);
    cd.writeUInt16LE(date, 14);
    cd.writeUInt32LE(crc, 16);
    cd.writeUInt32LE(body.length, 20);
    cd.writeUInt32LE(raw.length, 24);
    cd.writeUInt16LE(name.length, 28);
    cd.writeUInt32LE(offset, 42);
    central.push(cd, name);
    yield Buffer.concat([head, name]);
    yield body;
    offset += head.length + name.length + body.length;
  }
  const cdBuf = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(central.length / 2, 8);
  end.writeUInt16LE(central.length / 2, 10);
  end.writeUInt32LE(cdBuf.length, 12);
  end.writeUInt32LE(offset, 16);
  yield cdBuf;
  yield end;
}

// ---- one person's things, as plain files --------------------------------------------------
// Notes starting with = + - @ would run as formulas in a spreadsheet: keep them text.
const csvCell = (v) => {
  let s = v === null || v === undefined ? '' : String(v);
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const json = (v) => `${JSON.stringify(v, null, 2)}\n`;
const parse = (s, d) => {
  try {
    return JSON.parse(s);
  } catch {
    return d;
  }
};
const safePart = (s) => String(s).replace(/[^\p{L}\p{N} _-]+/gu, '').trim().slice(0, 40) || 'photos';
const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };

export function journalCsv(rows) {
  const head = ['date', 'sky', 'high', 'low', 'rain', 'units', 'note', 'forecast_high', 'forecast_low', 'forecast_rain', 'forecast'];
  const lines = [head.join(',')];
  for (const r of rows) {
    const d = parse(r.data, {});
    const f = d.forecast || {};
    lines.push([r.day, (d.sky || []).join(' '), d.high, d.low, d.rain, d.units, d.note, f.high, f.low, f.precip, f.label].map(csvCell).join(','));
  }
  return `${lines.join('\r\n')}\r\n`;
}

/** The entries of one person's export .zip, read one at a time from the database. */
export function* familyExport(db, user, { now = new Date() } = {}) {
  const has = (t) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(t);
  const name = user.display_name || user.username;
  const lines = [
    `Weather Scout: ${name}'s things`,
    `Saved ${now.toISOString().slice(0, 16).replace('T', ' ')} UTC`,
    '',
    'journal.csv       the weather journal (opens in Excel, Numbers or Google Sheets)',
    'journal.json      the same journal, with everything the app saved',
    'badges.json       badges earned (and the day each one was earned) and Kid Zone progress',
    'photos/           Seasons tracker photos, one folder per spot, named by the day they were taken',
    'photos.json       what the weather was when each photo was taken',
    'dashboard.json    the cards on this person\'s dashboard',
    'science.json      readings from the science station',
    'preferences.json  units, colors, saved places and other settings',
    '',
    'To move everything (all the family, settings and photos) to another server, use',
    'Family & settings > Backups instead: a backup can be restored, this export is for keeping.',
  ];
  yield { name: 'README.txt', data: `${lines.join('\r\n')}\r\n` };

  const journal = has('journal_entries') ? db.prepare('SELECT day, data FROM journal_entries WHERE user_id = ? ORDER BY day').all(user.id) : [];
  yield { name: 'journal.csv', data: journalCsv(journal) };
  yield { name: 'journal.json', data: json(journal.map((r) => ({ day: r.day, ...parse(r.data, {}) }))) };

  const kid = has('kid_data') ? parse(db.prepare('SELECT data FROM kid_data WHERE user_id = ?').get(user.id)?.data, {}) : {};
  yield { name: 'badges.json', data: json({ badges: kid.badges || {}, progress: kid.progress || {}, other: Object.fromEntries(Object.entries(kid).filter(([k]) => k !== 'badges' && k !== 'progress')) }) };

  const layout = has('dashboards') ? parse(db.prepare('SELECT layout FROM dashboards WHERE user_id = ?').get(user.id)?.layout, null) : null;
  yield { name: 'dashboard.json', data: json(layout) };

  const science = has('science_obs') ? db.prepare('SELECT kind, day, data, units, lat, lon, created_at FROM science_obs WHERE user_id = ? ORDER BY created_at').all(user.id) : [];
  yield { name: 'science.json', data: json(science.map((r) => ({ kind: r.kind, day: r.day, at: new Date(r.created_at).toISOString(), units: r.units, lat: r.lat, lon: r.lon, ...parse(r.data, {}) }))) };

  yield { name: 'preferences.json', data: json(parse(user.preferences, {})) };

  const photos = [];
  if (has('kid_photos')) {
    const used = new Set();
    for (const p of db.prepare('SELECT id, spot, taken_on, mime, image, weather FROM kid_photos WHERE user_id = ? ORDER BY spot, taken_on, id').iterate(user.id)) {
      const base = `photos/${safePart(p.spot)}/${p.taken_on}`;
      let file = `${base}.${EXT[p.mime] || 'jpg'}`;
      for (let i = 2; used.has(file); i++) file = `${base}-${i}.${EXT[p.mime] || 'jpg'}`;
      used.add(file);
      photos.push({ file, spot: p.spot, takenOn: p.taken_on, weather: parse(p.weather, null) });
      const [y, m, d] = p.taken_on.split('-').map(Number);
      yield { name: file, data: Buffer.from(p.image), compress: false, date: new Date(y, m - 1, d, 12) };
    }
  }
  yield { name: 'photos.json', data: json(photos) };
}

export function exportFileName(user, now = new Date()) {
  const who = String(user.username).replace(/[^A-Za-z0-9_-]+/g, '-').slice(0, 40) || 'me';
  return `weather-scout-${who}-${now.toISOString().slice(0, 10)}.zip`;
}

// ---- routes ------------------------------------------------------------------------------
export function registerBackup(app, { backups, db, auth, requireUser, requireAdmin, setSession, afterRestore }) {
  const fail = (reply, err) => {
    if (err instanceof BackupError) return reply.code(err.statusCode).send({ error: err.message });
    throw err;
  };
  const sendZip = (reply, user) => reply
    .header('content-type', 'application/zip')
    .header('content-disposition', `attachment; filename="${exportFileName(user)}"`)
    .header('cache-control', 'no-store')
    .send(Readable.from(zipEntries(familyExport(db, user))));

  // Anyone signed in: their own journal, photos, badges and dashboard.
  app.get('/api/me/export', { preHandler: requireUser }, async (req, reply) => sendZip(reply, req.user));

  // Admins: anyone's export, and whole-family backups.
  app.get('/api/admin/users/:id/export', { preHandler: requireAdmin }, async (req, reply) => {
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(req.params.id));
    if (!user) return reply.code(404).send({ error: 'No such person.' });
    return sendZip(reply, user);
  });

  app.get('/api/admin/backups', { preHandler: requireAdmin }, async () => backups.status());

  app.post('/api/admin/backups', { preHandler: requireAdmin }, async () => ({ backup: backups.create('manual') }));

  app.get('/api/admin/backups/:name', { preHandler: requireAdmin }, async (req, reply) => {
    try {
      const file = backups.file(req.params.name);
      return reply
        .header('content-type', 'application/vnd.sqlite3')
        .header('content-disposition', `attachment; filename="${req.params.name}"`)
        .header('cache-control', 'no-store')
        .send(fs.createReadStream(file));
    } catch (err) {
      return fail(reply, err);
    }
  });

  app.delete('/api/admin/backups/:name', { preHandler: requireAdmin }, async (req, reply) => {
    try {
      backups.remove(req.params.name);
      return { ok: true };
    } catch (err) {
      return fail(reply, err);
    }
  });

  // After a restore the people may have changed: sign the admin back in as the
  // restored account with the same username, if there is one.
  const finish = (req, reply, file) => {
    const result = backups.restore(file);
    afterRestore?.();
    const again = db.prepare('SELECT * FROM users WHERE username = ? AND is_admin = 1').get(req.user.username);
    if (again) setSession(reply, auth.createSession(again.id));
    return { ok: true, ...result, signedOut: !again };
  };

  app.post('/api/admin/backups/:name/restore', { preHandler: requireAdmin }, async (req, reply) => {
    try {
      return finish(req, reply, backups.file(req.params.name));
    } catch (err) {
      return fail(reply, err);
    }
  });

  // Restore from a file picked on this device. The body is the raw backup file.
  app.register(async (sub) => {
    sub.addContentTypeParser('application/octet-stream', (req, payload, done) => done(null, payload));
    sub.post('/api/admin/restore', { preHandler: requireAdmin }, async (req, reply) => {
      try {
        if (!req.body || typeof req.body.pipe !== 'function') throw new BackupError('Pick a backup file to restore.');
        const name = await backups.saveUpload(req.body);
        return { ...finish(req, reply, backups.file(name)), uploaded: name };
      } catch (err) {
        return fail(reply, err);
      }
    });
  });
}
