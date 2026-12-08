import test from 'node:test';
import assert from 'node:assert/strict';
import { testApp, mockFetch } from './helpers.js';
import { parseTrustProxy } from '../src/config.js';

test('TRUST_PROXY defaults to private-network proxies and accepts true, false, lists and hop counts', () => {
  assert.equal(parseTrustProxy(''), 'loopback,linklocal,uniquelocal');
  assert.equal(parseTrustProxy(undefined), 'loopback,linklocal,uniquelocal');
  assert.equal(parseTrustProxy('true'), true);
  assert.equal(parseTrustProxy('off'), false);
  assert.equal(parseTrustProxy('2'), 2);
  assert.equal(parseTrustProxy('10.0.0.5, 172.18.0.0/16'), '10.0.0.5, 172.18.0.0/16');
});

test('X-Forwarded-For is ignored from a public peer, so it cannot fake the visitor address', async () => {
  const fetchImpl = mockFetch({ 'ipapi.co': () => Response.json({ city: 'X', country_code: 'US', region_code: 'VA', latitude: 1, longitude: 2 }) });
  const { app } = await testApp({ fetchImpl });
  await app.inject({ url: '/api/ip-location', remoteAddress: '8.8.8.8', headers: { 'x-forwarded-for': '1.2.3.4' } });
  assert.ok(fetchImpl.calls.some((c) => c.url === 'https://ipapi.co/8.8.8.8/json/'));
  assert.ok(!fetchImpl.calls.some((c) => c.url.includes('1.2.3.4')));
  // Through a reverse proxy on the LAN, the forwarded address is used.
  await app.inject({ url: '/api/ip-location', remoteAddress: '172.18.0.2', headers: { 'x-forwarded-for': '9.9.9.9' } });
  assert.ok(fetchImpl.calls.some((c) => c.url === 'https://ipapi.co/9.9.9.9/json/'));
  await app.close();
});

test('every response says nosniff and a strict referrer policy', async () => {
  const { app } = await testApp();
  const res = await app.inject({ url: '/api/health' });
  assert.equal(res.headers['x-content-type-options'], 'nosniff');
  assert.equal(res.headers['referrer-policy'], 'strict-origin-when-cross-origin');
  await app.close();
});

test('one address guessing many usernames gets locked out', async () => {
  const { app } = await testApp({ env: { ADMIN_USERNAME: 'mom', ADMIN_PASSWORD: 'password123' } });
  const from = { remoteAddress: '203.0.113.7' };
  for (let i = 0; i < 30; i++) {
    const r = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { username: `kid${i}`, password: 'wrong-wrong' }, ...from });
    assert.equal(r.statusCode, 401);
  }
  const locked = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { username: 'mom', password: 'password123' }, ...from });
  assert.equal(locked.statusCode, 429);
  // Someone else in the family, on another address, still gets in.
  const other = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { username: 'mom', password: 'password123' }, remoteAddress: '198.51.100.4' });
  assert.equal(other.statusCode, 200);
  await app.close();
});

test('channel stream names that are object built-ins are not themes', async () => {
  const { app } = await testApp();
  const res = await app.inject({ url: '/channel/live/constructor/index.m3u8' });
  assert.equal(res.statusCode, 404);
  await app.close();
});
