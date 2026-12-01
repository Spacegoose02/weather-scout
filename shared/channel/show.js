// The Weather Scout Channel: a looping, TV-style local forecast. This file
// decides what is on screen at any moment and draws it. The browser page
// (server/src/channel/page.html) and the server's live stream
// (server/src/channel.js) both call renderFrame() with the same data, so they
// show the same show.
import { Frame, withAlpha } from './raster.js';
import { drawIcon, drawMoonPhase } from './icons.js';
import { themeFor } from './themes.js';
import { radarLayer, frameAt, strikeColor, stormsNearby, lightningNear, CELL_COLORS, CELL_WORDS, RADAR_LEGEND, CLASSIC_LEGEND } from './radar.js';
import { mapView, projector, placesIn, MAP_AREA } from './maps.js';

export const WIDTH = 1280;
export const HEIGHT = 720;
const TOP = 112;
const BOTTOM = 638;
const CRAWL_Y = 652;
const CRAWL_H = 68;
const WIPE_MS = 450;
const CRAWL_SPEED = 110; // pixels a second

// ---- small helpers --------------------------------------------------------------
const round = (v) => (v == null || Number.isNaN(v) ? null : Math.round(v));
const deg = (v) => (v == null ? '--' : `${round(v)}°`);
const COMPASS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
const compass = (d) => (d == null ? '' : COMPASS[Math.round(d / 22.5) % 16]);
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const LONG_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
// Open-Meteo times are local wall-clock strings ("2026-11-29T17:30").
const wallDay = (s) => new Date(`${String(s).slice(0, 10)}T12:00:00Z`).getUTCDay();
const wallTime = (s) => {
  const m = /T(\d{2}):(\d{2})/.exec(String(s || ''));
  if (!m) return '--';
  const h = Number(m[1]);
  return `${h % 12 || 12}:${m[2]} ${h < 12 ? 'AM' : 'PM'}`;
};
const wallHour = (s) => {
  const m = /T(\d{2})/.exec(String(s || ''));
  if (!m) return '';
  const h = Number(m[1]);
  return `${h % 12 || 12}${h < 12 ? 'a' : 'p'}`;
};
const minutesBetween = (a, b) => {
  const p = (s) => { const m = /T(\d{2}):(\d{2})/.exec(String(s || '')); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
  const x = p(a);
  const y = p(b);
  return x == null || y == null ? null : y - x;
};
// Smart quotes and dashes to what the fonts have; drop anything else (emoji).
export function plain(s) {
  return String(s ?? '')
    .replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-')
    .replace(/…/g, '...')
    .replace(/[^\x20-\x7e°•]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const clocks = new Map();
function clockParts(now, tz) {
  const key = tz || 'UTC';
  let fmt = clocks.get(key);
  if (!fmt) {
    try {
      fmt = {
        time: new Intl.DateTimeFormat('en-US', { timeZone: key, hour: 'numeric', minute: '2-digit', second: '2-digit' }),
        date: new Intl.DateTimeFormat('en-US', { timeZone: key, weekday: 'short', month: 'short', day: 'numeric' }),
      };
    } catch {
      fmt = { time: new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', second: '2-digit' }), date: new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) };
    }
    clocks.set(key, fmt);
  }
  return { time: fmt.time.format(now), date: fmt.date.format(now) };
}

// ---- the running order ------------------------------------------------------------
/** The segments, in the order they play. Each can be switched off. */
export const SEGMENTS = [
  { id: 'now', name: 'Current Conditions' },
  { id: 'alerts', name: 'Weather Alerts' },
  { id: 'radar', name: 'Local Radar' },
  { id: 'future', name: 'Future Radar' },
  { id: 'obs', name: 'Latest Observations' },
  { id: 'hourly', name: 'Hourly Forecast' },
  { id: 'local', name: 'Local Forecast' },
  { id: 'regional', name: 'Regional Maps' },
  { id: 'extended', name: 'Extended Forecast' },
  { id: 'travel', name: 'Travel Forecast' },
  { id: 'almanac', name: 'Almanac' },
  { id: 'climate', name: 'Climate' },
  { id: 'spc', name: 'Severe Storm Outlook' },
  { id: 'rocky', name: "Rocky's Corner" },
];
const TRAVEL_ROWS = 8;

/** Every page each segment would show with this data. */
function allPages(data) {
  const periods = data?.periods || [];
  const travel = data?.travel || [];
  return {
    now: [{ id: 'now', title: 'Current Conditions', ms: 11000 }],
    alerts: data?.alerts?.length ? [{ id: 'alerts', title: 'Weather Alerts', ms: 13000 }] : [],
    radar: data?.radar?.frames?.length ? [{ id: 'radar', title: 'Local Radar', ms: 15000 }] : [],
    future: data?.radar?.frames?.length ? [{ id: 'future', title: 'Future Radar', ms: 12000 }] : [],
    obs: data?.observations?.length ? [{ id: 'obs', title: 'Latest Observations', ms: 11000 }] : [],
    hourly: data?.hourly?.length > 1 ? [{ id: 'hourly', title: 'The Next 12 Hours', ms: 11000 }] : [],
    local: Array.from({ length: Math.ceil(Math.min(periods.length, 6) / 2) }, (_, i) => ({ id: 'local', title: 'Local Forecast', ms: 12000, start: i * 2 })),
    regional: data?.regional?.length ? [{ id: 'regionNow', title: 'Regional Observations', ms: 10000 }, { id: 'regionNext', title: 'Regional Forecast', ms: 10000 }] : [],
    extended: data?.daily?.length > 1 ? [{ id: 'extended', title: 'Extended Forecast', ms: 11000 }] : [],
    travel: Array.from({ length: Math.ceil(travel.length / TRAVEL_ROWS) }, (_, i) => ({ id: 'travel', title: 'Travel Forecast', ms: 11000, start: i * TRAVEL_ROWS })),
    almanac: [{ id: 'sky', title: 'Almanac', ms: 11000 }],
    climate: data?.climate?.normal ? [{ id: 'climate', title: 'Climate', ms: 10000 }] : [],
    spc: data?.outlook ? [{ id: 'spc', title: 'Severe Storm Outlook', ms: 11000 }] : [],
    rocky: [{ id: 'rocky', title: "Rocky's Corner", ms: 11000 }],
  };
}

/** The pages for this data, in order, each with how long it stays on screen. `segments`: the ids to play (default all). */
export function runningOrder(data, segments = null) {
  const all = allPages(data);
  const on = segments?.length ? new Set(segments) : null;
  const pages = SEGMENTS.filter((s) => !on || on.has(s.id)).flatMap((s) => all[s.id]);
  // Never an empty show: current conditions at least.
  return pages.length ? pages : all.now;
}

/** Each segment's state for the controls: ready, none (nothing to show here), failed or loading. */
export function segmentStatus(data) {
  const all = allPages(data);
  const out = {};
  for (const s of SEGMENTS) {
    if (!data?.current) out[s.id] = 'loading';
    else if (all[s.id].length) out[s.id] = 'ready';
    else if (s.id === 'alerts') out[s.id] = 'none';
    else if (['radar', 'future', 'obs', 'regional', 'travel', 'spc'].includes(s.id) && data.lower48 === false) out[s.id] = 'none';
    else out[s.id] = 'failed';
  }
  return out;
}

export const loopLength = (data, segments) => runningOrder(data, segments).reduce((s, p) => s + p.ms, 0);

/** Which page is on at time t (ms since the show started), and how far into it. */
export function pageAt(data, t, segments = null) {
  const pages = runningOrder(data, segments);
  const total = pages.reduce((s, p) => s + p.ms, 0);
  let at = ((t % total) + total) % total;
  for (const p of pages) {
    if (at < p.ms) return { page: p, elapsed: at, index: pages.indexOf(p), count: pages.length };
    at -= p.ms;
  }
  return { page: pages[0], elapsed: 0, index: 0, count: pages.length };
}

/** The words that scroll along the bottom. */
export function crawlText(data) {
  if (!data?.current) return 'Weather Scout Channel. Waiting for the latest weather...';
  const u = data.units || {};
  const c = data.current;
  const today = data.daily?.[0] || {};
  const parts = [];
  for (const a of data.alerts || []) parts.push(`${a.event}: ${a.headline || ''}`);
  parts.push(`Now in ${data.location?.name || 'town'}: ${deg(c.temp)} and ${c.label?.toLowerCase() || 'calm'}`);
  if (today.high != null) parts.push(`Today's high ${deg(today.high)}, low ${deg(today.low)}`);
  if (today.precipChance != null) parts.push(`Chance of rain ${today.precipChance}%`);
  if (c.windSpeed != null) parts.push(`Wind ${compass(c.windDir)} ${round(c.windSpeed)} ${u.wind || ''}`.trim());
  if (data.air?.aqi != null) parts.push(`Air quality ${data.air.aqi}, ${data.air.label || ''}`);
  if (today.sunset) parts.push(`Sunset at ${wallTime(today.sunset)}`);
  if (data.kid?.fact) parts.push(`Rocky's fun fact: ${data.kid.fact}`);
  parts.push('You are watching the Weather Scout Channel');
  return plain(parts.join('   •   '));
}

// ---- drawing ----------------------------------------------------------------------
/**
 * Draw the show at time `t` (ms since it started) into `frame` (a Frame of
 * WIDTH x HEIGHT; one is made when left out). `now` is the wall clock for the
 * on-screen time. Returns the frame.
 */
export function renderFrame({ frame, data, theme: themeId = 'retro', t = 0, now = new Date(), rocky = null, mapFor = () => null, segments = null } = {}) {
  const f = frame || new Frame(WIDTH, HEIGHT);
  const th = themeFor(themeId);
  // rocky is one picture, or a set of them by outfit ({ default, christmas }); a theme can ask for its own.
  if (rocky && !rocky.data) rocky = rocky[th.rocky] || rocky.default || null;
  const font = th.font;
  const T = (text, x, y, o = {}) => f.text(plain(text), x, y, { font, color: th.text, shadow: th.shadow, ...o });
  // Labels in capitals for the themes that use them.
  const L = (text) => (th.caps ? String(text).toUpperCase() : text);
  const ctx = { f, th, font, T, L, data, t, rocky, mapFor, now, units: data?.units || {} };

  paintBackground(f, th, t);

  const { page, elapsed } = pageAt(data, t, segments);
  // Header: the channel name, the page title and the clock.
  const clock = clockParts(now, data?.timezone);
  if (th.drawHeader) th.drawHeader(f, { title: page.title, clock, T, t });
  else {
    T('WEATHER SCOUT', 40, 36, { size: 18, color: th.headerDim || th.dim, spacing: 2 });
    T(L(page.title), 40, 78, { size: 40, color: th.title, maxWidth: 820 });
    T(clock.time, WIDTH - 40, 48, { size: 30, align: 'right', color: th.headerText || th.text });
    T(clock.date, WIDTH - 40, 80, { size: 22, align: 'right', color: th.headerDim || th.dim });
  }

  // The page itself, revealed with a quick wipe.
  if (!data?.current) {
    th.panel(f, 140, 220, 1000, 260);
    T('Getting the latest weather...', WIDTH / 2, 340, { size: 40, align: 'center' });
    T('The forecast will be on in a moment.', WIDTH / 2, 400, { size: 26, align: 'center', color: th.dim });
  } else {
    const k = Math.min(1, elapsed / WIPE_MS);
    const reveal = 1 - (1 - k) ** 3;
    f.clip(0, TOP - 6, WIDTH * reveal, BOTTOM - TOP + 12);
    const draw = PAGES[page.id];
    if (draw) draw(ctx, page, elapsed);
    f.unclip();
    HEADER_EXTRAS[page.id]?.(ctx, page, elapsed);
  }

  drawCrawl(ctx);
  th.after?.(f, t, ctx);
  return f;
}

// The still part of each theme's background is painted once and copied in.
const bases = new Map();
function paintBackground(f, th, t) {
  const key = `${th.id}:${f.width}x${f.height}`;
  let base = bases.get(key);
  if (!base) {
    const b = new Frame(f.width, f.height);
    th.base(b);
    base = b.data;
    bases.set(key, base);
  }
  f.data.set(base);
  th.animate?.(f, t);
  th.header(f, t);
}

function drawCrawl({ f, th, font, data, t, now }) {
  th.crawl(f, CRAWL_Y, CRAWL_H);
  const alert = !!data?.alerts?.length;
  const labelW = 250;
  th.label(f, 0, CRAWL_Y, labelW, CRAWL_H, alert);
  const label = plain(alert ? 'WEATHER ALERT' : (data?.location?.name || 'LOCAL WEATHER')).toUpperCase();
  f.text(label, labelW / 2, CRAWL_Y + CRAWL_H / 2 + 9, { font, size: 24, align: 'center', color: th.labelText, maxWidth: labelW - 24 });
  // Some themes keep the time and temperature at the right end of the ticker.
  let right = WIDTH;
  if (th.crawlClock) {
    const cw = 230;
    right = WIDTH - cw;
    th.crawlClock(f, right, CRAWL_Y, cw, CRAWL_H);
    const time = clockParts(now, data?.timezone).time.replace(/:\d\d (AM|PM)$/, '');
    f.text(time, right + 76, CRAWL_Y + CRAWL_H / 2 + 11, { font, size: 30, align: 'center', color: th.crawlText });
    f.text(deg(data?.current?.temp), right + 176, CRAWL_Y + CRAWL_H / 2 + 11, { font, size: 30, align: 'center', color: th.crawlClockTemp || th.crawlText });
  }
  const text = crawlText(data);
  const opts = { font, size: 28, color: th.crawlText, shadow: th.shadow };
  const width = f.measure(text, opts) + 160;
  const span = right - labelW;
  const x0 = labelW + 30 + span - ((t / 1000) * CRAWL_SPEED) % (width + span);
  f.clip(labelW + 6, CRAWL_Y, span - 12, CRAWL_H);
  const y = CRAWL_Y + CRAWL_H / 2 + 11;
  f.text(text, x0 - 30, y, opts);
  f.unclip();
}

// ---- the pages ----------------------------------------------------------------------
const PAGES = {
  now({ f, th, T, L, data, units }) {
    const c = data.current;
    th.panel(f, 40, TOP + 10, 560, BOTTOM - TOP - 20);
    T(L(data.location?.name || ''), 320, TOP + 58, { size: 30, align: 'center', color: th.heading, maxWidth: 520 });
    drawIcon(f, c.icon, 320, TOP + 200, 230, { isDay: c.isDay });
    T(deg(c.temp), 320, TOP + 420, { size: 132, align: 'center' });
    T(c.label, 320, TOP + 478, { size: 34, align: 'center', color: th.dim, maxWidth: 520 });

    th.panel(f, 630, TOP + 10, 610, BOTTOM - TOP - 20);
    const trend = c.pressureTrend3h == null ? '' : c.pressureTrend3h > 0.6 ? ' rising' : c.pressureTrend3h < -0.6 ? ' falling' : ' steady';
    const vis = c.visibility == null ? '--' : units.temp === '°C' ? `${round(c.visibility / 1000)} km` : `${round(c.visibility / 1609)} mi`;
    const rows = [
      ['Feels like', deg(c.feelsLike)],
      ['Humidity', c.humidity == null ? '--' : `${round(c.humidity)}%`],
      ['Dew point', deg(c.dewPoint)],
      ['Wind', c.windSpeed == null ? '--' : `${compass(c.windDir)} ${round(c.windSpeed)} ${units.wind || ''}`],
      ['Gusts', c.windGust == null ? '--' : `${round(c.windGust)} ${units.wind || ''}`],
      ['Pressure', c.pressure == null ? '--' : `${round(c.pressure)} hPa${trend}`],
      ['Visibility', vis],
      ['UV index', c.uv == null ? '--' : `${round(c.uv)}`],
      ['Clouds', c.cloudCover == null ? '--' : `${round(c.cloudCover)}%`],
    ];
    const rowH = (BOTTOM - TOP - 80) / rows.length;
    rows.forEach(([k, v], i) => {
      const y = TOP + 64 + i * rowH;
      T(L(k), 670, y + 10, { size: 30, color: th.dim });
      T(v, 1200, y + 10, { size: 30, align: 'right' });
    });
  },

  radar(ctx, page, elapsed) {
    if (ctx.th.mapStyle === 'classic') return wideRadar(ctx, elapsed, false);
    const { f, th, T, data, mapFor } = ctx;
    const r = data.radar;
    const view = mapView(data, 'radar', 'street');
    const mw = view.width;
    const mh = view.height;
    const mx = 48;
    const my = TOP + 10 + Math.max(0, (BOTTOM - TOP - 20 - mh) / 2);
    const p = projector(view, mx, my);
    th.panel(f, mx - 8, my - 8, mw + 16, mh + 16);
    f.clip(mx, my, mw, mh);
    // The map, the radar loop and the range rings (25, 50 and 75 miles).
    const i = frameAt(r.frames.length, elapsed);
    const fr = r.frames[i];
    const home = data.location;
    f.image(radarLayer(r, fr, mapFor(view), view, home), mx, my, mw, mh);
    const hx = p.x(home.lon);
    const hy = p.y(home.lat);
    const perMile = mh / ((view.box.north - view.box.south) * 69.05);
    for (const m of [25, 50, 75]) f.text(`${m} mi`, hx + 4, hy - m * perMile - 4, { font: 'sans', size: 16, color: '#ffffffaa', shadow: '#000000' });
    drawStorms(f, data, p);
    drawHome(f, home, p, 'sans');
    // The frame's time and the colour key.
    const clock = frameClock(fr, data);
    f.roundRect(mx + 10, my + 10, 150, 34, 8, '#000000aa');
    f.text(clock, mx + 85, my + 34, { font: 'sans', size: 20, color: i === r.frames.length - 1 ? '#ffffff' : '#c9d1dc', align: 'center' });
    const lx = mx + mw - 190;
    const ly = my + mh - 34;
    f.roundRect(lx - 10, ly - 22, 190, 46, 8, '#000000aa');
    f.text('Light', lx, ly - 6, { font: 'sans', size: 14, color: '#ffffffcc' });
    f.text('Heavy', lx + 170, ly - 6, { font: 'sans', size: 14, color: '#ffffffcc', align: 'right' });
    const seg = 170 / RADAR_LEGEND.length;
    RADAR_LEGEND.forEach((c, k) => f.rect(lx + k * seg, ly + 2, seg + 0.5, 10, [c[0], c[1], c[2], 1]));
    if (r.credit) f.text(r.credit, mx + 8, my + mh - 8, { font: 'sans', size: 12, color: '#ffffff99' });
    f.unclip();
    // The side panel: storms heading this way, lightning, the severe risk.
    const sx = mx + mw + 24;
    const sw = 1240 - sx;
    th.panel(f, sx, TOP + 10, sw, BOTTOM - TOP - 20);
    let y = TOP + 52;
    T(ctx.L('Storms nearby'), sx + 22, y, { size: 28, color: th.heading });
    y += 16;
    const storms = stormsNearby(data.cells || []).filter((c) => c.miles == null || c.miles <= 120);
    const listEnd = BOTTOM - 190;
    if (!storms.length) {
      T('None within 100 miles.', sx + 22, y + 32, { size: 22, color: th.dim });
    }
    for (const c of storms) {
      const rowH = c.eta != null ? 98 : 74;
      if (y + rowH > listEnd) break;
      const color = CELL_COLORS[c.level] || CELL_COLORS.storm;
      f.circle(sx + 32, y + 26, 9, color);
      T(CELL_WORDS[c.level] || 'Storm', sx + 50, y + 34, { size: 22, maxWidth: sw - 70 });
      const where = [c.miles != null ? `${c.miles} mi ${c.dir ? c.dir.toLowerCase() : ''}`.trim() : null, c.moving && c.mph ? `moving ${c.moving.toLowerCase()} ${c.mph} mph` : null].filter(Boolean).join(', ');
      T(where, sx + 50, y + 60, { size: 18, color: th.dim, maxWidth: sw - 70 });
      if (c.eta != null) T(c.eta <= 0 ? 'Over us now' : `Here in about ${Math.max(5, Math.round(c.eta / 5) * 5)} min`, sx + 50, y + 86, { size: 20, color: th.bad, maxWidth: sw - 70 });
      y += rowH;
    }
    f.rect(sx + 22, listEnd + 6, sw - 44, 2, withAlpha(th.dim, 0.35));
    y = listEnd + 46;
    T(ctx.L('Lightning, last 30 min'), sx + 22, y, { size: 22, color: th.heading });
    T(lightningText(data), sx + 22, y + 32, { size: 20, color: lightningNear(data.lightning || [], data.location).within10 ? th.bad : th.text, maxWidth: sw - 44 });
    y += 84;
    T(ctx.L('Severe storm risk today'), sx + 22, y, { size: 22, color: th.heading });
    const risk = data.outlook;
    T(risk ? risk.name : 'None', sx + 22, y + 32, { size: 22, color: riskColor(th, risk?.level) });
  },

  future(ctx, page, elapsed) {
    return wideRadar(ctx, elapsed, true);
  },

  alerts({ f, th, T, data }) {
    const list = data.alerts.slice(0, 3);
    const h = (BOTTOM - TOP - 20 - (list.length - 1) * 14) / list.length;
    list.forEach((a, i) => {
      const y = TOP + 10 + i * (h + 14);
      th.panel(f, 40, y, 1200, h);
      const sev = a.severity === 'Extreme' || a.severity === 'Severe' ? th.bad : th.warn;
      f.rect(40, y, 12, h, sev);
      const room = Math.max(1, Math.floor((h - 70) / 38));
      const headline = a.headline && a.headline !== a.event ? f.wrap(plain(a.headline), 1120, { size: 26, font: th.font }).slice(0, 1) : [];
      const words = a.kid ? f.wrap(plain(a.kid), 1120, { size: 28, font: th.font }).slice(0, Math.max(1, room - headline.length)) : [];
      // Centre the block in the panel.
      const blockH = 56 + headline.length * 36 + words.length * 38;
      const top = y + Math.max(8, (h - blockH) / 2);
      T(a.event, 76, top + 36, { size: 40, color: sev, maxWidth: 1130 });
      headline.forEach((l) => T(l, 76, top + 80, { size: 26, color: th.dim }));
      words.forEach((l, j) => T(l, 76, top + 92 + headline.length * 38 + j * 38, { size: 28 }));
    });
  },

  local({ f, th, T, L, data }, page) {
    const periods = data.periods.slice(page.start, page.start + 2);
    const h = (BOTTOM - TOP - 34) / 2;
    periods.forEach((p, i) => {
      const y = TOP + 10 + i * (h + 14);
      th.panel(f, 40, y, 1200, h);
      if (p.icon) drawIcon(f, p.icon, 140, y + h / 2, 150, { isDay: p.isDay !== false });
      const x = p.icon ? 250 : 76;
      const lines = f.wrap(plain(p.text), 1220 - x - 20, { size: 30, font: th.font }).slice(0, 4);
      // Centre the name and the words in the panel.
      const top = y + (h - (46 + lines.length * 40)) / 2;
      T(L(p.name), x, top + 34, { size: 36, color: th.heading });
      lines.forEach((l, j) => T(l, x, top + 84 + j * 40, { size: 30 }));
    });
  },

  hourly({ f, th, T, data, units }, page, elapsed) {
    const hours = (data.hourly || []).slice(0, 12);
    th.panel(f, 40, TOP + 10, 1200, BOTTOM - TOP - 20);
    if (hours.length < 2) return;
    const x0 = 100;
    const x1 = 1180;
    const step = (x1 - x0) / (hours.length - 1);
    const xs = hours.map((_, i) => x0 + i * step);
    hours.forEach((h, i) => {
      T(wallHour(h.time), xs[i], TOP + 52, { size: 24, align: 'center', color: th.dim });
      drawIcon(f, h.icon, xs[i], TOP + 102, 62, { isDay: h.isDay });
    });
    // Temperature line.
    const temps = hours.map((h) => h.temp ?? 0);
    const lo = Math.min(...temps);
    const hi = Math.max(...temps);
    const span = Math.max(6, hi - lo);
    const gTop = TOP + 190;
    const gBot = TOP + 330;
    const ys = temps.map((v) => gBot - ((v - (lo + hi) / 2 + span / 2) / span) * (gBot - gTop));
    const drawn = Math.min(1, elapsed / 1600) * (x1 - x0) + x0;
    f.clip(0, 0, drawn + 20, 720);
    for (let i = 1; i < hours.length; i++) f.line(xs[i - 1], ys[i - 1], xs[i], ys[i], 5, th.chart);
    hours.forEach((h, i) => {
      f.circle(xs[i], ys[i], 8, th.chart);
      T(deg(h.temp), xs[i], ys[i] - 18, { size: 26, align: 'center' });
    });
    f.unclip();
    // Rain chances as bars.
    const bTop = TOP + 370;
    const bBot = BOTTOM - 54;
    T('Chance of rain', 70, bTop - 6, { size: 22, color: th.dim });
    hours.forEach((h, i) => {
      const p = Math.max(0, Math.min(100, h.precipChance ?? 0));
      const bh = (bBot - bTop - 10) * (p / 100);
      f.rect(xs[i] - 22, bBot - bh, 44, Math.max(2, bh), th.bars);
      T(`${p}%`, xs[i], bBot + 34, { size: 22, align: 'center', color: th.dim });
    });
  },

  extended({ f, th, T, L, data }) {
    const days = (data.daily || []).slice(1, 6);
    const gap = 16;
    const w = (1200 - gap * (days.length - 1)) / Math.max(1, days.length);
    days.forEach((d, i) => {
      const x = 40 + i * (w + gap);
      th.panel(f, x, TOP + 10, w, BOTTOM - TOP - 20);
      const cx = x + w / 2;
      T(L(DAYS[wallDay(d.time)]), cx, TOP + 64, { size: 38, align: 'center', color: th.heading });
      drawIcon(f, d.icon, cx, TOP + 168, 150, { isDay: true });
      const lines = f.wrap(plain(d.label), w - 24, { size: 24, font: th.font }).slice(0, 2);
      lines.forEach((l, j) => T(l, cx, TOP + 280 + j * 32, { size: 24, align: 'center', color: th.dim }));
      T(L('High'), cx - w * 0.22, TOP + 380, { size: 22, align: 'center', color: th.dim });
      T(L('Low'), cx + w * 0.22, TOP + 380, { size: 22, align: 'center', color: th.dim });
      T(deg(d.high), cx - w * 0.22, TOP + 436, { size: 44, align: 'center', color: th.hi });
      T(deg(d.low), cx + w * 0.22, TOP + 436, { size: 44, align: 'center', color: th.lo });
      if (d.precipChance != null) T(`Rain ${d.precipChance}%`, cx, TOP + 490, { size: 22, align: 'center', color: th.dim });
    });
  },

  sky({ f, th, T, L, data }) {
    const today = data.daily?.[0] || {};
    const air = data.air || {};
    const gap = 16;
    const w = (1200 - gap * 2) / 3;
    const h = 300;
    const cards = [40, 40 + w + gap, 40 + (w + gap) * 2];
    cards.forEach((x) => th.panel(f, x, TOP + 10, w, h));

    // The sun.
    let cx = cards[0] + w / 2;
    T(L('Sun'), cx, TOP + 54, { size: 30, align: 'center', color: th.heading });
    drawIcon(f, 'clear', cx, TOP + 124, 90, { isDay: true });
    T(L('Sunrise'), cx - w * 0.24, TOP + 210, { size: 22, align: 'center', color: th.dim });
    T(L('Sunset'), cx + w * 0.24, TOP + 210, { size: 22, align: 'center', color: th.dim });
    T(wallTime(today.sunrise), cx - w * 0.24, TOP + 246, { size: 26, align: 'center' });
    T(wallTime(today.sunset), cx + w * 0.24, TOP + 246, { size: 26, align: 'center' });
    const len = minutesBetween(today.sunrise, today.sunset);
    if (len != null) T(`${Math.floor(len / 60)} hr ${len % 60} min of daylight`, cx, TOP + 290, { size: 20, align: 'center', color: th.dim, maxWidth: w - 20 });

    // Tonight's moon.
    cx = cards[1] + w / 2;
    const m = data.moon || {};
    T(L('Moon'), cx, TOP + 54, { size: 30, align: 'center', color: th.heading });
    drawMoonPhase(f, cx, TOP + 130, 48, m.illumination ?? 50, m.waxing !== false);
    T(m.name || '', cx, TOP + 230, { size: 26, align: 'center', maxWidth: w - 30 });
    if (m.illumination != null) T(`${m.illumination}% lit`, cx, TOP + 268, { size: 22, align: 'center', color: th.dim });

    // Air quality and UV.
    cx = cards[2] + w / 2;
    T(L('Air & UV'), cx, TOP + 54, { size: 30, align: 'center', color: th.heading });
    const aqiColor = { green: th.good, yellow: th.warn, orange: '#ff922b', red: th.bad, purple: '#b56cff', maroon: '#a61e4d' }[air.color] || th.dim;
    f.ring(cx - w * 0.22, TOP + 140, 46, 10, aqiColor);
    T(air.aqi == null ? '--' : String(air.aqi), cx - w * 0.22, TOP + 156, { size: 40, align: 'center' });
    T(air.label || 'No reading', cx - w * 0.22, TOP + 230, { size: 22, align: 'center', color: aqiColor, maxWidth: w * 0.46 });
    const uv = today.uvMax ?? data.current?.uv;
    const uvWord = uv == null ? '' : uv < 3 ? 'Low' : uv < 6 ? 'Moderate' : uv < 8 ? 'High' : uv < 11 ? 'Very high' : 'Extreme';
    T(uv == null ? '--' : `${round(uv)}`, cx + w * 0.22, TOP + 156, { size: 54, align: 'center' });
    T(`UV ${uvWord}`.trim(), cx + w * 0.22, TOP + 230, { size: 22, align: 'center', color: th.dim, maxWidth: w * 0.46 });
    T(L('Air quality'), cx - w * 0.22, TOP + 268, { size: 18, align: 'center', color: th.dim });

    // The next four moon phases.
    const y = TOP + 10 + h + 16;
    const ph = BOTTOM - 10 - y;
    th.panel(f, 40, y, 1200, ph);
    const phases = (m.phases || []).slice(0, 4);
    const pw = 1200 / Math.max(1, phases.length);
    const tz = data.timezone;
    phases.forEach((p, k) => {
      const px = 40 + pw * k + pw / 2;
      const ill = { New: 0, First: 50, Full: 100, Last: 50 }[p.name];
      T(L(p.name), px - 40, y + ph / 2 - 8, { size: 28, align: 'center', color: th.heading });
      T(shortDate(p.time, tz), px - 40, y + ph / 2 + 28, { size: 24, align: 'center' });
      drawMoonPhase(f, px + 70, y + ph / 2, 34, ill, p.name !== 'Last');
    });
  },

  obs({ f, th, T, L, data, units }) {
    const list = data.observations.slice(0, 8);
    th.panel(f, 40, TOP + 10, 1200, BOTTOM - TOP - 20);
    const cols = { city: 80, temp: 560, sky: 640, wind: 1200 };
    const head = TOP + 54;
    T(L('Location'), cols.city, head, { size: 24, color: th.heading });
    T(units.temp || '°F', cols.temp, head, { size: 24, color: th.heading, align: 'right' });
    T(L('Weather'), cols.sky, head, { size: 24, color: th.heading });
    T(L('Wind'), cols.wind, head, { size: 24, color: th.heading, align: 'right' });
    f.rect(70, head + 14, 1140, 2, withAlpha(th.dim, 0.4));
    const rowH = (BOTTOM - 30 - (head + 24)) / 8;
    list.forEach((o, i) => {
      const y = head + 24 + i * rowH + rowH / 2 + 11;
      T(o.city, cols.city, y, { size: 30, maxWidth: 440 });
      T(o.temp == null ? '--' : String(o.temp), cols.temp, y, { size: 32, align: 'right', color: th.hi });
      T(o.label || '', cols.sky, y, { size: 26, color: th.dim, maxWidth: 360 });
      const wind = o.windSpeed == null ? '' : o.windSpeed < 1 ? 'Calm' : `${compass(o.windDir)} ${o.windSpeed}`;
      T(wind, cols.wind, y, { size: 28, align: 'right' });
    });
  },

  regionNow(ctx) {
    regionalMap(ctx, (r) => (r.now ? { icon: r.now.icon, isDay: r.now.isDay, text: deg(r.now.temp) } : null), () => ({ icon: ctx.data.current.icon, isDay: ctx.data.current.isDay, text: deg(ctx.data.current.temp) }));
  },

  regionNext(ctx) {
    const day = ctx.data.daily?.[1];
    regionalMap(ctx, (r) => (r.tomorrow ? { icon: r.tomorrow.icon, isDay: true, text: `${deg(r.tomorrow.high)}/${deg(r.tomorrow.low)}` } : null), () => (day ? { icon: day.icon, isDay: true, text: `${deg(day.high)}/${deg(day.low)}` } : null), day ? `${LONG_DAYS[wallDay(day.time)]}'s forecast` : 'Tomorrow');
  },

  travel({ f, th, T, L, data }, page) {
    const list = data.travel.slice(page.start, page.start + TRAVEL_ROWS);
    th.panel(f, 40, TOP + 10, 1200, BOTTOM - TOP - 20);
    const days = data.travel[0]?.days || [];
    const colX = [600, 820, 1040];
    const head = TOP + 54;
    T(L('City'), 80, head, { size: 24, color: th.heading });
    days.forEach((d, k) => T(L(k === 0 ? 'Today' : LONG_DAYS[wallDay(d.time)]), colX[k] + 40, head, { size: 24, color: th.heading, align: 'center' }));
    f.rect(70, head + 14, 1140, 2, withAlpha(th.dim, 0.4));
    const rowH = (BOTTOM - 30 - (head + 24)) / TRAVEL_ROWS;
    list.forEach((c, i) => {
      const cy = head + 24 + i * rowH + rowH / 2;
      T(c.city, 80, cy + 11, { size: 30, maxWidth: 440 });
      c.days.forEach((d, k) => {
        if (d.icon) drawIcon(f, d.icon, colX[k] - 14, cy, Math.min(46, rowH - 6), { isDay: true });
        T(deg(d.high), colX[k] + 64, cy + 11, { size: 28, align: 'right', color: th.hi });
        T(deg(d.low), colX[k] + 130, cy + 11, { size: 28, align: 'right', color: th.lo });
      });
    });
  },

  climate({ f, th, T, L, data }) {
    const c = data.climate;
    const gap = 16;
    const w = (1200 - gap) / 2;
    const h = BOTTOM - TOP - 20;
    th.panel(f, 40, TOP + 10, w, h);
    th.panel(f, 40 + w + gap, TOP + 10, w, h);
    const row = (x, y, k, v, color = th.text) => {
      T(L(k), x + 36, y, { size: 26, color: th.dim });
      T(v, x + w - 36, y, { size: 30, align: 'right', color });
    };
    const val = (r) => (r ? `${deg(r.value)} in ${r.year}` : '--');
    let x = 40;
    T(L(`Normal for ${c.label || 'today'}`), x + 36, TOP + 62, { size: 30, color: th.heading, maxWidth: w - 60 });
    row(x, TOP + 120, 'Normal high', deg(c.normal?.high), th.hi);
    row(x, TOP + 166, 'Normal low', deg(c.normal?.low), th.lo);
    if (c.normal?.rainChance != null) row(x, TOP + 212, 'Chance of a wet day', `${c.normal.rainChance}%`);
    T(L('Records'), x + 36, TOP + 290, { size: 30, color: th.heading });
    row(x, TOP + 346, 'Warmest', val(c.records?.warmestHigh), th.hi);
    row(x, TOP + 392, 'Coldest', val(c.records?.coldestLow), th.lo);
    if (c.records?.wettest) row(x, TOP + 438, 'Wettest', `${c.records.wettest.value} ${data.units?.precip || 'in'}, ${c.records.wettest.year}`);
    T(`Records since ${c.since || 1940}${c.station ? `, ${c.station}` : ''}`, x + 36, BOTTOM - 34, { size: 16, color: th.dim, maxWidth: w - 60 });

    x = 40 + w + gap;
    const today = c.today;
    T(L('Today'), x + 36, TOP + 62, { size: 30, color: th.heading });
    if (today) {
      row(x, TOP + 120, 'Forecast high', deg(today.high), th.hi);
      row(x, TOP + 166, 'Forecast low', deg(today.low), th.lo);
      if (today.words) T(`That's ${today.words}.`, x + 36, TOP + 214, { size: 24, maxWidth: w - 60 });
      if (today.record) T(today.record.includes('high') ? (today.record.startsWith('near') ? 'Close to a record high!' : 'A record high!') : (today.record.startsWith('near') ? 'Close to a record low!' : 'A record low!'), x + 36, TOP + 250, { size: 24, color: th.bad });
    }
    const ly = c.lastYear;
    if (ly) {
      T(L(`This day in ${ly.year}`), x + 36, TOP + 290, { size: 30, color: th.heading });
      row(x, TOP + 346, 'High', deg(ly.high), th.hi);
      row(x, TOP + 392, 'Low', deg(ly.low), th.lo);
      if (ly.label) row(x, TOP + 438, 'Sky', ly.label);
    }
  },

  spc({ f, th, T, L, data, mapFor }) {
    const o = data.outlook;
    const style = th.mapStyle === 'classic' ? 'classic' : 'dark';
    const view = mapView(data, 'nation', style);
    const mx = 40;
    const my = TOP + 10;
    const p = projector(view, mx, my);
    th.panel(f, mx - 4, my - 4, view.width + 8, view.height + 8);
    f.clip(mx, my, view.width, view.height);
    f.image(outlookLayer(mapFor(view), o.areas || [], view, style), mx, my, view.width, view.height);
    drawHome(f, data.location, p, th.font === 'mono' ? 'mono' : 'sans');
    f.text('Storm Prediction Center', mx + 10, my + view.height - 10, { font: 'sans', size: 14, color: '#ffffffcc', outline: '#000000aa' });
    f.unclip();
    // Today, tomorrow and the day after at home, and the colour key.
    const sx = mx + view.width + 20;
    const sw = 1240 - sx;
    th.panel(f, sx, TOP + 10, sw, BOTTOM - TOP - 20);
    T(L('Risk here'), sx + 24, TOP + 54, { size: 28, color: th.heading });
    const names = ['Today', 'Tomorrow', 'Day 3'];
    (o.days || []).forEach((d, k) => {
      const y = TOP + 100 + k * 60;
      T(L(names[k]), sx + 24, y, { size: 22, color: th.dim });
      T(d ? CAT_LABEL[d.level] || 'None' : '--', sx + sw - 24, y, { size: 24, align: 'right', color: riskColor(th, d?.level) });
    });
    const ky = TOP + 300;
    T(L('Key'), sx + 24, ky, { size: 22, color: th.heading });
    ['TSTM', 'MRGL', 'SLGT', 'ENH', 'MDT', 'HIGH'].forEach((k, i) => {
      const y = ky + 22 + i * 30;
      f.rect(sx + 24, y, 22, 20, OUTLOOK_FILL[k]);
      T(CAT_LABEL[k], sx + 58, y + 18, { size: 18, maxWidth: sw - 80 });
    });
  },

  rocky({ f, th, T, data, rocky }, page, elapsed) {
    const kid = data.kid || {};
    // Rocky bobs a little.
    const bob = Math.sin(elapsed / 380) * 6;
    const rh = 430;
    const rw = rocky ? (rocky.width / rocky.height) * rh : 0;
    th.panel(f, 40, TOP + 10, 1200, BOTTOM - TOP - 20);
    if (rocky) f.image(rocky, 90, TOP + 40 + bob, rw, rh);
    const bx = rocky ? 110 + rw + 20 : 90;
    const bw = 1200 - bx;
    // A speech bubble with the fact of the day.
    const lines = f.wrap(plain(kid.fact || 'Clouds are made of tiny drops of water floating in the air.'), bw - 60, { size: 30, font: th.font }).slice(0, 4);
    const bubble = th.id === 'kids' ? '#fff4e0' : th.id === 'christmas' ? '#fdeaea' : '#ffffff';
    f.roundRect(bx, TOP + 40, bw, 96 + lines.length * 40, 28, bubble);
    f.polygon([[bx + 4, TOP + 150], [bx - 34, TOP + 190], [bx + 4, TOP + 200]], bubble);
    f.text(plain('Did you know?'), bx + 30, TOP + 88, { font: th.font, size: 30, color: '#e8590c' });
    lines.forEach((l, j) => f.text(l, bx + 30, TOP + 134 + j * 40, { font: th.font, size: 30, color: '#17305e' }));
    // Outside today?
    const pg = kid.playground || {};
    const pgColor = pg.rating === 'red' ? th.bad : pg.rating === 'yellow' ? th.warn : th.good;
    f.circle(bx + 28, TOP + 346, 16, pgColor);
    T(pg.label || 'Check the sky!', bx + 58, TOP + 358, { size: 32, color: pgColor, maxWidth: bw - 70 });
    const gear = (kid.checklist || []).map((x) => plain(x.label)).filter(Boolean);
    if (gear.length) {
      T('Bring:', bx, TOP + 418, { size: 28, color: th.dim });
      T(gear.slice(0, 4).join(', '), bx + 100, TOP + 418, { size: 28, maxWidth: bw - 110 });
    } else if (pg.reasons?.[0]) {
      const r = f.wrap(plain(pg.reasons[0]), bw, { size: 26, font: th.font });
      r.slice(0, 2).forEach((l, j) => T(l, bx, TOP + 418 + j * 36, { size: 26, color: th.dim }));
    }
  },
};

// ---- map pages ----------------------------------------------------------------------
const CAT_LABEL = { NONE: 'None', TSTM: 'Thunderstorms', MRGL: 'Marginal', SLGT: 'Slight', ENH: 'Enhanced', MDT: 'Moderate', HIGH: 'High' };
const OUTLOOK_FILL = { TSTM: '#c1e9c1', MRGL: '#66a366', SLGT: '#f6f67b', ENH: '#e6c27a', MDT: '#e67f7f', HIGH: '#ff66ff' };
const riskColor = (th, level) => ({ TSTM: th.good, MRGL: '#7fd17f', SLGT: th.warn, ENH: '#ff922b', MDT: th.bad, HIGH: '#d62bd6' }[level] || th.dim);

function shortDate(iso, tz) {
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone: tz || 'UTC', month: 'short', day: 'numeric' }).format(new Date(iso));
  } catch {
    return new Date(iso).toISOString().slice(5, 10);
  }
}

function frameClock(fr, data) {
  return clockParts(new Date(fr.time), data.timezone).time.replace(/:\d\d (AM|PM)$/, ' $1');
}

function lightningText(data) {
  const ln = lightningNear(data.lightning || [], data.location);
  if (data.lightning == null) return 'Not set up on this server';
  if (!ln.total) return 'No strikes on the map';
  return ln.within10 ? `${ln.within10} within 10 miles. Stay inside!` : `Closest strike ${ln.closest} miles away`;
}

// Lightning and storm cell tracks (where each storm will be in 15, 30, 45 and 60 minutes).
function drawStorms(f, data, p) {
  for (const [age, lat, lon] of data.lightning || []) {
    const x = p.x(lon);
    const y = p.y(lat);
    const c = strikeColor(age);
    f.rect(x - 4, y - 1, 9, 3, c);
    f.rect(x - 1, y - 4, 3, 9, c);
  }
  for (const c of data.cells || []) {
    const color = CELL_COLORS[c.level] || CELL_COLORS.storm;
    const x = p.x(c.lon);
    const y = p.y(c.lat);
    const track = (c.track || []).filter((q) => q.min > 0);
    if (track.length) {
      let ax = x;
      let ay = y;
      for (const q of track) {
        const bx = p.x(q.lon);
        const by = p.y(q.lat);
        f.line(ax, ay, bx, by, 6, '#000000aa');
        f.line(ax, ay, bx, by, 3, color);
        f.circle(bx, by, 4, '#000000');
        f.circle(bx, by, 3, color);
        ax = bx;
        ay = by;
      }
      const last = track[track.length - 1];
      const prev = track.length > 1 ? track[track.length - 2] : { lat: c.lat, lon: c.lon };
      const ang = Math.atan2(p.y(last.lat) - p.y(prev.lat), p.x(last.lon) - p.x(prev.lon));
      const ex = p.x(last.lon);
      const ey = p.y(last.lat);
      f.polygon([[ex + Math.cos(ang) * 12, ey + Math.sin(ang) * 12], [ex + Math.cos(ang + 2.4) * 10, ey + Math.sin(ang + 2.4) * 10], [ex + Math.cos(ang - 2.4) * 10, ey + Math.sin(ang - 2.4) * 10]], color);
    }
    f.circle(x, y, 9, '#000000');
    f.circle(x, y, 7, color);
    f.circle(x, y, 3, '#ffffff');
  }
}

function drawHome(f, home, p, font) {
  const hx = p.x(home.lon);
  const hy = p.y(home.lat);
  f.circle(hx, hy, 9, '#000000');
  f.circle(hx, hy, 7, '#ffffff');
  f.circle(hx, hy, 4, '#ff3b7a');
  f.text(plain(home.name || 'Home'), hx + 14, hy + 6, { font, size: 20, color: '#ffffff', shadow: '#000000', outline: '#000000aa' });
}

// The full-width radar: the old-school look (gray county map, city codes) for
// the retro themes, and Future Radar (the rain slid forward along its track).
function wideRadar({ f, th, data, mapFor }, elapsed, future) {
  const r = data.radar;
  const classic = th.mapStyle === 'classic';
  const view = mapView(data, 'radar-wide', classic ? 'classic' : 'street');
  const mx = MAP_AREA.x + Math.round((MAP_AREA.w - view.width) / 2);
  const my = MAP_AREA.y + Math.round((MAP_AREA.h - view.height) / 2);
  const p = projector(view, mx, my);
  const font = th.font === 'mono' ? 'mono' : 'sans';
  f.rect(mx - 3, my - 3, view.width + 6, view.height + 6, '#000000');
  f.clip(mx, my, view.width, view.height);
  const latest = r.frames[r.frames.length - 1];
  let fr;
  let ahead = 0;
  let k = 0;
  const steps = [0, 10, 20, 30, 40, 50, 60];
  if (future) {
    k = frameAt(steps.length, elapsed, 1100, 2500);
    ahead = steps[k];
    fr = latest;
  } else {
    k = frameAt(r.frames.length, elapsed);
    fr = r.frames[k];
  }
  const home = data.location;
  f.image(radarLayer(r, fr, mapFor(view), view, home, { classic, ahead, rings: false }), mx, my, view.width, view.height);
  // City codes (classic) or names (street map has its own labels).
  if (classic) {
    for (const c of placesIn(view, { gap: 70, max: 30, home })) {
      const x = mx + c.x;
      const y = my + c.y;
      f.circle(x, y, 2.5, '#ffffff');
      f.text(c.code, x, y - 6, { font, size: 22, color: '#ffffff', align: 'center', outline: '#000000', shadow: '#000000' });
    }
  }
  if (!future) drawStorms(f, data, p);
  drawHome(f, home, p, font);
  // When: the frame's time, or how far ahead.
  const label = future ? (ahead ? `${frameClock({ time: new Date(Date.parse(latest.time) + ahead * 60_000).toISOString() }, data)}  +${ahead} min` : `${frameClock(latest, data)}  Now`) : frameClock(fr, data);
  const bw = f.measure(label, { font, size: 22 }) + 28;
  f.rect(mx + 10, my + view.height - 46, bw, 36, '#000000b0');
  f.text(label, mx + 24, my + view.height - 20, { font, size: 22, color: '#ffffff' });
  if (future) {
    const words = r.motion ? 'Where the rain is heading, if it keeps moving the same way' : 'No rain moving in right now';
    f.text(words, mx + view.width - 12, my + view.height - 18, { font: 'sans', size: 16, color: '#ffffff', align: 'right', outline: '#000000aa' });
  }
  f.unclip();
}

// The legend in the header for the full-width radar pages.
const HEADER_EXTRAS = {
  radar({ f, th, data }) {
    if (th.mapStyle === 'classic') drawLegend(f, th, CLASSIC_LEGEND);
  },
  future({ f, th }) {
    drawLegend(f, th, th.mapStyle === 'classic' ? CLASSIC_LEGEND : RADAR_LEGEND.slice(2));
  },
};
function drawLegend(f, th, colors) {
  const font = th.font;
  const x = th.legendX ?? 520;
  const y = 30;
  const box = 26;
  const lw = f.measure('Light', { font, size: 20 });
  f.text('PRECIP', x + lw + 10 + (colors.length * (box + 3)) / 2, y + 8, { font, size: 20, color: th.headerText || '#ffffff', align: 'center', shadow: '#000000' });
  f.text('Light', x, y + 44, { font, size: 20, color: th.headerText || '#ffffff', shadow: '#000000' });
  colors.forEach((c, k) => {
    const bx = x + lw + 10 + k * (box + 3);
    f.rect(bx - 1, y + 21, box + 2, box + 2, '#000000');
    f.rect(bx, y + 22, box, box, [c[0], c[1], c[2], 1]);
  });
  f.text('Heavy', x + lw + 20 + colors.length * (box + 3), y + 44, { font, size: 20, color: th.headerText || '#ffffff', shadow: '#000000' });
}

// Regional Observations and Forecast: towns on a drawn map with a picture and temperatures.
function regionalMap({ f, th, data, mapFor }, pick, homePick, note = null) {
  const style = th.mapStyle === 'classic' ? 'classic' : 'dark';
  const view = mapView(data, 'region', style);
  if (!view) return;
  const mx = MAP_AREA.x + Math.round((MAP_AREA.w - view.width) / 2);
  const my = MAP_AREA.y + Math.round((MAP_AREA.h - view.height) / 2);
  const p = projector(view, mx, my);
  const font = th.font === 'mono' ? 'mono' : 'sans';
  f.rect(mx - 3, my - 3, view.width + 6, view.height + 6, '#000000');
  f.clip(mx, my, view.width, view.height);
  const map = mapFor(view);
  if (map && map.width === view.width) f.image(map, mx, my, view.width, view.height);
  else f.rect(mx, my, view.width, view.height, style === 'classic' ? '#8b8b95' : '#1e2a3f');
  const spots = data.regional.map((r) => ({ city: r.city, lat: r.lat, lon: r.lon, w: pick(r) })).filter((x) => x.w);
  const home = homePick();
  if (home) spots.unshift({ city: data.location.name || 'Home', lat: data.location.lat, lon: data.location.lon, w: home, home: true });
  for (const sp of spots) {
    const x = Math.max(mx + 70, Math.min(mx + view.width - 70, p.x(sp.lon)));
    const y = Math.max(my + 40, Math.min(my + view.height - 60, p.y(sp.lat)));
    drawIcon(f, sp.w.icon, x - 34, y + 8, 54, { isDay: sp.w.isDay });
    f.text(sp.w.text, x + 2, y + 22, { font, size: sp.w.text.length > 5 ? 26 : 32, color: '#ffe14d', outline: '#000000', shadow: '#000000' });
    f.text(plain(sp.city).replace(/,.*$/, ''), x - 4, y - 24, { font, size: 20, color: sp.home ? '#ffd0e0' : '#ffffff', align: 'center', outline: '#000000', shadow: '#000000', maxWidth: 200 });
  }
  if (note) f.text(note, mx + 14, my + view.height - 14, { font: 'sans', size: 18, color: '#ffffff', outline: '#000000aa' });
  f.unclip();
}

// The outlook areas over the map, painted once per outlook.
const outlookLayers = new Map();
function outlookLayer(map, areas, view, style) {
  const mapId = map ? (map.id ||= Math.random().toString(36).slice(2)) : 'none';
  const key = `${mapId}:${view.key}:${JSON.stringify(areas.map((a) => [a.label, a.rings.length, a.rings[0]?.[0]]))}`;
  let l = outlookLayers.get(key);
  if (l) return l;
  l = new Frame(view.width, view.height);
  if (map && map.width === view.width) l.image(map, 0, 0, view.width, view.height);
  else l.rect(0, 0, view.width, view.height, style === 'classic' ? '#8b8b95' : '#1e2a3f');
  const p = projector(view);
  for (const a of areas) {
    const rings = a.rings.map((r) => r.map(([lon, lat]) => [p.x(lon), p.y(lat)]));
    l.fillRings(rings, withAlpha(OUTLOOK_FILL[a.label] || a.color, 0.72));
  }
  // State lines back on top of the colours.
  if (map && map.width === view.width) l.image(lineOnly(map), 0, 0, view.width, view.height);
  if (outlookLayers.size > 6) outlookLayers.delete(outlookLayers.keys().next().value);
  outlookLayers.set(key, l);
  return l;
}

// The map's darkest and brightest lines (borders), as a see-through overlay.
const lineMaps = new WeakMap();
function lineOnly(map) {
  let o = lineMaps.get(map);
  if (o) return o;
  const d = new Uint8ClampedArray(map.data.length);
  // The most common colours are the fills; borders are the rest.
  const count = new Map();
  for (let i = 0; i < map.data.length; i += 4 * 7) {
    const k = (map.data[i] << 16) | (map.data[i + 1] << 8) | map.data[i + 2];
    count.set(k, (count.get(k) || 0) + 1);
  }
  const fills = new Set([...count.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k]) => k));
  for (let i = 0; i < map.data.length; i += 4) {
    const k = (map.data[i] << 16) | (map.data[i + 1] << 8) | map.data[i + 2];
    if (fills.has(k)) continue;
    d[i] = map.data[i]; d[i + 1] = map.data[i + 1]; d[i + 2] = map.data[i + 2]; d[i + 3] = 200;
  }
  o = { width: map.width, height: map.height, data: d };
  lineMaps.set(map, o);
  return o;
}
