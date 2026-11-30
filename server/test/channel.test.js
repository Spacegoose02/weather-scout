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
  const quiet = runningOrder({ periods: [{}, {}, {}], alerts: [] }).map((p) => p.id);
  assert.deepEqual(quiet, ['now', 'local', 'local', 'hourly', 'extended', 'sky', 'rocky']);
  const stormy = runningOrder({ periods: [], alerts: [{ event: 'Tornado Warning' }] }).map((p) => p.id);
  assert.deepEqual(stormy, ['now', 'alerts', 'hourly', 'extended', 'sky', 'rocky']);
  const data = { periods: [], alerts: [] };
  assert.equal(pageAt(data, 0).page.id, 'now');
  assert.equal(pageAt(data, 11_500).page.id, 'hourly');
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
import { radarWindow, radarFor, encodeGrid, radarLoop, buildBasemap, mapSize } from '../src/channel/radar.js';
import { frameAt, stormsNearby, lightningNear, dbzColor } from '../../shared/channel/radar.js';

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
  assert.deepEqual([...Buffer.from(b64, 'base64')], [0, 0, 16, 66]);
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
  assert.ok(loop.map.width > 0);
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
    radar: { box, w: 10, h: 10, map: { width: 300, height: 300 }, frames: [{ time: new Date().toISOString(), cells: encodeGrid(grid) }] },
    cells: [{ lat: 37.6, lon: -77.9, level: 'hail', mph: 30, moving: 'East', dir: 'West', miles: 22, eta: 40, track: [{ min: 15, lat: 37.6, lon: -77.7 }, { min: 30, lat: 37.6, lon: -77.5 }] }],
    lightning: [[2, 37.6, -77.8]],
    outlook: { level: 'SLGT', name: 'Slight' },
  };
  assert.ok(runningOrder(data).some((p) => p.id === 'radar'));
  const radarStart = runningOrder(data).slice(0, 1).reduce((s, p) => s + p.ms, 0);
  const map = { width: 300, height: 300, data: new Uint8ClampedArray(300 * 300 * 4).fill(90) };
  for (const theme of THEME_IDS) {
    renderFrame({ data, theme, t: radarStart + 4000 });
    renderFrame({ data, theme, t: radarStart + 4000, map });
  }
});
