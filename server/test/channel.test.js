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
