import test from 'node:test';
import assert from 'node:assert/strict';
import { StormTracker } from '../src/stormtrack.js';
import { parseCells, matchWarnings, inGeometry, warningText, cellSummary, movePoint } from '../../shared/stormcells.js';
import { warningTags, normalizeNational } from '../src/providers/severe.js';
import { testApp, mockFetch } from './helpers.js';

const MIN = 60_000;
const T0 = Date.parse('2026-12-15T18:00:00Z');

// A storm moving east at a true 30 mph, seen every 5 minutes with a wobbly
// centroid (±1 km) and a wobbly SCIT motion (±40°, ±10 mph).
function scans(n, { id = (i) => 'AKQ-B4' } = {}) {
  const wob = [[0.6, -0.4, 35, 8], [-0.8, 0.5, -40, -10], [0.4, 0.9, 25, 6], [-0.5, -0.7, -30, -7], [0.9, 0.2, 40, 10], [-0.3, -0.9, -20, -9], [0.7, 0.6, 30, 5], [-0.9, -0.3, -35, -6]];
  const out = [];
  for (let i = 0; i < n; i++) {
    const truth = movePoint({ lat: 37.5, lon: -78.5 }, 90, (30 * 5 * i) / 60);
    const [de, dn, dh, ds] = wob[i % wob.length];
    out.push({ id: id(i), lat: truth.lat + dn / 111.32, lon: truth.lon + de / (111.32 * Math.cos((37.5 * Math.PI) / 180)), t: T0 + i * 5 * MIN, heading: 90 + dh, mph: 30 + ds, track: [] });
  }
  return out;
}

test('the filter steadies a wobbly storm toward its true motion', () => {
  const tr = new StormTracker();
  const raw = scans(8);
  const smooth = raw.map((c) => tr.step([c], c.t)[0]);
  assert.equal(smooth[0].scans, 1);
  assert.equal(smooth[0].heading, raw[0].heading, 'first scan: nothing to smooth yet');
  const err = (c) => Math.abs(((c.heading - 90 + 540) % 360) - 180);
  const rawErr = raw.slice(3).reduce((s, c) => s + err(c), 0) / 5;
  const smoothErr = smooth.slice(3).reduce((s, c) => s + err(c), 0) / 5;
  assert.ok(smoothErr < rawErr / 2, `heading error ${smoothErr.toFixed(1)}° vs raw ${rawErr.toFixed(1)}°`);
  for (const c of smooth.slice(3)) assert.ok(Math.abs(c.mph - 30) <= 6, `speed ${c.mph}`);
  assert.equal(smooth.at(-1).track.length, 4);
  assert.equal(smooth.at(-1).scitMph, raw.at(-1).mph, 'the raw SCIT motion is kept alongside');
  assert.ok(new Set(smooth.map((c) => c.trackKey)).size === 1, 'one storm, one track');
});

test('a storm handed to another radar keeps its track; far jumps start a new one', () => {
  const tr = new StormTracker();
  const raw = scans(4, { id: (i) => (i < 2 ? 'AKQ-B4' : 'LWX-K2') });
  const keys = raw.map((c) => tr.step([c], c.t)[0].trackKey);
  assert.equal(new Set(keys).size, 1);
  const far = { ...raw[3], id: 'AKQ-B4', lat: raw[3].lat + 0.5, t: raw[3].t + 5 * MIN };
  assert.notEqual(tr.step([far], far.t)[0].trackKey, keys[0], '55 km away is a different storm');
  // The same scan served twice (the feed refreshes faster than radars scan) changes nothing.
  const again = tr.step([far], far.t + MIN)[0];
  assert.equal(again.scans, 1);
});

test('old tracks are forgotten', () => {
  const tr = new StormTracker();
  const [c] = scans(1);
  tr.step([c], c.t);
  tr.step([], c.t + 30 * MIN);
  assert.equal(tr.tracks.size, 0);
});

const square = (s, w, n, e) => ({ type: 'Polygon', coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] });

test('storms are matched to the warnings they are in', () => {
  assert.ok(inGeometry({ lat: 37.5, lon: -77.5 }, square(37, -78, 38, -77)));
  assert.ok(!inGeometry({ lat: 38.5, lon: -77.5 }, square(37, -78, 38, -77)));
  const nat = normalizeNational({ features: [
    { geometry: square(37.4, -77.9, 37.7, -77.3), properties: { id: 'tor1', event: 'Tornado Warning', severity: 'Extreme', ends: '2026-12-15T18:30:00Z', parameters: { tornadoDetection: ['RADAR INDICATED'], maxHailSize: ['1.00'] } } },
    { geometry: square(37, -79, 38, -77), properties: { id: 'svr1', event: 'Severe Thunderstorm Warning', severity: 'Severe', parameters: { maxWindGust: ['60 MPH'] } } },
    { geometry: square(30, -100, 45, -70), properties: { id: 'adv', event: 'Wind Advisory', severity: 'Minor' } },
    { geometry: null, properties: { id: 'nogeo', event: 'Tornado Warning' } },
  ] });
  const cells = [
    { id: 'A', lat: 37.55, lon: -77.6, track: [] },
    // West of the tornado box, but heading into it within 15 minutes.
    { id: 'B', lat: 37.55, lon: -78.1, track: [{ min: 15, lat: 37.55, lon: -77.8 }, { min: 30, lat: 37.55, lon: -77.5 }] },
    { id: 'C', lat: 40, lon: -80, track: [] },
  ];
  const out = matchWarnings(cells, nat.features);
  assert.deepEqual(out[0].warnings.map((w) => w.event), ['Tornado Warning', 'Severe Thunderstorm Warning'], 'strongest first; advisories are not storm warnings');
  assert.deepEqual(out[1].warnings.map((w) => w.id), ['tor1', 'svr1']);
  assert.equal(out[2].warnings, undefined);
  assert.equal(warningText(out[0].warnings[0]), 'Tornado Warning (tornado radar indicated, hail 1 in)');
  assert.equal(warningText(out[0].warnings[1]), 'Severe Thunderstorm Warning (wind 60 mph)');
  assert.match(cellSummary(out[0]), /^under a Tornado Warning/);
  assert.equal(warningTags({}), undefined);
});

test('storm routes carry warnings and steadied motion', async () => {
  const json = (b) => new Response(JSON.stringify(b), { headers: { 'content-type': 'application/json' } });
  const fetchImpl = mockFetch({
    'nexrad_attr.geojson': () => json({ type: 'FeatureCollection', features: [
      { geometry: { type: 'Point', coordinates: [-77.6, 37.55] }, properties: { nexrad: 'AKQ', storm_id: 'B4', valid: new Date(Date.now() - MIN).toISOString(), max_dbz: 60, drct: 270, sknt: 26 } },
    ] }),
    'api.weather.gov/alerts/active': () => json({ features: [{ geometry: square(37.4, -77.9, 37.7, -77.3), properties: { id: 'tor1', event: 'Tornado Warning', severity: 'Extreme', parameters: { tornadoDetection: ['OBSERVED'] } } }] }),
  });
  const { app } = await testApp({ fetchImpl });
  const near = (await app.inject({ url: '/api/cells/near?lat=37.54&lon=-77.44' })).json();
  assert.equal(near.cells[0].warnings[0].event, 'Tornado Warning');
  assert.equal(near.cells[0].warnings[0].tags.tornado, 'observed');
  assert.ok(near.cells[0].trackKey);
  const card = (await app.inject({ url: '/api/cells/AKQ-B4/card' })).json();
  assert.equal(card.warnings[0].id, 'tor1');
  await app.close();
});

test('parseCells output still works without the tracker', () => {
  assert.ok(Array.isArray(parseCells({ features: [] })));
});

test('a turning storm is followed within about 20 minutes', () => {
  const tr = new StormTracker();
  let p = { lat: 37.5, lon: -78.5 };
  let last;
  for (let i = 0; i < 9; i++) {
    const h = i < 4 ? 90 : 45;
    if (i) p = movePoint(p, h, (30 * 5) / 60);
    last = tr.step([{ id: 'X', ...p, t: T0 + i * 5 * MIN, heading: h, mph: 30, track: [] }], T0 + i * 5 * MIN)[0];
  }
  assert.ok(Math.abs(last.heading - 45) <= 5, `heading ${last.heading}`);
});
