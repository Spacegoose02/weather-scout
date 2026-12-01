import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { testApp } from './helpers.js';
import { iconFromText, periodsFromDaily, m3uPlaylist, xmltvGuide } from '../src/channel.js';
import { renderFrame, runningOrder, pageAt, crawlText, plain, WIDTH, HEIGHT } from '../../shared/channel/show.js';
import { THEME_IDS } from '../../shared/channel/themes.js';
import { Frame } from '../../shared/channel/raster.js';
import { decodePng } from '../src/channel/png.js';
import { AppKeys } from '../src/appkeys.js';
import { openDb } from '../src/db.js';

test('forecaster phrases map to weather pictures', () => {
  assert.equal(iconFromText('Chance Showers And Thunderstorms'), 'thunder');
  assert.equal(iconFromText('Rain And Snow Likely'), 'snow');
  assert.equal(iconFromText('Freezing Rain'), 'sleet');
  assert.equal(iconFromText('Mostly Sunny'), 'partly-cloudy');
  assert.equal(iconFromText('Mostly Cloudy'), 'cloudy');
  assert.equal(iconFromText('Patchy Fog'), 'fog');
  assert.equal(iconFromText('Sunny'), 'clear');
});

test('our own daily numbers become forecast periods outside the NWS area', () => {
  const p = periodsFromDaily([
    { time: '2026-11-29', label: 'Rain', high: 50.4, low: 39.6, precipChance: 80, icon: 'rain', gustMax: 30 },
    { time: '2026-11-30', label: 'Clear sky', high: 45, low: 30, precipChance: 0, icon: 'clear' },
    { time: '2026-12-01', label: 'Snow', high: 31, low: 20, precipChance: 60, snowTotal: 2, icon: 'snow' },
  ], { wind: 'mph', precip: 'in' });
  assert.deepEqual(p.map((x) => x.name), ['Today', 'Tomorrow', 'Tuesday']);
  assert.match(p[0].text, /Rain\. High 50°, low 40°\. Chance of rain 80%\. Gusts up to 30 mph\./);
  assert.doesNotMatch(p[1].text, /Chance of rain/);
  assert.match(p[2].text, /Snow 2 in/);
});

test('the playlist has one live channel per theme and passes the app key on', () => {
  const m = m3uPlaylist({ base: 'http://ws.local:8080', key: 'wsk_abcdefghijklmnopqrstuvwxyz' });
  assert.match(m, /^#EXTM3U url-tvg="http:\/\/ws\.local:8080\/channel\/guide\.xml\?key=wsk_/);
  for (const t of THEME_IDS) assert.match(m, new RegExp(`/channel/live/${t}/index\\.m3u8\\?key=wsk_`));
  assert.equal((m.match(/#EXTINF/g) || []).length, THEME_IDS.length);
});

test('the guide lists a day of hourly programmes for every channel', () => {
  const g = xmltvGuide({ base: 'http://x', data: { location: { name: 'Tom & Jerry Town' }, units: { temp: '°F' }, hourly: [{ label: 'Rain', temp: 50.2, precipChance: 70 }] }, now: Date.UTC(2026, 10, 29, 12, 30) });
  assert.equal((g.match(/<programme /g) || []).length, 24 * THEME_IDS.length);
  assert.match(g, /start="20261129120000 \+0000" stop="20261129130000 \+0000"/);
  assert.match(g, /Tom &amp; Jerry Town/);
  assert.match(g, /Rain, 50°F\. Chance of rain 70%\./);
});

test('the show loops through its pages and adds an alerts page only when needed', () => {
  const two = [{}, {}];
  const quiet = runningOrder({ periods: [{}, {}, {}], alerts: [], hourly: two, daily: two }).map((p) => p.id);
  assert.deepEqual(quiet, ['now', 'hourly', 'local', 'local', 'extended', 'sky', 'rocky']);
  const stormy = runningOrder({ periods: [], alerts: [{ event: 'Tornado Warning' }], hourly: two, daily: two }).map((p) => p.id);
  assert.deepEqual(stormy, ['now', 'alerts', 'hourly', 'extended', 'sky', 'rocky']);
  const data = { periods: [], alerts: [], hourly: two };
  assert.equal(pageAt(data, 0).page.id, 'now');
  assert.equal(pageAt(data, 11_500).page.id, 'hourly');
  // Segments can be switched off, but the show is never empty.
  assert.deepEqual(runningOrder(data, ['hourly', 'rocky']).map((p) => p.id), ['hourly', 'rocky']);
  assert.deepEqual(runningOrder(data, ['alerts']).map((p) => p.id), ['now']);
  assert.equal(pageAt(data, 0, ['rocky']).page.id, 'rocky');
});

test('text is cleaned to what the fonts can draw', () => {
  assert.equal(plain('It’s “sunny” — go play 🛝!'), 'It\'s "sunny" - go play !');
});

test('every theme draws a full frame, with or without weather', async () => {
  const { app } = await testApp();
  const data = (await app.inject('/channel/data.json')).json();
  await app.close();
  const rocky = decodePng(fs.readFileSync(new URL('../../web/public/rocky/rocky.png', import.meta.url)));
  assert.equal(rocky.width, 560);
  for (const theme of THEME_IDS) {
    for (const t of [0, 20_000, 45_000, 70_000]) {
      const f = renderFrame({ data, theme, t, rocky });
      assert.equal(f.data.length, WIDTH * HEIGHT * 4);
    }
    const blank = renderFrame({ frame: new Frame(WIDTH, HEIGHT), data: null, theme });
    // Not a black screen: the background and the waiting message are drawn.
    assert.ok(blank.data.some((v, i) => i % 4 !== 3 && v > 40));
  }
  assert.match(crawlText(data), /Tornado Warning/);
});

test('the Christmas channel shows Rocky in his Christmas outfit', () => {
  const read = (n) => decodePng(fs.readFileSync(new URL(`../../web/public/rocky/${n}`, import.meta.url)));
  const rocky = { default: read('rocky.png'), christmas: read('rocky-christmas.png') };
  assert.equal(rocky.christmas.width, rocky.default.width);
  assert.equal(THEME_IDS.at(-1), 'christmas'); // a new channel number (914); the others keep theirs
  const data = { location: { name: 'Home' }, current: { temp: 30, icon: 'snow', label: 'Snow' }, hourly: [], daily: [], periods: [], alerts: [], kid: { fact: 'Snowflakes have six sides.' } };
  const t = runningOrder(data).slice(0, runningOrder(data).findIndex((p) => p.id === 'rocky')).reduce((s, p) => s + p.ms, 0) + 2000;
  const pick = (theme, art) => renderFrame({ data, theme, t, rocky: art }).data;
  // Same frame with only the Christmas picture swapped: the Christmas theme uses it, Rocky Kids doesn't.
  const swapped = { default: rocky.default, christmas: rocky.default };
  assert.notDeepEqual(pick('christmas', rocky), pick('christmas', swapped));
  assert.deepEqual(pick('kids', rocky), pick('kids', swapped));
  // One plain picture still works for every theme.
  assert.equal(pick('christmas', rocky.default).length, WIDTH * HEIGHT * 4);
});

test('the channel data comes from the home location and needs a key when sign-in is on', async () => {
  const { app } = await testApp();
  const r = await app.inject('/channel/data.json');
  assert.equal(r.statusCode, 200);
  const d = r.json();
  assert.equal(d.location.name, 'Richmond, VA');
  assert.ok(d.current.temp != null);
  assert.equal(d.hourly.length, 13);
  assert.ok(d.periods.length >= 3);
  assert.deepEqual(d.alerts.map((a) => a.event).sort(), ['Tornado Warning', 'Wind Advisory']);
  assert.ok(d.kid.fact);
  const page = await app.inject('/channel?theme=kids');
  assert.equal(page.statusCode, 200);
  assert.match(page.body, /Rocky Kids/);
  assert.equal((await app.inject('/channel/js/show.js')).statusCode, 200);
  assert.equal((await app.inject('/channel/js/..%2Fapp.js')).statusCode, 404);
  const m3u = await app.inject({ url: '/channel/playlist.m3u', headers: { host: 'weather.home:8080' } });
  assert.match(m3u.body, /http:\/\/weather\.home:8080\/channel\/live\/retro\/index\.m3u8/);
  assert.match((await app.inject('/channel/guide.xml')).body, /<tv /);
  await app.close();

  const locked = await testApp({ env: { AUTH_REQUIRED: 'true' } });
  assert.equal((await locked.app.inject('/channel/data.json')).statusCode, 401);
  assert.equal((await locked.app.inject('/channel/playlist.m3u')).statusCode, 401);
  const { key } = new AppKeys(openDb(locked.dataDir)).create('TV');
  const withKey = await locked.app.inject({ url: `/channel/playlist.m3u?key=${key}`, headers: { host: 'tv.home' } });
  assert.equal(withKey.statusCode, 200);
  assert.match(withKey.body, new RegExp(`/channel/live/kids/index\\.m3u8\\?key=${key}`));
  assert.equal((await locked.app.inject(`/channel/data.json?key=${key}`)).statusCode, 200);
  assert.equal((await locked.app.inject('/channel/data.json?key=wsk_wrongwrongwrongwrongwrong')).statusCode, 401);
  await locked.app.close();

  const off = await testApp({ env: { CHANNEL: 'off' } });
  assert.equal((await off.app.inject('/channel/data.json')).statusCode, 404);
  await off.app.close();
});

// A stand-in for FFmpeg: reads the frames and writes an HLS playlist.
function fakeFfmpeg(record) {
  return (cmd, args) => {
    const proc = new EventEmitter();
    proc.stdin = new PassThrough();
    proc.stderr = new PassThrough();
    const out = args.at(-1);
    let bytes = 0;
    proc.stdin.on('data', (d) => {
      bytes += d.length;
      if (bytes >= WIDTH * HEIGHT * 4 && !fs.existsSync(out)) {
        fs.writeFileSync(out.replace('index.m3u8', 'seg_000000.ts'), 'ts');
        fs.writeFileSync(out, '#EXTM3U\n#EXT-X-TARGETDURATION:2\n#EXTINF:2.0,\nseg_000000.ts\n');
      }
    });
    proc.kill = () => { record.killed = true; proc.emit('exit', 0); };
    record.cmd = cmd;
    record.args = args;
    setImmediate(() => proc.emit('spawn'));
    return proc;
  };
}

test('tuning in starts a stream, serves its playlist and segments, and stops it when idle', async () => {
  const record = {};
  const { app } = await testApp({ env: { CHANNEL_FPS: '5' } });
  await app.close();
  const { buildApp } = await import('../src/app.js');
  const { loadConfig } = await import('../src/config.js');
  const os = await import('node:os');
  const path = await import('node:path');
  const { mockFetch } = await import('./helpers.js');
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ws-ch-'));
  const config = loadConfig({ DATA_DIR: dataDir, WEB_DIST: path.join(dataDir, 'none'), CHANNEL_FPS: '5' });
  const live = await buildApp({ config, fetchImpl: mockFetch(), logger: false, channelSpawn: fakeFfmpeg(record) });
  const r = await live.inject('/channel/live/retro/index.m3u8');
  assert.equal(r.statusCode, 200, r.body);
  assert.match(r.body, /seg_000000\.ts/);
  assert.equal(record.cmd, 'ffmpeg');
  assert.ok(record.args.includes('libx264'));
  assert.ok(record.args.includes('anullsrc=channel_layout=stereo:sample_rate=48000'));
  const seg = await live.inject('/channel/live/retro/seg_000000.ts');
  assert.equal(seg.statusCode, 200);
  assert.equal(seg.headers['content-type'], 'video/mp2t');
  assert.equal((await live.inject('/channel/live/nope/index.m3u8')).statusCode, 404);
  assert.equal((await live.inject('/channel/live/retro/..%2F..%2Fetc.ts')).statusCode, 404);
  assert.equal(live.channel.status().length, 1);
  // Nobody watching for longer than the idle time: the stream stops.
  live.channel.streams.get('retro').lastHit = Date.now() - 10 * 60_000;
  live.channel.reap();
  assert.equal(live.channel.status().length, 0);
  assert.ok(record.killed);
  await live.close();
});

test('a missing FFmpeg is explained, not a crash', async () => {
  const os = await import('node:os');
  const path = await import('node:path');
  const { buildApp } = await import('../src/app.js');
  const { loadConfig } = await import('../src/config.js');
  const { mockFetch } = await import('./helpers.js');
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ws-ch-'));
  const config = loadConfig({ DATA_DIR: dataDir, WEB_DIST: path.join(dataDir, 'none'), CHANNEL_FFMPEG: '/nonexistent/ffmpeg-here' });
  const live = await buildApp({ config, fetchImpl: mockFetch(), logger: false });
  const r = await live.inject('/channel/live/kids/index.m3u8');
  assert.equal(r.statusCode, 503);
  assert.match(r.json().error, /FFmpeg was not found/);
  assert.equal(live.channel.status().length, 0);
  await live.close();
});

// ---- the Local Radar page ----------------------------------------------------------
import zlib from 'node:zlib';
import os from 'node:os';
import path from 'node:path';
import { radarWindow, radarFor, encodeGrid, radarLoop, buildBasemap } from '../src/channel/radar.js';
import { mapSize } from '../../shared/channel/maps.js';
import { frameAt, stormsNearby, lightningNear, dbzColor, decodeCells, classicColor } from '../../shared/channel/radar.js';

// A plain 8-bit RGB PNG of one colour.
function solidPng(w, h, [r, g, b]) {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf) => { let c = 0xffffffff; for (const x of buf) c = crcTable[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, body) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(body.length);
    const tb = Buffer.concat([Buffer.from(type), body]);
    const c = Buffer.alloc(4); c.writeUInt32BE(crc(tb));
    return Buffer.concat([len, tb, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set([r, g, b], y * (w * 3 + 1) + 1 + x * 3);
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

test('the radar window is about 180 miles across and lines up with the mosaic', () => {
  const { box, win } = radarWindow({ lat: 37.5, lon: -77.5 });
  assert.ok(box.north > 38.7 && box.south < 36.3);
  assert.ok(box.west < -79 && box.east > -76);
  assert.equal((win.x1 - win.x0) % 4, 0);
  // Nearby places share one window.
  assert.deepEqual(radarFor({ lat: 37.54, lon: -77.43 }).box, radarFor({ lat: 37.49, lon: -77.47 }).box);
  const size = mapSize(box, 720, 500);
  assert.ok(size.width <= 720 && size.height <= 500);
});

test('radar grids pack into one byte a cell and colour by strength', () => {
  const b64 = encodeGrid({ w: 4, h: 1, data: new Float32Array([NaN, 2, 20.4, 70]) });
  // Run length coded: two empty cells, then one each of 16 and 66.
  assert.deepEqual([...Buffer.from(b64, 'base64')], [2, 0, 1, 16, 1, 66]);
  assert.deepEqual([...decodeCells(b64, 4)], [0, 0, 16, 66]);
  const long = new Float32Array(600).fill(30);
  assert.equal(decodeCells(encodeGrid({ w: 600, h: 1, data: long }), 600).filter((v) => v === 26).length, 600);
  assert.ok(classicColor(20) && classicColor(10) === null);
  assert.equal(dbzColor(2), null);
  assert.ok(dbzColor(20)[1] > dbzColor(20)[0]); // green
  assert.ok(dbzColor(50)[0] > 150); // red
});

test('the radar loop has six frames, oldest first, and is skipped outside the US', async () => {
  const latest = Date.UTC(2026, 10, 29, 22, 0);
  const fake = {
    latest: async () => latest,
    png: async () => Buffer.alloc(0),
    cache: { wrap: async (key) => ({ w: 3, h: 2, data: new Float32Array([NaN, 30, 45, NaN, NaN, 60]), key }) },
  };
  const loop = await radarLoop(fake, { lat: 37.54, lon: -77.43 });
  assert.equal(loop.frames.length, 6);
  assert.equal(loop.frames.at(-1).time, new Date(latest).toISOString());
  assert.equal(loop.frames[0].time, new Date(latest - 25 * 60_000).toISOString());
  assert.equal(loop.w, 3);
  assert.ok('motion' in loop);
  assert.equal(await radarLoop(fake, { lat: 51.5, lon: -0.1 }), null);
});

test('the street map is stitched from tiles, labels are optional, and it is kept on disk', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ws-map-'));
  let calls = 0;
  const fetchImpl = async (url) => {
    calls++;
    if (url.includes('Reference')) return new Response('nope', { status: 404 });
    return new Response(solidPng(256, 256, [30, 40, 50]), { headers: { 'content-type': 'image/png' } });
  };
  const box = { west: -78.7, east: -76.2, north: 38.8, south: 36.3 };
  const m = await buildBasemap(box, 200, 160, { fetchImpl, cacheDir: dir, log: null });
  assert.equal(m.data.length, 200 * 160 * 4);
  assert.deepEqual([...m.data.subarray(0, 4)], [30, 40, 50, 255]);
  const before = calls;
  const again = await buildBasemap(box, 200, 160, { fetchImpl, cacheDir: dir });
  assert.equal(calls, before); // from disk
  assert.deepEqual([...again.data.subarray(400, 404)], [30, 40, 50, 255]);
  // No base tiles: an error, so the page falls back to a plain map.
  await assert.rejects(buildBasemap({ ...box, west: -79 }, 200, 160, { fetchImpl: async () => new Response('x', { status: 500 }) }));
});

test('storms heading here come first, and lightning is counted by distance', () => {
  const list = stormsNearby([
    { level: 'tornado', miles: 60, eta: null },
    { level: 'storm', miles: 30, eta: 40 },
    { level: 'hail', miles: 20, eta: 15 },
  ]);
  assert.deepEqual(list.map((c) => c.level), ['hail', 'storm', 'tornado']);
  const home = { lat: 37.5, lon: -77.5 };
  const ln = lightningNear([[1, 37.52, -77.5], [3, 37.9, -77.5], [9, 38.5, -77.5]], home);
  assert.equal(ln.total, 3);
  assert.equal(ln.within10, 1);
  assert.equal(ln.within30, 2);
  assert.equal(ln.closest, 1);
  // The loop plays each frame, then holds the newest.
  assert.equal(frameAt(6, 0), 0);
  assert.equal(frameAt(6, 550 * 5 + 10), 5);
  assert.equal(frameAt(6, 550 * 6 + 1000), 5);
});

test('the radar page draws in every theme, with or without a street map', () => {
  const grid = { w: 10, h: 10, data: new Float32Array(100).map((_, i) => (i % 3 ? 40 : NaN)) };
  const box = radarFor({ lat: 37.54, lon: -77.43 }).box;
  const data = {
    location: { name: 'Home', lat: 37.54, lon: -77.43 },
    current: { temp: 50, icon: 'rain', label: 'Rain', isDay: true },
    hourly: [], daily: [], periods: [], alerts: [],
    radar: { box, w: 10, h: 10, motion: { dx: 0.5, dy: 0 }, frames: [{ time: new Date().toISOString(), cells: encodeGrid(grid) }] },
    cells: [{ lat: 37.6, lon: -77.9, level: 'hail', mph: 30, moving: 'East', dir: 'West', miles: 22, eta: 40, track: [{ min: 15, lat: 37.6, lon: -77.7 }, { min: 30, lat: 37.6, lon: -77.5 }] }],
    lightning: [[2, 37.6, -77.8]],
    outlook: { level: 'SLGT', name: 'Slight' },
  };
  assert.ok(runningOrder(data).some((p) => p.id === 'radar'));
  const radarStart = runningOrder(data).slice(0, 1).reduce((s, p) => s + p.ms, 0);
  const mapFor = (v) => ({ width: v.width, height: v.height, data: new Uint8ClampedArray(v.width * v.height * 4).fill(90) });
  for (const theme of THEME_IDS) {
    for (const extra of [0, 16_000]) { // the radar, then Future Radar
      renderFrame({ data, theme, t: radarStart + 4000 + extra });
      renderFrame({ data, theme, t: radarStart + 4000 + extra, mapFor });
    }
  }
});

// ---- maps, the new segments and the radio ----------------------------------------
import { vectorMap } from '../src/channel/vectormap.js';
import { mapView, placesIn, nearestPlaces, travelCities, inLower48 } from '../../shared/channel/maps.js';
import { parseObservation, parseMultiForecast, multiForecastUrl, outlookAreas, thinRing } from '../src/channel/feeds.js';
import { SEGMENTS, segmentStatus } from '../../shared/channel/show.js';
import { musicUrlMap } from '../src/config.js';
import { ChannelStreamer } from '../src/channel.js';
import { moonPhases } from '../src/sky.js';

test('the drawn maps show land, water and borders, with no downloads', () => {
  const box = { west: -77.5, east: -75.5, north: 38.5, south: 37.5 }; // Virginia's Eastern Shore and the Bay
  const m = vectorMap(box, 200, 100, { style: 'classic' });
  const colours = new Set();
  for (let i = 0; i < m.data.length; i += 4) colours.add(`${m.data[i]},${m.data[i + 1]},${m.data[i + 2]}`);
  assert.ok(colours.has('36,71,154')); // water
  assert.ok(colours.has('139,139,149')); // land
  assert.ok(colours.size > 10); // and lines
  const dark = vectorMap(box, 50, 25, { style: 'dark', counties: false });
  assert.equal(dark.data.length, 50 * 25 * 4);
});

test('map views, town labels and the nearest weather stations', () => {
  const home = { lat: 37.54, lon: -77.43 };
  assert.ok(inLower48(home));
  assert.equal(inLower48({ lat: 51.5, lon: -0.1 }), false);
  const region = mapView({ location: home }, 'region', 'dark');
  assert.ok(region.width <= 1200 && region.height <= 506);
  assert.match(region.key, /^region:dark:/);
  const towns = placesIn(region, { gap: 150, max: 10, minRank: 2, home });
  assert.ok(towns.length >= 5 && towns.length <= 10);
  assert.ok(towns.some((t) => t.city === 'Washington'));
  assert.equal(mapView({ location: { lat: 51.5, lon: -0.1 } }, 'region', 'dark'), null);
  assert.equal(mapView({}, 'radar', 'street'), null);
  const near = nearestPlaces(home);
  assert.equal(near[0].code, 'RIC');
  assert.ok(near.every((p) => /^K/.test(p.station) && p.miles <= 150));
  const travel = travelCities();
  assert.ok(travel.length >= 20);
  assert.equal(travel.find((c) => c.code === 'JFK').city, 'New York');
  // The close-up radar shows the middle of the wide radar.
  const radar = { box: radarFor(home).box };
  const wide = mapView({ radar }, 'radar-wide', 'classic');
  const close = mapView({ radar }, 'radar', 'street');
  assert.ok(close.box.west > wide.box.west && close.box.east < wide.box.east);
});

test('station readings, many-town forecasts and the outlook outline are read', () => {
  const now = Date.parse('2026-11-30T20:00:00Z');
  const obs = parseObservation({ properties: { timestamp: '2026-11-30T19:51:00+00:00', temperature: { value: 10 }, textDescription: 'Light Rain', windSpeed: { value: 16.1 }, windDirection: { value: 340 }, relativeHumidity: { value: 81.2 } } }, 'imperial', now);
  assert.deepEqual([obs.temp, obs.icon, obs.windSpeed, obs.humidity], [50, 'rain', 10, 81]);
  assert.equal(parseObservation({ properties: { timestamp: '2026-11-30T10:00:00Z', temperature: { value: 10 } } }, 'imperial', now), null); // too old
  assert.equal(parseObservation({ properties: { timestamp: '2026-11-30T19:51:00Z', temperature: { value: null } } }, 'imperial', now), null);
  const pts = [{ code: 'RIC', city: 'Richmond', lat: 37.5, lon: -77.3 }, { code: 'ROA', city: 'Roanoke', lat: 37.3, lon: -79.9 }];
  assert.match(decodeURIComponent(multiForecastUrl(pts, "imperial")), /latitude=37\.500,37\.300.*temperature_unit=fahrenheit/);
  const raw = pts.map((_, i) => ({ current: { temperature_2m: 50.4 + i, weather_code: 3, is_day: 0 }, daily: { time: ['2026-11-30', '2026-12-01'], weather_code: [0, 61], temperature_2m_max: [55, 60], temperature_2m_min: [33, 40] } }));
  const fc = parseMultiForecast(raw, pts);
  assert.equal(fc[1].now.temp, 51);
  assert.equal(fc[0].days[1].icon, 'rain');
  const ring = Array.from({ length: 200 }, (_, i) => [-90 + Math.cos(i / 120) * 5, 35 + Math.sin(i / 120) * 3]);
  assert.ok(thinRing(ring).length < 120);
  const areas = outlookAreas({ features: [
    { properties: { label: 'SLGT' }, geometry: { type: 'Polygon', coordinates: [ring] } },
    { properties: { label: 'TSTM' }, geometry: { type: 'MultiPolygon', coordinates: [[ring], [ring]] } },
    { properties: { label: 'SIGN' }, geometry: { type: 'Polygon', coordinates: [ring] } },
  ] });
  assert.deepEqual(areas.map((a) => [a.label, a.rings.length]), [['TSTM', 2], ['SLGT', 1]]);
});

test('the moon phases come in order', () => {
  const p = moonPhases(Date.parse('2026-12-01T00:00:00Z'));
  assert.deepEqual(p.map((x) => x.name), ['Last', 'New', 'First', 'Full']);
  assert.ok(Math.abs(Date.parse(p[1].time) - Date.parse('2026-12-09T00:52:00Z')) < 3 * 3600_000);
});

test('every new page draws in every theme, and segment states are reported', () => {
  const home = { name: 'Richmond', lat: 37.54, lon: -77.43 };
  const box = radarFor(home).box;
  const grid = { w: 10, h: 10, data: new Float32Array(100).map((_, i) => (i % 3 ? 40 : NaN)) };
  const ring = [[-90, 33], [-75, 33], [-75, 40], [-90, 40]];
  const day = (k) => ({ time: `2026-12-0${k + 1}`, high: 50 + k, low: 30 + k, icon: 'rain', label: 'Rain' });
  const data = {
    location: home, timezone: 'America/New_York', units: { temp: '°F', wind: 'mph', precip: 'in' }, lower48: true,
    current: { temp: 50, icon: 'clear', label: 'Clear', isDay: false },
    hourly: [{ time: '2026-11-30T20:00', temp: 50 }, { time: '2026-11-30T21:00', temp: 49 }],
    daily: [day(0), day(1), day(2)], periods: [{ name: 'Tonight', text: 'Clear.' }], alerts: [],
    radar: { box, w: 10, h: 10, motion: null, frames: [{ time: new Date().toISOString(), cells: encodeGrid(grid) }] },
    observations: [{ city: 'Richmond', temp: 50, label: 'Clear', windSpeed: 0 }, { city: 'Norfolk', temp: 52, label: 'Fog', windSpeed: 8, windDir: 10 }],
    regional: [{ city: 'Washington', lat: 38.85, lon: -77.04, now: { temp: 44, icon: 'cloudy' }, tomorrow: day(1) }],
    travel: Array.from({ length: 11 }, (_, i) => ({ city: `City ${i}`, days: [day(0), day(1), day(2)] })),
    climate: { label: 'Nov 30', since: 1940, normal: { high: 54, low: 34, rainChance: 30 }, records: { warmestHigh: { value: 79, year: 1991 }, coldestLow: { value: 14, year: 1929 } }, today: { high: 55, low: 34, words: 'close to normal', record: null }, lastYear: { year: 2025, high: 48, low: 31 } },
    outlook: { level: 'SLGT', name: 'Slight', days: [{ day: 1, level: 'SLGT' }, { day: 2, level: 'NONE' }, null], areas: [{ label: 'SLGT', rings: [ring] }] },
    moon: { name: 'Waning gibbous', illumination: 78, waxing: false, phases: [{ name: 'Last', time: '2026-12-01T06:09:00Z' }, { name: 'New', time: '2026-12-09T00:52:00Z' }] },
  };
  const pages = runningOrder(data);
  for (const id of ['future', 'obs', 'regionNow', 'regionNext', 'travel', 'climate', 'spc', 'sky']) assert.ok(pages.some((p) => p.id === id), id);
  assert.equal(pages.filter((p) => p.id === 'travel').length, 2);
  const mapFor = (v) => ({ width: v.width, height: v.height, data: new Uint8ClampedArray(v.width * v.height * 4).fill(120) });
  for (const theme of THEME_IDS) {
    let t = 0;
    for (const p of pages) {
      renderFrame({ data, theme, t: t + 3000, mapFor });
      t += p.ms;
    }
  }
  const st = segmentStatus(data);
  assert.equal(st.obs, 'ready');
  assert.equal(st.alerts, 'none');
  assert.equal(segmentStatus({ ...data, observations: null }).obs, 'failed');
  assert.equal(segmentStatus({ ...data, observations: null, lower48: false }).obs, 'none');
  assert.equal(segmentStatus(null).now, 'loading');
  assert.equal(Object.keys(st).length, SEGMENTS.length);
});

test('internet radio plays under the TV stream, per theme, and falls back when it drops', () => {
  assert.deepEqual(musicUrlMap('retro=https://a.example/x.mp3, vhs = http://b.example/y\nbad'), { retro: 'https://a.example/x.mp3', vhs: 'http://b.example/y' });
  const cfg = { channel: { fps: 15, videoBitrate: '1500k', musicDir: '/nonexistent', musicUrl: 'https://radio.example/all.mp3', musicUrls: { vhs: 'https://radio.example/vhs.aac' }, musicVolume: 60, segments: ['now', 'radar', 'bogus'] } };
  const s = new ChannelStreamer({ cfg, getData: async () => null, dir: fs.mkdtempSync(path.join(os.tmpdir(), 'ws-radio-')) });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ws-radio-'));
  const retro = s.ffmpegArgs(dir, 'retro');
  assert.equal(retro[retro.indexOf('-reconnect') + 1], '1');
  assert.ok(retro.includes('https://radio.example/all.mp3'));
  assert.ok(retro.includes('volume=0.6'));
  assert.ok(!retro.includes('anullsrc=channel_layout=stereo:sample_rate=48000'));
  assert.ok(s.ffmpegArgs(dir, 'vhs').includes('https://radio.example/vhs.aac'));
  assert.deepEqual(s.segments(), ['now', 'radar']);
  // A stream that just failed is skipped for a while.
  s.radioDown.set('https://radio.example/all.mp3', Date.now());
  assert.ok(s.ffmpegArgs(dir, 'retro').includes('anullsrc=channel_layout=stereo:sample_rate=48000'));
  s.close();
});

test('the browser gets map pictures and the radio through the server', async () => {
  const { buildApp } = await import('../src/app.js');
  const { loadConfig } = await import('../src/config.js');
  const { mockFetch } = await import('./helpers.js');
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ws-ch-'));
  const base = mockFetch();
  const fetchImpl = async (url, opts) => (String(url).startsWith('https://radio.example/') ? new Response('ID3fakeaudio', { headers: { 'content-type': 'audio/mpeg' } }) : base(url, opts));
  const config = loadConfig({ DATA_DIR: dataDir, WEB_DIST: path.join(dataDir, 'none'), CHANNEL_MUSIC_URL: 'https://radio.example/live.mp3' });
  const app = await buildApp({ config, fetchImpl, logger: false });
  const m = await app.inject('/channel/map.bin?view=radar-wide&style=classic');
  assert.equal(m.statusCode, 200, m.body);
  const size = m.headers['x-map-key'].split(':').at(-1);
  const [w, h] = size.split('x').map(Number);
  assert.equal(zlib.gunzipSync(m.rawPayload).length, w * h * 4);
  assert.equal((await app.inject('/channel/map.bin?view=moon&style=classic')).statusCode, 400);
  const radio = await app.inject('/channel/radio/retro');
  assert.equal(radio.statusCode, 200);
  assert.equal(radio.headers['content-type'], 'audio/mpeg');
  assert.equal(radio.body, 'ID3fakeaudio');
  const page = await app.inject('/channel');
  assert.match(page.body, /const RADIO = \["retro"/);
  await app.close();
});
