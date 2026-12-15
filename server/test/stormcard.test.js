import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { stormReportCard, lightningStat, hailStat, rotationStat, heightStat, powerStars } from '../../shared/stormcard.js';
import { StormCellService } from '../src/stormcells.js';
import { testApp, mockFetch } from './helpers.js';

const json = (body) => new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
const cell = { id: 'AKQ-B4', radar: 'AKQ', lat: 37.55, lon: -77.9, t: Date.now(), dbz: 62, top: 41, posh: 60, hailIn: 1.25, tvs: false, meso: false, heading: 90, mph: 30, level: 'hail', track: [] };

test('lightning: counts, rate and the lightning jump', () => {
  const jump = lightningStat({ last10: 40, prev10: 12 });
  assert.equal(jump.trend, 'jump');
  assert.equal(jump.perMin, 4);
  assert.equal(jump.grade, 2);
  assert.equal(lightningStat({ last10: 20, prev10: 18 }).trend, 'steady');
  assert.equal(lightningStat({ last10: 3, prev10: 30 }).trend, 'falling');
  assert.equal(lightningStat({ last10: 0, prev10: 0 }).grade, 0);
  assert.equal(lightningStat(null), null, 'lightning off: no row');
  assert.ok(lightningStat({ unavailable: true }).missing);
});

test('hail, spin and height', () => {
  const h = hailStat(cell, { hail: { inches: 1.75, word: 'golf ball' } });
  assert.equal(h.grade, 3);
  assert.match(h.value, /1\.8 in \(golf ball\)/);
  assert.equal(hailStat({ ...cell, hailIn: null, posh: 0 }, {}).grade, 0);
  assert.equal(rotationStat({ tvs: true }, {}).grade, 4);
  assert.equal(rotationStat({}, { rotation: 0.009 }).grade, 2);
  assert.match(rotationStat({}, { rotation: 0.009 }).detail, /not proof of a tornado/);
  const ht = heightStat(cell);
  assert.equal(ht.value, '41,000 ft');
  assert.match(ht.kid, /Mount Everest/);
});

test('report card: power from the strongest stat, notes for jumps and thundersnow', () => {
  const card = stormReportCard(cell, { radar: { hail: { inches: 0.5 }, rotation: 0.002, falling: 'rain' }, lightning: { last10: 40, prev10: 10 } });
  assert.equal(card.id, 'AKQ-B4');
  assert.deepEqual(card.stats.map((s) => s.key), ['core', 'height', 'lightning', 'hail', 'rotation', 'motion']);
  assert.equal(card.power, 5, '62 dBZ is an extreme core');
  assert.match(card.powerWhy, /rain core/);
  assert.ok(card.notes.some((n) => /Lightning jump/.test(n.text)));
  const snow = stormReportCard({ ...cell, dbz: 35, top: 15, hailIn: null, posh: 0 }, { radar: { falling: 'snow' }, lightning: { last10: 2, prev10: 0 } });
  assert.equal(snow.power, 2);
  assert.ok(snow.notes.some((n) => /Thundersnow/.test(n.text)));
  // MRMS hail lifts a plain storm to "hail"; MRMS spin alone does not make it "rotating".
  assert.equal(stormReportCard({ ...cell, hailIn: null, posh: 0, dbz: 45 }, { radar: { hail: { inches: 1.5 } } }).level, 'hail');
  assert.equal(stormReportCard({ ...cell, hailIn: null, posh: 0, dbz: 45 }, { radar: { rotation: 0.02 } }).level, 'storm');
  assert.equal(rotationStat({}, { rotation: 0.02 }).grade, 3, 'shear alone caps at strong');
  assert.equal(powerStars(3), '★★★☆☆');
});

test('the service counts flashes near the storm in two 10-minute windows', async () => {
  const now = Date.now();
  const strikes = [
    ...Array.from({ length: 12 }, (_, i) => ({ t: now - i * 30_000, lat: 37.55, lon: -77.85 })), // last 6 min, 3 mi away
    ...Array.from({ length: 4 }, (_, i) => ({ t: now - 12 * 60_000 - i * 1000, lat: 37.56, lon: -77.9 })), // 12 min ago
    { t: now - 60_000, lat: 38.5, lon: -77.9 }, // 65 miles away
  ];
  const lightning = {
    enabled: true, touch() {}, healthy: () => true, now: () => now,
    query: (box, { since }) => strikes.filter((s) => s.t > since && s.lat >= box.south && s.lat <= box.north && s.lon >= box.west && s.lon <= box.east),
  };
  const svc = new StormCellService({ wrap: (k, ttl, fn) => fn() }, null, { lightning });
  assert.deepEqual(svc.lightningNear(cell), { last10: 12, prev10: 4 });
  assert.deepEqual(new StormCellService({}, null, { lightning: { ...lightning, healthy: () => false } }).lightningNear(cell), { unavailable: true });
  assert.equal(new StormCellService({}, null).lightningNear(cell), null);
});

test('report card route: a live storm, and 404 once it is gone', async () => {
  const fetchImpl = mockFetch({
    'nexrad_attr.geojson': () => json({ type: 'FeatureCollection', features: [
      { geometry: { type: 'Point', coordinates: [-77.9, 37.55] }, properties: { nexrad: 'AKQ', storm_id: 'B4', valid: new Date(Date.now() - 60_000).toISOString(), max_dbz: 58, top: 41, posh: 30, max_size: 0.75, tvs: 'NONE', meso: 'NONE', drct: 270, sknt: 26 } },
    ] }),
    'mrms.ncep.noaa.gov': () => new Response(zlib.gzipSync(Buffer.from('not grib'))),
  });
  const { app } = await testApp({ fetchImpl });
  const res = await app.inject({ url: '/api/cells/AKQ-B4/card' });
  assert.equal(res.statusCode, 200);
  const card = res.json();
  assert.equal(card.id, 'AKQ-B4');
  assert.ok(card.power >= 1 && card.power <= 5);
  assert.ok(card.stats.find((s) => s.key === 'hail').grade >= 2, "the tracker's hail still counts when MRMS fails");
  assert.match(card.source, /MRMS/);
  assert.equal((await app.inject({ url: '/api/cells/KXXX-Z9/card' })).statusCode, 404);
  await app.close();
});
