// The Weather Scout Channel: a looping, TV-style local forecast. This file
// decides what is on screen at any moment and draws it. The browser page
// (server/src/channel/page.html) and the server's live stream
// (server/src/channel.js) both call renderFrame() with the same data, so they
// show the same show.
import { Frame } from './raster.js';
import { drawIcon, drawMoonPhase } from './icons.js';
import { themeFor } from './themes.js';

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
/** The pages for this data, in order, each with how long it stays on screen. */
export function runningOrder(data) {
  const pages = [{ id: 'now', title: 'Current Conditions', ms: 11000 }];
  if (data?.alerts?.length) pages.push({ id: 'alerts', title: 'Weather Alerts', ms: 13000 });
  const periods = data?.periods || [];
  for (let i = 0; i < Math.min(periods.length, 6); i += 2) pages.push({ id: 'local', title: 'Local Forecast', ms: 12000, start: i });
  pages.push({ id: 'hourly', title: 'The Next 12 Hours', ms: 11000 });
  pages.push({ id: 'extended', title: 'Extended Forecast', ms: 11000 });
  pages.push({ id: 'sky', title: 'Air, Sun & Moon', ms: 10000 });
  pages.push({ id: 'rocky', title: "Rocky's Corner", ms: 11000 });
  return pages;
}

export const loopLength = (data) => runningOrder(data).reduce((s, p) => s + p.ms, 0);

/** Which page is on at time t (ms since the show started), and how far into it. */
export function pageAt(data, t) {
  const pages = runningOrder(data);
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
export function renderFrame({ frame, data, theme: themeId = 'retro', t = 0, now = new Date(), rocky = null } = {}) {
  const f = frame || new Frame(WIDTH, HEIGHT);
  const th = themeFor(themeId);
  const font = th.font;
  const T = (text, x, y, o = {}) => f.text(plain(text), x, y, { font, color: th.text, shadow: th.shadow, ...o });
  const ctx = { f, th, font, T, data, t, rocky, units: data?.units || {} };

  paintBackground(f, th, t);

  const { page, elapsed } = pageAt(data, t);
  // Header: the channel name, the page title and the clock.
  const titleColor = th.title;
  T('WEATHER SCOUT', 40, 36, { size: 18, color: th.id === 'kids' ? '#fff3d6' : th.dim, spacing: 2 });
  T(page.title, 40, 78, { size: 40, color: titleColor, maxWidth: 820 });
  const clock = clockParts(now, data?.timezone);
  T(clock.time, WIDTH - 40, 48, { size: 30, align: 'right', color: th.id === 'kids' ? '#ffffff' : th.text });
  T(clock.date, WIDTH - 40, 80, { size: 22, align: 'right', color: th.id === 'kids' ? '#fff3d6' : th.dim });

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
  }

  drawCrawl(ctx);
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

function drawCrawl({ f, th, font, data, t }) {
  th.crawl(f, CRAWL_Y, CRAWL_H);
  const alert = !!data?.alerts?.length;
  const labelW = 250;
  th.label(f, 0, CRAWL_Y, labelW, CRAWL_H, alert);
  const label = plain(alert ? 'WEATHER ALERT' : (data?.location?.name || 'LOCAL WEATHER')).toUpperCase();
  f.text(label, labelW / 2, CRAWL_Y + CRAWL_H / 2 + 9, { font, size: 24, align: 'center', color: th.labelText, maxWidth: labelW - 24 });
  const text = crawlText(data);
  const opts = { font, size: 28, color: th.crawlText, shadow: th.shadow };
  const width = f.measure(text, opts) + 160;
  const x0 = labelW + 30 + WIDTH - labelW - ((t / 1000) * CRAWL_SPEED) % (width + WIDTH - labelW);
  f.clip(labelW + 6, CRAWL_Y, WIDTH - labelW - 6, CRAWL_H);
  const y = CRAWL_Y + CRAWL_H / 2 + 11;
  f.text(text, x0 - 30, y, opts);
  f.unclip();
}

// ---- the pages ----------------------------------------------------------------------
const PAGES = {
  now({ f, th, T, data, units }) {
    const c = data.current;
    th.panel(f, 40, TOP + 10, 560, BOTTOM - TOP - 20);
    T(data.location?.name || '', 320, TOP + 58, { size: 30, align: 'center', color: th.heading, maxWidth: 520 });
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
      T(k, 670, y + 10, { size: 30, color: th.dim });
      T(v, 1200, y + 10, { size: 30, align: 'right' });
    });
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

  local({ f, th, T, data }, page) {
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
      T(p.name, x, top + 34, { size: 36, color: th.heading });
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

  extended({ f, th, T, data }) {
    const days = (data.daily || []).slice(1, 6);
    const gap = 16;
    const w = (1200 - gap * (days.length - 1)) / Math.max(1, days.length);
    days.forEach((d, i) => {
      const x = 40 + i * (w + gap);
      th.panel(f, x, TOP + 10, w, BOTTOM - TOP - 20);
      const cx = x + w / 2;
      T(DAYS[wallDay(d.time)], cx, TOP + 64, { size: 38, align: 'center', color: th.heading });
      drawIcon(f, d.icon, cx, TOP + 168, 150, { isDay: true });
      const lines = f.wrap(plain(d.label), w - 24, { size: 24, font: th.font }).slice(0, 2);
      lines.forEach((l, j) => T(l, cx, TOP + 280 + j * 32, { size: 24, align: 'center', color: th.dim }));
      T('High', cx - w * 0.22, TOP + 380, { size: 22, align: 'center', color: th.dim });
      T('Low', cx + w * 0.22, TOP + 380, { size: 22, align: 'center', color: th.dim });
      T(deg(d.high), cx - w * 0.22, TOP + 436, { size: 44, align: 'center', color: th.hi });
      T(deg(d.low), cx + w * 0.22, TOP + 436, { size: 44, align: 'center', color: th.lo });
      if (d.precipChance != null) T(`Rain ${d.precipChance}%`, cx, TOP + 490, { size: 22, align: 'center', color: th.dim });
    });
  },

  sky({ f, th, T, data }) {
    const today = data.daily?.[0] || {};
    const air = data.air || {};
    const gap = 16;
    const w = (1200 - gap * 2) / 3;
    const h = BOTTOM - TOP - 20;
    const cards = [40, 40 + w + gap, 40 + (w + gap) * 2];
    cards.forEach((x) => th.panel(f, x, TOP + 10, w, h));

    // Air quality and UV.
    let cx = cards[0] + w / 2;
    T('Air Quality', cx, TOP + 60, { size: 32, align: 'center', color: th.heading });
    const aqiColor = { green: th.good, yellow: th.warn, orange: '#ff922b', red: th.bad, purple: '#b56cff', maroon: '#a61e4d' }[air.color] || th.dim;
    f.ring(cx, TOP + 170, 72, 14, aqiColor);
    T(air.aqi == null ? '--' : String(air.aqi), cx, TOP + 192, { size: 54, align: 'center' });
    T(air.label || 'Not available', cx, TOP + 290, { size: 26, align: 'center', color: aqiColor, maxWidth: w - 30 });
    T('UV index today', cx, TOP + 370, { size: 24, align: 'center', color: th.dim });
    const uv = today.uvMax ?? data.current?.uv;
    const uvWord = uv == null ? '' : uv < 3 ? 'Low' : uv < 6 ? 'Moderate' : uv < 8 ? 'High' : uv < 11 ? 'Very high' : 'Extreme';
    T(uv == null ? '--' : `${round(uv)}  ${uvWord}`, cx, TOP + 420, { size: 34, align: 'center' });

    // The sun.
    cx = cards[1] + w / 2;
    T('Sun', cx, TOP + 60, { size: 32, align: 'center', color: th.heading });
    drawIcon(f, 'clear', cx, TOP + 160, 150, { isDay: true });
    T('Sunrise', cx - w * 0.24, TOP + 290, { size: 24, align: 'center', color: th.dim });
    T('Sunset', cx + w * 0.24, TOP + 290, { size: 24, align: 'center', color: th.dim });
    T(wallTime(today.sunrise), cx - w * 0.24, TOP + 334, { size: 28, align: 'center' });
    T(wallTime(today.sunset), cx + w * 0.24, TOP + 334, { size: 28, align: 'center' });
    const len = minutesBetween(today.sunrise, today.sunset);
    if (len != null) {
      T('Daylight', cx, TOP + 400, { size: 24, align: 'center', color: th.dim });
      T(`${Math.floor(len / 60)} hr ${len % 60} min`, cx, TOP + 442, { size: 30, align: 'center' });
    }

    // The moon.
    cx = cards[2] + w / 2;
    const m = data.moon || {};
    T('Moon', cx, TOP + 60, { size: 32, align: 'center', color: th.heading });
    drawMoonPhase(f, cx, TOP + 170, 70, m.illumination ?? 50, m.waxing !== false);
    T(m.name || '', cx, TOP + 290, { size: 28, align: 'center', maxWidth: w - 30 });
    if (m.illumination != null) T(`${m.illumination}% lit`, cx, TOP + 334, { size: 24, align: 'center', color: th.dim });
    if (m.daysToFull != null) {
      T('Next full moon', cx, TOP + 400, { size: 24, align: 'center', color: th.dim });
      T(m.daysToFull <= 0 ? 'Tonight!' : `in ${m.daysToFull} day${m.daysToFull === 1 ? '' : 's'}`, cx, TOP + 442, { size: 30, align: 'center' });
    }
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
    f.roundRect(bx, TOP + 40, bw, 96 + lines.length * 40, 28, th.id === 'kids' ? '#fff4e0' : '#ffffff');
    f.polygon([[bx + 4, TOP + 150], [bx - 34, TOP + 190], [bx + 4, TOP + 200]], th.id === 'kids' ? '#fff4e0' : '#ffffff');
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
