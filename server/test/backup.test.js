import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { testApp, cookieFrom } from './helpers.js';
import { journalCsv, zipEntries } from '../src/backup.js';

// A tiny JPEG-looking photo (the server only checks the first bytes).
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6, 7, 8]);
const photo = `data:image/jpeg;base64,${JPEG.toString('base64')}`;

async function family(env) {
  const t = await testApp({ env });
  const { app } = t;
  const setup = await app.inject({ method: 'POST', url: '/api/auth/setup', payload: { username: 'mom', password: 'password123' } });
  const admin = cookieFrom(setup);
  await app.inject({ method: 'POST', url: '/api/admin/users', headers: { cookie: admin }, payload: { username: 'kiddo', displayName: 'Sam', password: 'password123' } });
  const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { username: 'kiddo', password: 'password123' } });
  return { ...t, admin, kid: cookieFrom(login) };
}

async function fillKid(app, kid) {
  const ok = (r) => assert.ok(r.statusCode < 300, r.body);
  ok(await app.inject({ method: 'PUT', url: '/api/me/journal/2026-12-20', headers: { cookie: kid }, payload: { sky: ['snow'], high: 31, low: -4, note: '=SUM(1) first snow, "huge" flakes', units: 'imperial' } }));
  ok(await app.inject({ method: 'PUT', url: '/api/me/kid', headers: { cookie: kid }, payload: { badges: { 'first-snow': '2026-12-20' }, progress: { journalBest: 3 } } }));
  ok(await app.inject({ method: 'POST', url: '/api/me/photos', headers: { cookie: kid }, payload: { spot: 'Back yard', image: photo, takenOn: '2026-12-20' } }));
  ok(await app.inject({ method: 'PUT', url: '/api/me/dashboard', headers: { cookie: kid }, payload: { cards: [{ id: 'rocky', size: 'l' }] } }));
}

const kidState = async (app, cookie) => ({
  journal: (await app.inject({ url: '/api/me/journal', headers: { cookie } })).json(),
  badges: (await app.inject({ url: '/api/me/kid', headers: { cookie } })).json().data.badges,
  photos: (await app.inject({ url: '/api/me/photos', headers: { cookie } })).json().photos.length,
  dashboard: (await app.inject({ url: '/api/me/dashboard', headers: { cookie } })).json().layout,
});

// Read a .zip back: name -> contents (checks every CRC on the way).
function unzip(buf) {
  const end = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const count = buf.readUInt16LE(end + 10);
  let p = buf.readUInt32LE(end + 16);
  const out = {};
  for (let i = 0; i < count; i++) {
    assert.equal(buf.readUInt32LE(p), 0x02014b50);
    const method = buf.readUInt16LE(p + 10);
    const crc = buf.readUInt32LE(p + 16);
    const size = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString('utf8');
    const start = local + 30 + buf.readUInt16LE(local + 26);
    const body = buf.subarray(start, start + size);
    const data = method === 8 ? zlib.inflateRawSync(body) : body;
    assert.equal(zlib.crc32(data) >>> 0, crc, `CRC of ${name}`);
    out[name] = data;
    p += 46 + nameLen;
  }
  return out;
}

test('a saved backup brings back journals, photos, badges and dashboards', async () => {
  const { app, admin, kid } = await family();
  await fillKid(app, kid);
  const before = await kidState(app, kid);
  assert.equal(before.photos, 1);

  const made = await app.inject({ method: 'POST', url: '/api/admin/backups', headers: { cookie: admin } });
  assert.equal(made.statusCode, 200, made.body);
  const { name } = made.json().backup;
  assert.match(name, /-manual\.db$/);

  // Things go wrong: the journal entry and the photo are deleted, a person is removed.
  await app.inject({ method: 'DELETE', url: '/api/me/journal/2026-12-20', headers: { cookie: kid } });
  const id = (await app.inject({ url: '/api/me/photos', headers: { cookie: kid } })).json().photos[0].id;
  await app.inject({ method: 'DELETE', url: `/api/me/photos/${id}`, headers: { cookie: kid } });
  await app.inject({ method: 'DELETE', url: '/api/me/dashboard', headers: { cookie: kid } });
  assert.equal((await kidState(app, kid)).photos, 0);

  const res = await app.inject({ method: 'POST', url: `/api/admin/backups/${name}/restore`, headers: { cookie: admin } });
  assert.equal(res.statusCode, 200, res.body);
  const r = res.json();
  assert.equal(r.photos, 1);
  assert.equal(r.people, 2);
  assert.equal(r.signedOut, false);
  assert.match(r.undo, /-before-restore\.db$/);
  assert.deepEqual(await kidState(app, kid), before);

  // The admin gets a fresh session as the restored account.
  const again = cookieFrom(res);
  assert.ok(again);
  assert.equal((await app.inject({ url: '/api/admin/backups', headers: { cookie: again } })).statusCode, 200);

  // And the restore can be undone with the copy saved just before it.
  const list = (await app.inject({ url: '/api/admin/backups', headers: { cookie: admin } })).json().backups;
  assert.deepEqual(list.map((b) => b.kind).sort(), ['before-restore', 'manual']);
  const undo = await app.inject({ method: 'POST', url: `/api/admin/backups/${r.undo}/restore`, headers: { cookie: admin } });
  assert.equal(undo.statusCode, 200, undo.body);
  assert.equal((await kidState(app, kid)).photos, 0);
});

test('a downloaded backup restores onto a brand new server', async () => {
  const { app, admin, kid, dataDir } = await family();
  await fillKid(app, kid);
  const before = await kidState(app, kid);
  fs.writeFileSync(path.join(dataDir, 'cameras.json'), '{"feeds":[]}');
  const { name } = (await app.inject({ method: 'POST', url: '/api/admin/backups', headers: { cookie: admin } })).json().backup;
  const dl = await app.inject({ url: `/api/admin/backups/${name}`, headers: { cookie: admin } });
  assert.equal(dl.statusCode, 200);
  assert.match(dl.headers['content-disposition'], /attachment; filename="weather-scout-.*\.db"/);
  const file = dl.rawPayload;
  assert.equal(file.subarray(0, 15).toString(), 'SQLite format 3');

  // A new install with its own first admin.
  const fresh = await testApp();
  const setup = await fresh.app.inject({ method: 'POST', url: '/api/auth/setup', payload: { username: 'mom', password: 'different-pass' } });
  const freshAdmin = cookieFrom(setup);
  const up = await fresh.app.inject({ method: 'POST', url: '/api/admin/restore', headers: { cookie: freshAdmin, 'content-type': 'application/octet-stream' }, payload: file });
  assert.equal(up.statusCode, 200, up.body);
  assert.equal(up.json().people, 2);
  assert.equal(up.json().restartNeeded, true); // push keys and cameras.json came along
  assert.equal(fs.readFileSync(path.join(fresh.dataDir, 'cameras.json'), 'utf8'), '{"feeds":[]}');

  // The family signs in with their old passwords and finds everything.
  const login = await fresh.app.inject({ method: 'POST', url: '/api/auth/login', payload: { username: 'kiddo', password: 'password123' } });
  assert.equal(login.statusCode, 200);
  assert.deepEqual(await kidState(fresh.app, cookieFrom(login)), before);
  assert.equal((await fresh.app.inject({ method: 'POST', url: '/api/auth/login', payload: { username: 'mom', password: 'password123' } })).statusCode, 200);

  // New rows keep counting up from the restored ids.
  const add = await fresh.app.inject({ method: 'POST', url: '/api/admin/users', headers: { cookie: cookieFrom(up) }, payload: { username: 'grandpa', password: 'password123' } });
  assert.equal(add.json().user.id, 3);
});

test('files that are not backups are refused and change nothing', async () => {
  const { app, admin, kid } = await family();
  await fillKid(app, kid);
  const before = await kidState(app, kid);
  for (const payload of [Buffer.from('hello, not a database'), Buffer.alloc(0)]) {
    const res = await app.inject({ method: 'POST', url: '/api/admin/restore', headers: { cookie: admin, 'content-type': 'application/octet-stream' }, payload });
    assert.equal(res.statusCode, 400, res.body);
  }
  assert.deepEqual(await kidState(app, kid), before);
  // Only the backups list, no leftovers from the refused uploads.
  assert.deepEqual((await app.inject({ url: '/api/admin/backups', headers: { cookie: admin } })).json().backups, []);
});

test('only admins see backups, and names cannot leave the backups folder', async () => {
  const { app, admin, kid } = await family();
  assert.equal((await app.inject({ url: '/api/admin/backups', headers: { cookie: kid } })).statusCode, 403);
  assert.equal((await app.inject({ method: 'POST', url: '/api/admin/backups', headers: { cookie: kid } })).statusCode, 403);
  assert.equal((await app.inject({ method: 'POST', url: '/api/admin/restore', headers: { cookie: kid, 'content-type': 'application/octet-stream' }, payload: Buffer.from('x') })).statusCode, 403);
  assert.equal((await app.inject({ url: '/api/admin/backups/..%2Fweather-scout.db', headers: { cookie: admin } })).statusCode, 404);
  assert.equal((await app.inject({ url: '/api/admin/backups/weather-scout-20260101-000000-manual.db', headers: { cookie: admin } })).statusCode, 404);
});

test('the daily backup runs once a day and keeps the newest few', async () => {
  const { app } = await family({ BACKUP_KEEP: '2' });
  const b = app.backups;
  let now = Date.parse('2026-12-20T03:00:00Z');
  b.now = () => now;
  const touch = (name) => fs.utimesSync(path.join(b.dir, name), now / 1000, now / 1000);
  for (let day = 0; day < 4; day++) {
    const made = b.runDaily();
    assert.ok(made, `day ${day}`);
    touch(made.name);
    assert.equal(b.runDaily(), null); // not again the same day
    now += 24 * 3600_000;
  }
  const daily = b.list().filter((x) => x.kind === 'daily');
  assert.equal(daily.length, 2);
  assert.match(daily[0].name, /20261223/);
});

test('each person can download their journal, photos and badges as a .zip', async () => {
  const { app, admin, kid } = await family();
  await fillKid(app, kid);
  assert.equal((await app.inject('/api/me/export')).statusCode, 401);
  const res = await app.inject({ url: '/api/me/export', headers: { cookie: kid } });
  assert.equal(res.statusCode, 200);
  assert.equal(res.headers['content-type'], 'application/zip');
  assert.match(res.headers['content-disposition'], /weather-scout-kiddo-\d{4}-\d{2}-\d{2}\.zip/);
  const files = unzip(res.rawPayload);
  assert.deepEqual(files['photos/Back yard/2026-12-20.jpg'], JPEG);
  const csv = files['journal.csv'].toString();
  assert.match(csv, /^date,sky,high,low/);
  assert.match(csv, /2026-12-20,snow,31,-4,,imperial,"'=SUM\(1\) first snow, ""huge"" flakes"/);
  assert.deepEqual(JSON.parse(files['badges.json']).badges, { 'first-snow': '2026-12-20' });
  assert.deepEqual(JSON.parse(files['dashboard.json']), { cards: [{ id: 'rocky', size: 'l' }] });
  assert.equal(JSON.parse(files['photos.json'])[0].spot, 'Back yard');
  assert.ok(files['README.txt'].toString().includes("Sam's things"));

  // An admin can save anyone's; nobody else can.
  const kidId = (await app.inject({ url: '/api/admin/users', headers: { cookie: admin } })).json().users.find((u) => u.username === 'kiddo').id;
  const theirs = await app.inject({ url: `/api/admin/users/${kidId}/export`, headers: { cookie: admin } });
  assert.deepEqual(unzip(theirs.rawPayload)['photos/Back yard/2026-12-20.jpg'], JPEG);
  assert.equal((await app.inject({ url: `/api/admin/users/${kidId}/export`, headers: { cookie: kid } })).statusCode, 403);
});

test('journalCsv and the zip writer handle empty input', async () => {
  assert.equal(journalCsv([]), 'date,sky,high,low,rain,units,note,forecast_high,forecast_low,forecast_rain,forecast\r\n');
  const chunks = [];
  for await (const c of zipEntries([])) chunks.push(c);
  const buf = Buffer.concat(chunks);
  assert.equal(buf.length, 22);
  assert.equal(buf.readUInt32LE(0), 0x06054b50);
});
