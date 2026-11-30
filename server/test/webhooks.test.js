import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { sign, cleanWebhook } from '../src/webhooks.js';
import { testApp, mockFetch, cookieFrom, fakeForecast } from './helpers.js';

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const place = { name: 'Richmond, VA', lat: 37.54, lon: -77.44 };

test('signature and validation', () => {
  const body = '{"a":1}';
  assert.equal(sign('s3cret', body), `sha256=${crypto.createHmac('sha256', 's3cret').update(body).digest('hex')}`);
  assert.throws(() => cleanWebhook({ name: 'x', url: 'ftp://x', place, levels: ['warning'] }), /http/);
  assert.throws(() => cleanWebhook({ name: 'x', url: 'http://ha.local:8123/api/webhook/abc', place }), /at least one/);
  const w = cleanWebhook({ name: 'HA', url: 'http://ha.local:8123/api/webhook/abc', place, rules: { freeze: 32 } }, 'imperial');
  assert.equal(w.rules.freeze, 32);
  assert.equal(w.rules.quiet, false, 'automations run at night unless asked');
});

test('admin webhooks: create, test, alerts and thresholds once each', async () => {
  const hooks = [];
  const fetchImpl = mockFetch({
    'ha.local': (u, opts) => {
      hooks.push({ url: u, headers: opts.headers, body: JSON.parse(opts.body) });
      return new Response('', { status: 200 });
    },
    // A frost tonight: 40 now, 30 overnight.
    'api.open-meteo.com': () => {
      const raw = fakeForecast({ temp: 40 });
      raw.hourly.temperature_2m = raw.hourly.temperature_2m.map((t, i) => (i > 30 && i < 34 ? 30 : t));
      return json(raw);
    },
  });
  const { app } = await testApp({ fetchImpl, env: { ADMIN_USERNAME: 'admin', ADMIN_PASSWORD: 'password123', FORECAST_BLEND: 'false' } });
  const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { username: 'admin', password: 'password123' } });
  const headers = { cookie: cookieFrom(login) };

  assert.equal((await app.inject({ url: '/api/admin/webhooks' })).statusCode, 401);
  const res = await app.inject({ method: 'POST', url: '/api/admin/webhooks', headers, payload: { name: 'Home Assistant', url: 'http://ha.local:8123/api/webhook/ws', secret: 'abc', place, levels: ['warning'], rules: { units: 'imperial', freeze: 32 } } });
  assert.equal(res.statusCode, 201);
  const w = res.json();
  assert.equal(w.hasSecret, true);
  assert.equal(w.secret, undefined);

  const t = await app.inject({ method: 'POST', url: `/api/admin/webhooks/${w.id}/test`, headers });
  assert.equal(t.statusCode, 200);
  assert.equal(hooks[0].body.event, 'test');
  assert.equal(hooks[0].headers['x-weatherscout-signature'], sign('abc', JSON.stringify(hooks[0].body)));

  const deps = { getAlerts: app.pushAlerts, getForecast: app.pushForecast };
  let r = await app.webhooks.check(deps);
  const events = hooks.slice(1).map((h) => h.body.event);
  assert.ok(events.includes('alert'), 'the Tornado Warning goes out');
  assert.ok(!hooks.slice(1).some((h) => h.body.alert?.event === 'Wind Advisory'), 'advisories were not picked');
  assert.ok(events.includes('threshold'), 'frost tonight goes out');
  assert.equal(hooks.find((h) => h.body.event === 'threshold').body.rule, 'freeze');
  const before = hooks.length;
  r = await app.webhooks.check(deps);
  assert.equal(r.sent, 0);
  assert.equal(hooks.length, before);

  const upd = await app.inject({ method: 'PATCH', url: `/api/admin/webhooks/${w.id}`, headers, payload: { enabled: false } });
  assert.equal(upd.json().enabled, false);
  assert.equal(upd.json().hasSecret, true, 'a blank secret keeps the saved one');
  assert.equal((await app.webhooks.check(deps)).webhooks, 0);
  assert.equal((await app.inject({ method: 'DELETE', url: `/api/admin/webhooks/${w.id}`, headers })).statusCode, 200);
  assert.equal((await app.inject({ url: '/api/admin/webhooks', headers })).json().webhooks.length, 0);
  await app.close();
});
