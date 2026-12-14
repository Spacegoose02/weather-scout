import { test } from 'node:test';
import assert from 'node:assert/strict';
import { testApp, cookieFrom } from './helpers.js';

const KINDS = new Set(['list', 'stat', 'scoreboard', 'forecast', 'media']);
const STATUSES = new Set(['ok', 'warn', 'error', 'live', 'info']);

// Checks a tile against Procyon's Widget JSON v1 rules (docs/WIDGETS.md there).
function assertWidget(w) {
  assert.equal(w.version, 1);
  assert.ok(KINDS.has(w.type));
  assert.ok(w.refresh >= 15 && w.refresh <= 86400);
  assert.ok(w.items.length > 0 && w.items.length <= 50);
  for (const it of w.items) {
    assert.ok(it.label || it.value != null, 'every item has a label or value');
    for (const k of ['label', 'sub']) if (it[k] != null) assert.equal(typeof it[k], 'string');
    if (it.status) assert.ok(STATUSES.has(it.status), it.status);
    if (it.icon) assert.match(it.icon, /^\/api\/connect\/icon\/[\w-]+\.svg$/);
  }
  assert.ok(JSON.stringify(w).length < 256 * 1024);
}

test('Procyon tile: current conditions as a stat grid, alerts first', async () => {
  const { app } = await testApp();
  const res = await app.inject('/api/connect/procyon');
  assert.equal(res.statusCode, 200, res.body);
  const w = res.json();
  assertWidget(w);
  assert.equal(w.type, 'stat');
  assert.equal(w.title, 'Richmond, VA');
  assert.equal(w.items[0].label, 'Alert');
  assert.ok(['error', 'warn', 'info'].includes(w.items[0].status));
  const now = w.items.find((i) => i.label === 'Now');
  assert.match(now.value, /^-?\d+°F$/);
  assert.ok(now.icon);
  assert.match(w.items.find((i) => i.label === 'Feels like').sub, /^High -?\d+° · Low -?\d+°$/);

  const icon = await app.inject(now.icon);
  assert.equal(icon.statusCode, 200);
  assert.match(icon.headers['content-type'], /image\/svg\+xml/);
  assert.equal((await app.inject('/api/connect/icon/nope.svg')).statusCode, 404);
  await app.close();
});

test('Procyon tile: week view is a forecast strip', async () => {
  const { app } = await testApp();
  const w = (await app.inject('/api/connect/procyon?view=week&units=metric')).json();
  assertWidget(w);
  assert.equal(w.type, 'forecast');
  assert.ok(w.items.length >= 2 && w.items.length <= 7);
  assert.equal(w.items[0].label, 'Today');
  assert.match(w.items[1].label, /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun)$/);
  assert.match(w.items[0].value, /^-?\d+°$/);
  assert.equal((await app.inject('/api/connect/procyon?view=month')).statusCode, 400);
  await app.close();
});

test('Procyon tile: with sign-in required, an app key works as ?key=', async () => {
  const { app } = await testApp({ env: { ADMIN_USERNAME: 'admin', ADMIN_PASSWORD: 'password123', AUTH_REQUIRED: 'true' } });
  assert.equal((await app.inject('/api/connect/procyon')).statusCode, 401);
  assert.equal((await app.inject('/api/connect/procyon?key=wsk_notarealkeynotarealkey')).statusCode, 401);
  const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { username: 'admin', password: 'password123' } });
  const { key } = (await app.inject({ method: 'POST', url: '/api/admin/app-keys', headers: { cookie: cookieFrom(login) }, payload: { name: 'Procyon' } })).json();
  assert.equal((await app.inject(`/api/connect/procyon?key=${key}`)).statusCode, 200);
  assert.equal((await app.inject({ url: '/api/connect/procyon?view=week', headers: { authorization: `Bearer ${key}` } })).statusCode, 200);
  // Icons stay open so the dashboard's browser can show them.
  assert.equal((await app.inject('/api/connect/icon/rain.svg')).statusCode, 200);
  await app.close();
});
