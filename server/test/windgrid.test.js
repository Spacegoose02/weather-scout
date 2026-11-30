import test from 'node:test';
import assert from 'node:assert/strict';
import { toUv, encodeWind, windGridUrl } from '../src/windgrid.js';
import { ptypeGrid } from '../../shared/stormcells.js';
import { testApp, mockFetch } from './helpers.js';

const json = (body) => new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });

test('wind from the north blows south, from the west blows east', () => {
  assert.deepEqual(toUv(10, 0), [-0, -10]);
  assert.deepEqual(toUv(10, 270), [10, 0]);
  assert.deepEqual(toUv(null, 90), [0, 0]);
});

test('encodes a grid and serves /api/wind/grid', async () => {
  const grid = ptypeGrid({ south: 36, north: 39, west: -79, east: -75 });
  assert.match(windGridUrl(grid), /wind_speed_unit=ms/);
  const pts = Array.from({ length: grid.rows * grid.cols }, (_, i) => ({ current: { time: '2026-11-30T18:00', wind_speed_10m: 5 + (i % 3), wind_direction_10m: 270, wind_gusts_10m: 12 } }));
  const enc = encodeWind(pts, grid);
  assert.equal(enc.u.length, grid.rows * grid.cols);
  assert.equal(enc.maxMs, 7);
  assert.equal(enc.time, '2026-11-30T18:00Z');
  assert.throws(() => encodeWind(pts.slice(1), grid));

  const fetchImpl = mockFetch({ 'current=wind_speed_10m': (u) => {
    const n = new URL(u).searchParams.get('latitude').split(',').length;
    return json(Array.from({ length: n }, () => ({ current: { wind_speed_10m: 4, wind_direction_10m: 180, wind_gusts_10m: 9 } })));
  } });
  const { app } = await testApp({ fetchImpl });
  const r = (await app.inject({ url: '/api/wind/grid?south=36&north=39&west=-79&east=-75' })).json();
  assert.equal(r.u.length, r.rows * r.cols);
  assert.equal(r.v[0], 4);
  await app.close();
});
