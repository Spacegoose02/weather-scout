// The Weather Scout Channel: a looping, TV-style local forecast.
//
//   /channel                     the show in a browser, full screen (?theme=retro|kids|night|synthwave)
//   /channel/data.json           what the show draws (the home location, or ?lat=&lon=)
//   /channel/playlist.m3u        one live channel per theme, for IPTV apps (BingeBandit, Jellyfin, Plex, VLC...)
//   /channel/guide.xml           an XMLTV guide for those channels
//   /channel/live/<theme>/index.m3u8   the live HLS stream of one theme
//
// The pictures come from shared/channel/show.js. The browser draws them itself;
// for the TV stream this server draws the same frames and pipes them into
// FFmpeg, which turns them into HLS. A stream starts when someone tunes in and
// stops a minute after the last viewer leaves, so an idle server does no work.
//
// When the server needs sign-in, add ?key=wsk_... (an app key from Family &
// settings, Connected apps) to the playlist and guide URLs; the key is passed on
// to every stream link inside them.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Frame } from '../../shared/channel/raster.js';
import { renderFrame, WIDTH, HEIGHT, plain } from '../../shared/channel/show.js';
import { THEMES, THEME_IDS } from '../../shared/channel/themes.js';
import { decodePng } from './channel/png.js';
import { buildBasemap } from './channel/radar.js';
import zlib from 'node:zlib';

const MIN = 60_000;
const HERE = path.dirname(fileURLToPath(import.meta.url));
const SHARED = path.resolve(HERE, '../../shared/channel');
const SCRIPTS = new Set(['show.js', 'raster.js', 'icons.js', 'themes.js', 'fonts.js', 'radar.js']);
const MUSIC = /\.(mp3|m4a|aac|ogg|opus|flac|wav)$/i;

// ---- the data the show draws ---------------------------------------------------
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** A weather picture for a forecaster's short phrase ("Chance Rain Showers"). */
export function iconFromText(text = '') {
  const s = text.toLowerCase();
  if (/thunder|t-storm/.test(s)) return 'thunder';
  if (/freezing|sleet|ice|wintry/.test(s)) return 'sleet';
  if (/snow|flurr|blizzard/.test(s)) return 'snow';
  if (/drizzle/.test(s)) return 'drizzle';
  if (/rain|shower/.test(s)) return 'rain';
  if (/fog|haze|smoke|mist/.test(s)) return 'fog';
  if (/partly|mostly sunny|mostly clear|few clouds/.test(s)) return 'partly-cloudy';
  if (/cloud|overcast|gloomy/.test(s)) return 'cloudy';
  return 'clear';
}

/** Forecast periods from our own daily numbers, for places the NWS doesn't cover. */
export function periodsFromDaily(daily = [], units = {}) {
  return daily.slice(0, 6).map((d, i) => {
    const name = i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : DAY_NAMES[new Date(`${d.time}T12:00:00Z`).getUTCDay()];
    const bits = [`${d.label || 'Fair'}.`];
    if (d.high != null) bits.push(`High ${Math.round(d.high)}°, low ${Math.round(d.low)}°.`);
    if (d.precipChance != null && d.precipChance >= 10) bits.push(`Chance of rain ${d.precipChance}%.`);
    if (d.snowTotal) bits.push(`Snow ${d.snowTotal} ${units.precip === 'mm' ? 'cm' : 'in'}.`);
    if (d.gustMax != null && d.gustMax >= 25) bits.push(`Gusts up to ${Math.round(d.gustMax)} ${units.wind || ''}.`);
    return { name, text: bits.join(' '), icon: d.icon, isDay: true };
  });
}

/** Trim the app's weather down to what the channel shows. */
export function channelPayload({ location, forecast: fc, alerts = [], air = null, text = null, kid = null, moon = null, radar = null, cells = null, lightning = null, outlook = null }) {
  const nws = text?.available ? text.periods : [];
  const periods = nws.length
    ? nws.slice(0, 6).map((p) => ({ name: p.name, text: p.detailed || p.short, icon: iconFromText(p.short || p.detailed), isDay: p.isDaytime }))
    : periodsFromDaily(fc.daily, fc.units);
  const pick = (o, keys) => Object.fromEntries(keys.map((k) => [k, o?.[k] ?? null]));
  return {
    location: { name: location.name || null, lat: location.lat, lon: location.lon },
    timezone: fc.timezone || null,
    units: fc.units,
    current: pick(fc.current, ['temp', 'feelsLike', 'humidity', 'dewPoint', 'pressure', 'pressureTrend3h', 'windSpeed', 'windDir', 'windGust', 'uv', 'cloudCover', 'visibility', 'isDay', 'icon', 'label']),
    hourly: (fc.hourly || []).slice(0, 13).map((h) => pick(h, ['time', 'temp', 'precipChance', 'icon', 'isDay', 'label'])),
    daily: (fc.daily || []).slice(0, 7).map((d) => pick(d, ['time', 'high', 'low', 'icon', 'label', 'precipChance', 'uvMax', 'sunrise', 'sunset', 'snowTotal', 'gustMax'])),
    periods,
    alerts: alerts.slice(0, 4).map((a) => ({ event: a.event, headline: a.headline, severity: a.severity, kid: a.kid || null })),
    air: air?.aqi != null ? { aqi: air.aqi, label: air.category?.label || null, color: air.category?.color || null } : null,
    moon: moon ? pick(moon, ['name', 'illumination', 'waxing', 'daysToFull']) : null,
    kid: kid ? {
      fact: kid.fact?.text || null,
      playground: kid.playground ? { rating: kid.playground.rating, label: kid.playground.label, reasons: kid.playground.reasons || [] } : null,
      checklist: (kid.checklist || []).map((c) => ({ label: c.label })),
    } : null,
    radar: radar || null,
    cells: cells ? cells.map((c) => ({
      lat: c.lat,
      lon: c.lon,
      level: c.level,
      dbz: c.dbz ?? null,
      hailIn: c.hailIn ?? null,
      mph: c.mph ?? null,
      moving: c.moving || null,
      dir: c.dir || null,
      miles: c.miles ?? null,
      eta: c.threat ? c.threat.eta : null,
      track: (c.track || []).map((p) => ({ min: p.min, lat: p.lat, lon: p.lon })),
    })) : null,
    lightning: lightning || null,
    outlook: outlook || null,
    updatedAt: new Date().toISOString(),
  };
}

// ---- the IPTV playlist and guide ----------------------------------------------------
const xml = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const channelId = (theme) => `weather-scout-${theme}`;
const channelName = (theme) => `Weather Scout ${THEMES[theme].name}`;
const withKey = (url, key) => (key ? `${url}${url.includes('?') ? '&' : '?'}key=${encodeURIComponent(key)}` : url);

export function m3uPlaylist({ base, key, themes = THEME_IDS }) {
  const lines = [`#EXTM3U url-tvg="${withKey(`${base}/channel/guide.xml`, key)}"`];
  themes.forEach((t, i) => {
    lines.push(`#EXTINF:-1 tvg-id="${channelId(t)}" tvg-name="${channelName(t)}" tvg-chno="${900 + i}" tvg-logo="${base}/icon-512.png" group-title="Weather Scout",${channelName(t)}`);
    lines.push(withKey(`${base}/channel/live/${t}/index.m3u8`, key));
  });
  return `${lines.join('\n')}\n`;
}

const xmltvTime = (ms) => `${new Date(ms).toISOString().replace(/[-:T]/g, '').slice(0, 14)} +0000`;

/** An hour-by-hour guide for the next day, with that hour's forecast as the description. */
export function xmltvGuide({ base, data, themes = THEME_IDS, now = Date.now() }) {
  const out = ['<?xml version="1.0" encoding="UTF-8"?>', '<tv generator-info-name="Weather Scout">'];
  for (const t of themes) {
    out.push(`  <channel id="${channelId(t)}"><display-name>${xml(channelName(t))}</display-name><icon src="${xml(`${base}/icon-512.png`)}"/></channel>`);
  }
  const hourMs = 3600_000;
  const start = Math.floor(now / hourMs) * hourMs;
  const place = data?.location?.name || 'your area';
  const u = data?.units || {};
  for (const t of themes) {
    for (let i = 0; i < 24; i++) {
      const s = start + i * hourMs;
      const h = data?.hourly?.[i];
      const desc = h
        ? `${h.label || ''}, ${Math.round(h.temp)}${u.temp || '°'}. Chance of rain ${h.precipChance ?? 0}%.`
        : 'The latest local forecast, current conditions and alerts, on a loop.';
      out.push(`  <programme start="${xmltvTime(s)}" stop="${xmltvTime(s + hourMs)}" channel="${channelId(t)}">`
        + `<title>${xml(`Local Forecast for ${place}`)}</title><desc>${xml(plain(desc))}</desc><category>Weather</category></programme>`);
    }
  }
  out.push('</tv>');
  return `${out.join('\n')}\n`;
}

// ---- the live stream ---------------------------------------------------------------
export class ChannelStreamer {
  /**
   * getData() resolves to the show's data for the home location. spawnImpl is
   * for tests. Streams are written under dir (one folder per theme).
   */
  constructor({ cfg, getData, log, spawnImpl = spawn, dir, rocky = null, getMap = null }) {
    this.getMap = getMap;
    this.map = null;
    this.cfg = cfg;
    this.getData = getData;
    this.log = log;
    this.spawn = spawnImpl;
    this.dir = dir || path.join(os.tmpdir(), `weather-scout-channel-${process.pid}`);
    this.rocky = rocky;
    this.streams = new Map();
    this.data = null;
    this.dataAt = 0;
    this.ffmpegMissing = false;
    this.reaper = setInterval(() => this.reap(), 10_000);
    this.reaper.unref?.();
  }

  get opts() {
    return this.cfg.channel;
  }

  status() {
    return [...this.streams.values()].map((s) => ({ theme: s.theme, startedAt: s.startedAt, lastViewer: s.lastHit, frames: s.frame }));
  }

  async refresh(force = false) {
    if (!force && this.data && Date.now() - this.dataAt < 5 * MIN) return this.data;
    try {
      this.data = await this.getData();
      this.dataAt = Date.now();
      const r = this.data?.radar;
      if (r && this.getMap) {
        this.getMap(r.box, r.map).then((m) => { this.map = m; }).catch(() => { this.map = null; });
      }
    } catch (err) {
      this.log?.warn({ err: err.message }, 'channel: could not refresh the weather');
      this.dataAt = Date.now() - 4 * MIN; // try again in a minute
    }
    return this.data;
  }

  musicFiles() {
    try {
      return fs.readdirSync(this.opts.musicDir).filter((f) => MUSIC.test(f)).sort().map((f) => path.join(this.opts.musicDir, f));
    } catch {
      return [];
    }
  }

  ffmpegArgs(outDir) {
    const { fps, videoBitrate } = this.opts;
    const music = this.musicFiles();
    const audio = music.length
      ? (() => {
        const list = path.join(outDir, 'music.txt');
        fs.writeFileSync(list, music.map((f) => `file '${f.replace(/'/g, "'\\''")}'`).join('\n'));
        return ['-stream_loop', '-1', '-f', 'concat', '-safe', '0', '-i', list];
      })()
      : ['-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=48000'];
    return [
      '-hide_banner', '-loglevel', 'warning',
      '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${WIDTH}x${HEIGHT}`, '-framerate', String(fps), '-i', 'pipe:0',
      ...audio,
      '-map', '0:v', '-map', '1:a',
      '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p',
      '-g', String(fps * 2), '-keyint_min', String(fps * 2), '-sc_threshold', '0',
      '-b:v', videoBitrate, '-maxrate', videoBitrate, '-bufsize', '4M',
      '-c:a', 'aac', '-b:a', '128k', '-ar', '48000', '-ac', '2',
      '-f', 'hls', '-hls_time', '2', '-hls_list_size', '8',
      '-hls_flags', 'delete_segments+independent_segments+omit_endlist',
      '-hls_segment_filename', path.join(outDir, 'seg_%06d.ts'),
      path.join(outDir, 'index.m3u8'),
    ];
  }

  /** Start (or keep alive) the stream for a theme. Resolves once its playlist exists. */
  async ensure(theme) {
    let s = this.streams.get(theme);
    if (s) {
      s.lastHit = Date.now();
      return s.ready;
    }
    if (this.streams.size >= this.opts.maxStreams) {
      const err = new Error(`This server runs at most ${this.opts.maxStreams} channel streams at once.`);
      err.statusCode = 503;
      throw err;
    }
    const outDir = path.join(this.dir, theme);
    fs.rmSync(outDir, { recursive: true, force: true });
    fs.mkdirSync(outDir, { recursive: true });
    s = { theme, outDir, startedAt: Date.now(), lastHit: Date.now(), frame: 0, stopped: false };
    this.streams.set(theme, s);
    s.ready = this.#start(s).catch((err) => {
      this.stop(theme);
      throw err;
    });
    return s.ready;
  }

  async #start(s) {
    await this.refresh();
    const proc = this.spawn(this.opts.ffmpeg, this.ffmpegArgs(s.outDir), { stdio: ['pipe', 'ignore', 'pipe'] });
    s.proc = proc;
    let stderr = '';
    proc.stderr?.on('data', (d) => { stderr = (stderr + d).slice(-2000); });
    const spawned = new Promise((resolve, reject) => {
      proc.once('error', (err) => {
        if (err.code === 'ENOENT') this.ffmpegMissing = true;
        const e = new Error(err.code === 'ENOENT' ? `FFmpeg was not found (${this.opts.ffmpeg}). Install it, or set CHANNEL_FFMPEG.` : err.message);
        e.statusCode = 503;
        reject(e);
      });
      proc.once('spawn', resolve);
    });
    proc.once('exit', (code) => {
      if (!s.stopped) this.log?.warn({ code, stderr: stderr.trim().split('\n').slice(-3).join(' | ') }, `channel: ffmpeg for ${s.theme} stopped`);
      this.stop(s.theme);
    });
    proc.stdin.on('error', () => {});
    await spawned;
    this.#pump(s);
    // Wait for the first segments.
    const playlist = path.join(s.outDir, 'index.m3u8');
    const until = Date.now() + 20_000;
    while (Date.now() < until) {
      if (s.stopped) throw Object.assign(new Error('The channel stream stopped while starting.'), { statusCode: 503 });
      if (fs.existsSync(playlist)) return s;
      await new Promise((r) => setTimeout(r, 250));
    }
    throw Object.assign(new Error('The channel stream took too long to start.'), { statusCode: 503 });
  }

  // Draw frames at a steady pace and feed them to FFmpeg.
  #pump(s) {
    const { fps } = this.opts;
    const frame = new Frame(WIDTH, HEIGHT);
    const t0 = Date.now();
    const tick = () => {
      if (s.stopped) return;
      const due = t0 + (s.frame * 1000) / fps;
      if (Date.now() - due > 3000) {
        // Fell far behind (a busy machine): skip ahead rather than lag forever.
        s.frame = Math.floor(((Date.now() - t0) * fps) / 1000);
      }
      const at = t0 + (s.frame * 1000) / fps;
      if (Date.now() - this.dataAt > 5 * MIN) this.refresh();
      renderFrame({ frame, data: this.data, theme: s.theme, t: at, now: new Date(at), rocky: this.rocky, map: this.map });
      s.frame++;
      // Copy: the frame is drawn again before FFmpeg may have read this one.
      const buf = Buffer.allocUnsafe(frame.data.byteLength);
      buf.set(frame.data);
      const ok = s.proc.stdin.write(buf);
      const next = () => {
        if (s.stopped) return;
        const wait = t0 + (s.frame * 1000) / fps - Date.now();
        s.timer = setTimeout(tick, Math.max(0, wait));
      };
      if (ok) next();
      else s.proc.stdin.once('drain', next);
    };
    tick();
  }

  /** Note a viewer for a theme (each playlist or segment request). */
  touch(theme) {
    const s = this.streams.get(theme);
    if (s) s.lastHit = Date.now();
  }

  stop(theme) {
    const s = this.streams.get(theme);
    if (!s) return;
    s.stopped = true;
    clearTimeout(s.timer);
    this.streams.delete(theme);
    try {
      s.proc?.stdin?.end();
      s.proc?.kill('SIGTERM');
    } catch { /* already gone */ }
    setTimeout(() => fs.rmSync(s.outDir, { recursive: true, force: true }), 2000).unref?.();
  }

  reap() {
    const idle = this.opts.idleSeconds * 1000;
    for (const s of [...this.streams.values()]) if (Date.now() - s.lastHit > idle) this.stop(s.theme);
  }

  close() {
    clearInterval(this.reaper);
    for (const t of [...this.streams.keys()]) this.stop(t);
  }
}

// ---- routes -------------------------------------------------------------------------
/**
 * channelData(query) resolves to the show's data (channelPayload) for the home
 * location, or for query.lat/lon. checkKey(header) validates an app key.
 */
export function registerChannel(app, { cfg, channelData, checkKey, rockyFile, spawnImpl, fetchImpl = fetch }) {
  let rocky = null;
  try {
    if (rockyFile) rocky = decodePng(fs.readFileSync(rockyFile));
  } catch (err) {
    app.log.warn({ err: err.message }, 'channel: could not read Rocky');
  }
  // The street map under the radar, made once per area and kept on disk. A
  // failure is remembered for 10 minutes so a missing map doesn't retry every frame.
  const maps = new Map();
  const getMap = (box, size) => {
    const k = `${box.west},${box.south},${box.east},${box.north},${size.width}x${size.height}`;
    const hit = maps.get(k);
    if (hit && !(hit.failed && Date.now() - hit.failed > 10 * MIN)) return hit.promise;
    const entry = {};
    entry.promise = buildBasemap(box, size.width, size.height, { fetchImpl, ffmpeg: cfg.channel.ffmpeg, cacheDir: path.join(cfg.dataDir, 'channel-cache'), log: app.log })
      .catch((err) => {
        entry.failed = Date.now();
        app.log.warn({ err: err.message }, 'channel: no street map for the radar');
        throw err;
      });
    maps.set(k, entry);
    return entry.promise;
  };
  const streamer = new ChannelStreamer({ cfg, getData: () => channelData({}), log: app.log, spawnImpl, rocky, getMap });
  app.addHook('onClose', async () => streamer.close());
  app.decorate('channel', streamer);

  // Keys are checked on every few-second segment request, so remember good ones briefly.
  const goodKeys = new Map();
  const keyOk = (key) => {
    if (!key) return false;
    const hit = goodKeys.get(key);
    if (hit && hit > Date.now()) return true;
    const ok = !!checkKey(`Bearer ${key}`);
    if (ok) goodKeys.set(key, Date.now() + MIN);
    return ok;
  };
  const allowed = (req) => {
    if (!cfg.auth.required || req.user) return true;
    const bearer = /^Bearer\s+(\S+)$/.exec(String(req.headers.authorization || ''))?.[1];
    return keyOk(req.query?.key) || keyOk(bearer);
  };
  const guard = async (req, reply) => {
    if (!cfg.channel.enabled) return reply.code(404).send({ error: 'The weather channel is turned off on this server (CHANNEL=off).' });
    if (!allowed(req)) {
      return reply.code(401).header('www-authenticate', 'Bearer').send({ error: 'This server needs sign-in. Add ?key=wsk_... (an app key from Family & settings, Connected apps).' });
    }
  };
  const baseUrl = (req) => (cfg.channel.publicUrl || `${req.protocol}://${req.host}`).replace(/\/+$/, '');
  const keyOf = (req) => (typeof req.query?.key === 'string' && /^wsk_[A-Za-z0-9_-]{20,}$/.test(req.query.key) ? req.query.key : '');
  const latLon = {
    type: 'object',
    properties: {
      lat: { type: 'number', minimum: -90, maximum: 90 },
      lon: { type: 'number', minimum: -180, maximum: 180 },
      units: { type: 'string', enum: ['imperial', 'metric'] },
      key: { type: 'string', maxLength: 100 },
      theme: { type: 'string', maxLength: 20 },
      name: { type: 'string', maxLength: 80 },
    },
  };

  // The page lets the browser draw the show. It loads no app code, just the show.
  const pageHtml = fs.readFileSync(path.join(HERE, 'channel', 'page.html'), 'utf8');
  app.get('/channel', { preHandler: guard, schema: { querystring: latLon } }, async (req, reply) => reply
    .header('cache-control', 'no-cache')
    .type('text/html; charset=utf-8')
    .send(pageHtml.replace('__THEMES__', JSON.stringify(THEME_IDS.map((id) => ({ id, name: THEMES[id].name, blurb: THEMES[id].blurb }))))));

  app.get('/channel/js/:file', async (req, reply) => {
    const { file } = req.params;
    if (!SCRIPTS.has(file)) return reply.code(404).send({ error: 'Not found.' });
    return reply.header('cache-control', 'public, max-age=300').type('text/javascript; charset=utf-8').send(fs.readFileSync(path.join(SHARED, file)));
  });

  // The radar's street map as raw RGBA pixels (gzip), for the browser page.
  app.get('/channel/radar-map.bin', { preHandler: guard, schema: { querystring: latLon } }, async (req, reply) => {
    const data = await channelData(req.query);
    if (!data.radar) return reply.code(404).send({ error: 'No radar for this place.' });
    try {
      const m = await getMap(data.radar.box, data.radar.map);
      return reply
        .header('cache-control', 'private, max-age=3600')
        .header('content-encoding', 'gzip')
        .header('x-map-size', `${m.width}x${m.height}`)
        .type('application/octet-stream')
        .send(zlib.gzipSync(Buffer.from(m.data.buffer, m.data.byteOffset, m.data.byteLength), { level: 6 }));
    } catch {
      return reply.code(503).send({ error: 'The street map could not be loaded.' });
    }
  });

  app.get('/channel/data.json', { preHandler: guard, schema: { querystring: latLon } }, async (req) => channelData(req.query));

  app.get('/channel/playlist.m3u', { preHandler: guard, schema: { querystring: latLon } }, async (req, reply) => reply
    .header('cache-control', 'no-cache')
    .type('audio/x-mpegurl; charset=utf-8')
    .header('content-disposition', 'inline; filename="weather-scout.m3u"')
    .send(m3uPlaylist({ base: baseUrl(req), key: keyOf(req) })));

  app.get('/channel/guide.xml', { preHandler: guard, schema: { querystring: latLon } }, async (req, reply) => {
    const data = await streamer.refresh();
    return reply.header('cache-control', 'no-cache').type('application/xml; charset=utf-8').send(xmltvGuide({ base: baseUrl(req), data }));
  });

  app.get('/channel/status.json', { preHandler: guard }, async () => ({
    themes: THEME_IDS.map((id) => ({ id, name: THEMES[id].name, blurb: THEMES[id].blurb })),
    streams: streamer.status(),
    ffmpegMissing: streamer.ffmpegMissing,
    music: streamer.musicFiles().length,
  }));

  app.get('/channel/live/:theme/:file', { preHandler: guard }, async (req, reply) => {
    const { theme, file } = req.params;
    if (!THEMES[theme]) return reply.code(404).send({ error: `No channel called ${theme}. Try ${THEME_IDS.join(', ')}.` });
    if (file === 'index.m3u8') {
      try {
        await streamer.ensure(theme);
      } catch (err) {
        return reply.code(err.statusCode || 500).send({ error: err.message });
      }
      const s = streamer.streams.get(theme);
      if (!s) return reply.code(503).send({ error: 'The channel stream stopped. Try again.' });
      let text;
      try {
        text = fs.readFileSync(path.join(s.outDir, 'index.m3u8'), 'utf8');
      } catch {
        return reply.code(503).send({ error: 'The channel stream is restarting. Try again.' });
      }
      // Segment links are relative, and players drop the query, so carry the key on.
      const key = keyOf(req);
      if (key) text = text.replace(/^(seg_\d+\.ts)$/gm, (m) => withKey(m, key));
      return reply.header('cache-control', 'no-cache').type('application/vnd.apple.mpegurl').send(text);
    }
    if (!/^seg_\d{6}\.ts$/.test(file)) return reply.code(404).send({ error: 'Not found.' });
    const s = streamer.streams.get(theme);
    if (!s) return reply.code(404).send({ error: 'This stream is not running. Open index.m3u8 first.' });
    streamer.touch(theme);
    const f = path.join(s.outDir, file);
    if (!fs.existsSync(f)) return reply.code(404).send({ error: 'That part of the stream has gone. Reload the playlist.' });
    return reply.header('cache-control', 'public, max-age=60').type('video/mp2t').send(fs.createReadStream(f));
  });

  return streamer;
}
