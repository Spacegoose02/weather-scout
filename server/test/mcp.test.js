import { test } from 'node:test';
import assert from 'node:assert/strict';
import { testApp, mockFetch, cookieFrom } from './helpers.js';
import { checkArgs, searchPlace } from '../src/mcp.js';

const ENV = { ADMIN_USERNAME: 'admin', ADMIN_PASSWORD: 'password123', AUTH_REQUIRED: 'true' };
// geocoding-api.open-meteo.com contains "api.open-meteo.com", so match it first.
const fetchImpl = () => mockFetch({
  'geocoding-api': () => new Response(JSON.stringify({ results: [
    { name: 'Richmond', admin1: 'Kentucky', country_code: 'US', latitude: 37.75, longitude: -84.29 },
    { name: 'Richmond', admin1: 'Virginia', country_code: 'US', latitude: 37.55, longitude: -77.46 },
  ] }), { headers: { 'content-type': 'application/json' } }),
});

async function setup() {
  const { app } = await testApp({ env: ENV, fetchImpl: fetchImpl() });
  const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { username: 'admin', password: 'password123' } });
  const headers = { cookie: cookieFrom(login) };
  const make = async (name, scopes) => (await app.inject({ method: 'POST', url: '/api/admin/app-keys', headers, payload: { name, ...(scopes ? { scopes } : {}) } })).json();
  return { app, headers, make };
}
let n = 0;
const rpc = (app, key, method, params) => app.inject({
  method: 'POST', url: '/mcp',
  headers: { ...(key ? { authorization: `Bearer ${key}` } : {}), accept: 'application/json, text/event-stream' },
  payload: { jsonrpc: '2.0', id: ++n, method, ...(params ? { params } : {}) },
});

test('app keys have scopes; old-style keys stay family-app keys', async () => {
  const { app, headers, make } = await setup();
  const plain = await make('Den-Duty');
  const ai = await make('Claude', ['ai']);
  const both = await make('Home Assistant', ['apps', 'ai']);
  assert.deepEqual(plain.scopes, ['apps']);
  assert.deepEqual(ai.scopes, ['ai']);
  const listed = (await app.inject({ url: '/api/admin/app-keys', headers })).json().keys;
  assert.deepEqual(listed.map((k) => k.scopes), [['apps'], ['ai'], ['apps', 'ai']]);
  const summary = (k) => app.inject({ url: '/api/connect/summary', headers: { authorization: `Bearer ${k}` } });
  assert.equal((await summary(plain.key)).statusCode, 200);
  assert.equal((await summary(ai.key)).statusCode, 401, 'an AI key is not a family app key');
  assert.equal((await summary(both.key)).statusCode, 200);
  assert.equal((await rpc(app, plain.key, 'ping')).statusCode, 401, 'a family app key is not an AI key');
  assert.equal((await rpc(app, both.key, 'ping')).statusCode, 200);
  const bad = await app.inject({ method: 'POST', url: '/api/admin/app-keys', headers, payload: { name: 'x', scopes: ['family'] } });
  assert.equal(bad.statusCode, 400);
  // No key reaches family data.
  assert.equal((await app.inject({ url: '/api/me/journal', headers: { authorization: `Bearer ${both.key}` } })).statusCode, 401);
  await app.close();
});

test('MCP: handshake, tool list, and the weather tools', async () => {
  const { app, make } = await setup();
  const { key } = await make('Claude', ['ai']);
  assert.equal((await rpc(app, null, 'initialize')).statusCode, 401);
  assert.match((await rpc(app, null, 'initialize')).headers['www-authenticate'], /^Bearer/);

  const init = (await rpc(app, key, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } })).json();
  assert.equal(init.result.protocolVersion, '2025-06-18');
  assert.equal(init.result.serverInfo.name, 'weather-scout');
  assert.ok(init.result.capabilities.tools);
  const newer = (await rpc(app, key, 'initialize', { protocolVersion: '2099-01-01' })).json();
  assert.equal(newer.result.protocolVersion, '2025-11-25');

  const note = await app.inject({ method: 'POST', url: '/mcp', headers: { authorization: `Bearer ${key}` }, payload: { jsonrpc: '2.0', method: 'notifications/initialized' } });
  assert.equal(note.statusCode, 202);

  const { tools } = (await rpc(app, key, 'tools/list')).json().result;
  assert.deepEqual(tools.map((t) => t.name), ['find_place', 'get_weather', 'get_alerts', 'get_kid_summary', 'get_severe_outlook', 'get_tropical_storms', 'get_lightning_near', 'get_cameras_near']);
  for (const t of tools) {
    assert.equal(t.inputSchema.type, 'object');
    assert.equal(t.annotations.readOnlyHint, true);
    assert.ok(!('run' in t));
  }

  const call = async (name, args = {}) => (await rpc(app, key, 'tools/call', { name, arguments: args })).json();
  const weather = await call('get_weather');
  assert.equal(weather.result.isError, false);
  assert.match(weather.result.content[0].text, /Now: Clear sky, 70°F/);
  assert.match(weather.result.content[0].text, /Tornado Warning/);
  assert.equal(weather.result.structuredContent.place.name, 'Richmond, VA');
  assert.equal(weather.result.structuredContent.daily.length, 7);

  const kid = await call('get_kid_summary', { lat: 37.54, lon: -77.44 });
  assert.match(kid.result.content[0].text, /Playground:/);
  assert.ok(Array.isArray(kid.result.structuredContent.checklist));

  const alerts = await call('get_alerts', { place: 'Richmond, VA' });
  assert.equal(alerts.result.structuredContent.place.name, 'Richmond, Virginia', 'the state picks the right Richmond');
  assert.match(alerts.result.content[0].text, /For kids:/);

  const place = await call('find_place', { query: 'Richmond, KY' });
  assert.equal(place.result.structuredContent.places[0].name, 'Richmond, Kentucky');

  const cams = await call('get_cameras_near', { lat: 37.55, lon: -77.44, miles: 10 });
  assert.equal(cams.result.isError, false);
  assert.ok(Array.isArray(cams.result.structuredContent.cameras));

  const lightning = await call('get_lightning_near', {});
  assert.equal(lightning.result.isError, false);
  assert.match(lightning.result.content[0].text, /No lightning within 10 miles/);

  const wrong = await call('get_weather', { lat: 999, lon: 0 });
  assert.equal(wrong.error.code, -32602);
  const missing = await call('nope');
  assert.equal(missing.error.code, -32602);
  assert.equal((await rpc(app, key, 'resources/list')).json().error.code, -32601);
  assert.equal((await app.inject({ url: '/mcp', headers: { authorization: `Bearer ${key}` } })).statusCode, 405);

  // Clients that only take a URL can put the key in ?key=.
  const viaQuery = await app.inject({ method: 'POST', url: `/mcp?key=${key}`, payload: { jsonrpc: '2.0', id: 1, method: 'ping' } });
  assert.equal(viaQuery.statusCode, 200);
  await app.close();
});

test('MCP: argument checks and place search', async () => {
  const schema = { type: 'object', required: ['query'], properties: { query: { type: 'string', minLength: 2 } } };
  assert.equal(checkArgs(schema, {}), 'Missing "query".');
  assert.equal(checkArgs(schema, { query: 'x' }), '"query" is too short.');
  assert.equal(checkArgs(schema, { query: 'ok', extra: 1 }), 'Unknown argument "extra".');
  const geo = { type: 'object', properties: { lat: { type: 'number' }, lon: { type: 'number' } } };
  assert.equal(checkArgs(geo, { lat: 1 }), 'Give both lat and lon, or neither.');
  assert.equal(checkArgs(geo, { lat: 1, lon: 2 }), null);
  const fake = async () => [{ name: 'Paris, France', country: 'FR' }, { name: 'Paris, Texas', country: 'US' }];
  assert.equal((await searchPlace(fake, 'Paris, TX'))[0].name, 'Paris, Texas');
  assert.equal((await searchPlace(fake, 'Paris'))[0].name, 'Paris, France');
});
