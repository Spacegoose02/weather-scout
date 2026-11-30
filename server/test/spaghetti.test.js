import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { parseAdeck, parseLat, parseLon, spread, agreementText, adeckUrl } from '../src/spaghetti.js';
import { testApp, mockFetch } from './helpers.js';

// a-deck rows: BASIN, CY, YYYYMMDDHH, TECHNUM, TECH, TAU, LAT, LON, VMAX, MSLP, ...
const row = (tech, cycle, tau, lat, lon, vmax = 80, rad = '34') => `AL, 09, ${cycle},   03, ${tech}, ${String(tau).padStart(3)}, ${lat}, ${lon}, ${vmax}, 980, XX, ${rad}, NEQ, 0, 0, 0, 0`;
function deck() {
  const lines = [];
  const track = (tech, cycle, dLon = 0) => {
    for (const tau of [0, 12, 24, 48, 72, 96, 120]) {
      const lat = 240 + tau; // 24.0N, moving north
      const lon = 800 + Math.round(tau / 2) + dLon; // 80.0W, moving west
      lines.push(row(tech, cycle, tau, `${lat}N`, `${String(lon).padStart(4, '0')}W`));
      lines.push(row(tech, cycle, tau, `${lat}N`, `${String(lon).padStart(4, '0')}W`, 80, '50')); // a wind-radii repeat
    }
  };
  track('OFCL', '2026091512');
  track('AVNO', '2026091506', 30); // raw GFS, older...
  track('AVNI', '2026091512', 5); // ...its on-time twin wins
  track('EMXI', '2026091512', -10);
  track('HFAI', '2026091512', 20);
  track('TVCN', '2026091512', 2);
  track('AP01', '2026091512', 60);
  track('AP02', '2026091512', -60);
  track('SHIP', '2026091512'); // intensity aid: skipped
  track('EMXI', '2026091400', 300); // an old run: replaced
  track('NVGI', '2026091318'); // too old compared with the newest cycle
  return lines.join('\n');
}

test('reads lat/lon the ATCF way', () => {
  assert.equal(parseLat('245N'), 24.5);
  assert.equal(parseLat('125S'), -12.5);
  assert.equal(parseLon('0801W'), -80.1);
  assert.equal(parseLon('1795E'), 179.5);
  assert.equal(parseLon('1805W'), 179.5);
  assert.equal(parseLat('x'), null);
});

test('keeps the newest run of each aid and the interesting aids only', () => {
  const { cycle, tracks } = parseAdeck(deck());
  assert.equal(cycle, '2026-09-15T12:00:00.000Z');
  const ids = tracks.map((t) => t.id);
  assert.deepEqual(ids, ['OFCL', 'TVCN', 'AVNI', 'EMXI', 'HFAI', 'AP01', 'AP02']);
  const of = tracks[0];
  assert.equal(of.group, 'official');
  assert.equal(of.points.length, 7);
  assert.deepEqual(of.points[0], { tau: 0, lat: 24, lon: -80, windKt: 80 });
  assert.equal(tracks.find((t) => t.id === 'EMXI').points[0].lon, -79);
  assert.ok(tracks.find((t) => t.id === 'AP01').name.includes('Ensemble'));
  const s = spread(tracks, 72);
  assert.ok(s > 0 && s < 100, `spread ${s}`);
  assert.match(agreementText(tracks), /In 3 days the models are/);
});

test('/api/tropics/:id/models', async () => {
  const fetchImpl = mockFetch({ 'ftp.nhc.noaa.gov': () => new Response(zlib.gzipSync(Buffer.from(deck()))) });
  const { app } = await testApp({ fetchImpl });
  const r = (await app.inject({ url: '/api/tropics/AL092026/models' })).json();
  assert.equal(r.storm, 'al092026');
  assert.equal(r.tracks.length, 7);
  assert.ok(fetchImpl.calls.some((c) => c.url === adeckUrl('al092026')));
  assert.equal((await app.inject({ url: '/api/tropics/../etc/models' })).statusCode, 404);
  assert.equal((await app.inject({ url: '/api/tropics/zz1/models' })).statusCode, 404);
  await app.close();
});
