// The channel's looks. A theme sets the colours, the font, how a panel is drawn
// and what sits behind everything. All of them are Weather Scout's own designs.

const W = 1280;
const HORIZON = 482;
const mixHex = (a, b, k) => {
  const p = (c, i) => parseInt(c.slice(1 + i * 2, 3 + i * 2), 16);
  return [0, 1, 2].map((i) => p(a, i) + (p(b, i) - p(a, i)) * Math.max(0, Math.min(1, k)));
};
const H = 720;

// A cheap repeatable random number from an integer seed (for stars, clouds).
const hash = (n) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

// A string of Christmas lights across the screen at y, twinkling in turns.
const BULBS = ['#ff4d4d', '#ffd23f', '#4dd97a', '#4dabf7', '#ff7ad9'];
function christmasLights(f, t, y) {
  const gap = 46;
  for (let x = 0; x < W + gap; x += gap) f.line(x, y + Math.sin(x / 40) * 3, x + gap, y + Math.sin((x + gap) / 40) * 3, 2, '#1d3b1f');
  for (let i = 0, x = gap / 2; x < W; i++, x += gap) {
    const cy = y + Math.sin(x / 40) * 3 + 9;
    const c = BULBS[i % BULBS.length];
    const on = Math.sin(t / 500 + i * 1.7) > -0.3;
    f.rect(x - 3, cy - 8, 6, 5, '#3a3a3a');
    if (on) f.circle(x, cy + 2, 13, `${c}44`);
    f.sdf(x - 8, cy - 4, x + 8, cy + 12, (px, py) => Math.hypot((px - x) / 0.75, py - cy - 3) - 7, on ? c : `${c}88`);
  }
}

export const THEMES = {
  retro: {
    id: 'retro',
    name: 'Retro 90s',
    blurb: 'Deep blue panels, orange headers and chunky pixel type, like a 1990s cable forecast.',
    font: 'mono',
    shadow: '#000000',
    text: '#ffffff',
    dim: '#c8d0ff',
    heading: '#ffe14d',
    title: '#ffe14d',
    accent: '#ffb000',
    hi: '#ffd24d',
    lo: '#8fd3ff',
    good: '#5fe35f',
    warn: '#ffd24d',
    bad: '#ff5a4f',
    chart: '#ffe14d',
    bars: '#4fa8ff',
    crawlText: '#ffffff',
    labelText: '#1a0f00',
    mapStyle: 'classic',
    base(f) {
      f.gradient(0, 0, W, H, [[0, '#0d1153'], [0.55, '#1f2a9c'], [1, '#2b1a6e']]);
    },
    header(f) {
      f.gradient(0, 0, W, 96, [[0, '#ff9b1a'], [0.5, '#c75300'], [1, '#5a1f00']]);
      f.rect(0, 96, W, 4, '#ffd070');
    },
    panel(f, x, y, w, h) {
      f.gradient(x, y, w, h, [[0, '#2c46d6'], [1, '#1a238f']]);
      f.rect(x, y, w, 3, '#7f95ff');
      f.rect(x, y, 3, h, '#7f95ff');
      f.rect(x, y + h - 3, w, 3, '#0a0f4a');
      f.rect(x + w - 3, y, 3, h, '#0a0f4a');
    },
    crawl(f, y, h) {
      f.gradient(0, y, W, h, [[0, '#0a1c6e'], [1, '#060f40']]);
      f.rect(0, y, W, 3, '#ffd070');
    },
    label(f, x, y, w, h, alert) {
      f.gradient(x, y, w, h, alert ? [[0, '#ff6b5a'], [1, '#a3140a']] : [[0, '#ffc34d'], [1, '#d97a00']]);
    },
  },

  kids: {
    id: 'kids',
    name: 'Rocky Kids',
    blurb: 'A bright sky, rolling hills and big friendly type, with Rocky on every loop.',
    font: 'sans',
    shadow: null,
    text: '#17305e',
    dim: '#4f6b94',
    heading: '#6f42c1',
    headerText: '#ffffff',
    headerDim: '#fff3d6',
    title: '#ffffff',
    accent: '#ff8a1f',
    hi: '#e8590c',
    lo: '#1c7ed6',
    good: '#2f9e44',
    warn: '#e8a400',
    bad: '#e03131',
    chart: '#ff8a1f',
    bars: '#4dabf7',
    crawlText: '#ffffff',
    labelText: '#ffffff',
    rounded: 26,
    base(f) {
      f.gradient(0, 0, W, H, [[0, '#4cb3ff'], [0.7, '#a5dcff'], [1, '#d8f2ff']]);
      // Hills.
      f.sdf(0, 560, W, H, (x, y) => y - (612 + Math.sin(x / 170) * 22), '#69c765');
      f.sdf(0, 590, W, H, (x, y) => y - (640 + Math.sin(x / 120 + 2) * 14), '#3fa34d');
    },
    animate(f, t) {
      // Clouds drifting across the sky.
      for (let i = 0; i < 5; i++) {
        const speed = 8 + hash(i) * 10;
        const x = ((hash(i + 9) * (W + 400) + (t / 1000) * speed) % (W + 400)) - 200;
        const y = 130 + hash(i + 3) * 300;
        const s = 60 + hash(i + 5) * 70;
        f.circle(x, y, s * 0.5, '#ffffffaa');
        f.circle(x + s * 0.55, y + s * 0.1, s * 0.4, '#ffffffaa');
        f.circle(x - s * 0.55, y + s * 0.12, s * 0.36, '#ffffffaa');
      }
    },
    header(f) {
      f.roundRect(16, 12, W - 32, 80, 40, '#ff8a1f');
      f.roundRect(16, 12, W - 32, 72, 40, '#ff9f43');
    },
    panel(f, x, y, w, h) {
      f.roundRect(x + 4, y + 6, w, h, 26, '#17305e22');
      f.roundRect(x, y, w, h, 26, '#fffffff7');
    },
    crawl(f, y, h) {
      f.roundRect(16, y + 6, W - 32, h - 12, (h - 12) / 2, '#6f42c1');
    },
    label(f, x, y, w, h, alert) {
      f.roundRect(x, y + 6, w, h - 12, (h - 12) / 2, alert ? '#e03131' : '#ff8a1f');
    },
  },

  night: {
    id: 'night',
    name: 'Night',
    blurb: 'Clean, dark and calm, easy on the eyes in a dim room.',
    font: 'sans',
    shadow: null,
    text: '#eef3ff',
    dim: '#8e9bb8',
    heading: '#9fdcff',
    title: '#ffffff',
    accent: '#5cc8ff',
    hi: '#ffb06b',
    lo: '#6fc3ff',
    good: '#51cf66',
    warn: '#fcc419',
    bad: '#ff6b6b',
    chart: '#5cc8ff',
    bars: '#3b5bdb',
    crawlText: '#dbe4ff',
    labelText: '#06101f',
    rounded: 16,
    base(f) {
      f.gradient(0, 0, W, H, [[0, '#060b18'], [1, '#101a33']]);
    },
    animate(f, t) {
      for (let i = 0; i < 90; i++) {
        const x = hash(i) * W;
        const y = hash(i + 100) * H;
        const tw = 0.35 + 0.35 * Math.sin(t / 900 + i);
        f.rect(x, y, 2, 2, [255, 255, 255, tw * 0.6]);
      }
    },
    header(f) {
      f.rect(0, 94, W, 2, '#5cc8ff55');
    },
    panel(f, x, y, w, h) {
      f.roundRect(x, y, w, h, 16, '#ffffff0f');
      f.roundRect(x, y, w, 3, 2, '#5cc8ff66');
    },
    crawl(f, y, h) {
      f.rect(0, y, W, h, '#0b1226');
      f.rect(0, y, W, 2, '#5cc8ff55');
    },
    label(f, x, y, w, h, alert) {
      f.rect(x, y + 2, w, h - 2, alert ? '#ff6b6b' : '#5cc8ff');
    },
  },

  synthwave: {
    id: 'synthwave',
    name: 'Synthwave',
    blurb: 'A neon sunset over a glowing grid, in hot pink and cyan.',
    font: 'sans',
    shadow: '#ff2fb366',
    text: '#ffffff',
    dim: '#f3b6ff',
    heading: '#5ff6ff',
    title: '#5ff6ff',
    accent: '#ff4fd8',
    hi: '#ffb347',
    lo: '#5ff6ff',
    good: '#7dff9a',
    warn: '#ffe066',
    bad: '#ff5c7a',
    chart: '#5ff6ff',
    bars: '#ff4fd8',
    crawlText: '#ffffff',
    labelText: '#1a0030',
    rounded: 10,
    base(f) {
      f.gradient(0, 0, W, H, [[0, '#14002e'], [0.45, '#4a0a6b'], [0.66, '#c2187f'], [0.67, '#1a0033'], [1, '#05000f']]);
      // The striped sun sitting on the horizon.
      const cx = W / 2;
      const cy = HORIZON;
      const r = 190;
      const stops = [[0, '#ffe45c'], [0.55, '#ff9f43'], [1, '#ff3f8e']].map(([k, c]) => [k, c]);
      for (let y = Math.floor(cy - r); y < cy; y++) {
        const up = (cy - y) / r; // 1 at the top, 0 at the horizon
        // Gaps widen toward the horizon.
        if (up < 0.55 && (cy - y) % 24 < 12 * (1 - up / 0.55)) continue;
        const half = Math.sqrt(Math.max(0, r * r - (cy - y) ** 2));
        const k = 1 - up;
        const c = k < stops[1][0] ? mixHex(stops[0][1], stops[1][1], k / stops[1][0]) : mixHex(stops[1][1], stops[2][1], (k - stops[1][0]) / (1 - stops[1][0]));
        f.rect(cx - half, y, half * 2, 1, c);
      }
      for (let i = -14; i <= 14; i++) f.line(cx + i * 28, HORIZON, cx + i * 190, H + 40, 1.6, '#ff4fd866');
    },
    animate(f, t) {
      // The grid rushing toward you.
      const z = (t / 1400) % 1;
      for (let i = 0; i < 12; i++) {
        const p = (i + z) / 12;
        const y = HORIZON + (H - HORIZON) * p * p;
        f.rect(0, y, W, 1 + p * 2, [255, 79, 216, 0.2 + p * 0.55]);
      }
    },
    header(f) {
      f.gradient(0, 0, W, 96, [[0, '#1a0033ee'], [1, '#1a003300']]);
      f.gradient(0, 94, W, 3, [[0, '#5ff6ff'], [0.5, '#ff4fd8'], [1, '#ffb347']], true);
    },
    panel(f, x, y, w, h) {
      f.roundRect(x - 2, y - 2, w + 4, h + 4, 12, '#ff4fd877');
      f.roundRect(x, y, w, h, 10, '#160028d9');
    },
    crawl(f, y, h) {
      f.rect(0, y, W, h, '#0b0018ee');
      f.gradient(0, y, W, 3, [[0, '#5ff6ff'], [0.5, '#ff4fd8'], [1, '#ffb347']], true);
    },
    label(f, x, y, w, h, alert) {
      f.gradient(x, y + 3, w, h - 3, alert ? [[0, '#ff5c7a'], [1, '#b0003a']] : [[0, '#5ff6ff'], [1, '#ff4fd8']], true);
    },
  },

  amber: {
    id: 'amber',
    name: 'Amber Terminal',
    blurb: 'Glowing amber text on a black screen, like an old computer terminal.',
    font: 'mono',
    shadow: '#ff9d0040',
    text: '#ffb347',
    dim: '#c07a1f',
    heading: '#ffd27a',
    title: '#ffd27a',
    accent: '#ffb347',
    hi: '#ffd27a',
    lo: '#d98a2b',
    good: '#ffd27a',
    warn: '#ffb347',
    bad: '#ff6a3d',
    chart: '#ffd27a',
    bars: '#b36b12',
    crawlText: '#ffb347',
    labelText: '#120800',
    mapStyle: 'classic',
    base(f) {
      f.gradient(0, 0, W, H, [[0, '#0d0700'], [0.5, '#140b02'], [1, '#0a0500']]);
    },
    animate(f, t) {
      // Scan lines, and a soft bright band rolling down the screen.
      const band = ((t / 18) % (H + 200)) - 100;
      f.gradient(0, band - 60, W, 120, [[0, '#ffb34700'], [0.5, '#ffb3470d'], [1, '#ffb34700']]);
    },
    after(f) {
      for (let y = 0; y < H; y += 3) f.rect(0, y, W, 1, '#00000038');
    },
    header(f) {
      f.rect(0, 94, W, 2, '#ffb34799');
      f.rect(0, 98, W, 1, '#ffb34744');
    },
    panel(f, x, y, w, h) {
      f.rect(x, y, w, h, '#ffb3470a');
      f.rect(x, y, w, 2, '#ffb347aa');
      f.rect(x, y + h - 2, w, 2, '#ffb347aa');
      f.rect(x, y, 2, h, '#ffb347aa');
      f.rect(x + w - 2, y, 2, h, '#ffb347aa');
    },
    crawl(f, y, h) {
      f.rect(0, y, W, h, '#140b02');
      f.rect(0, y, W, 2, '#ffb347aa');
    },
    label(f, x, y, w, h, alert) {
      f.rect(x, y + 2, w, h - 2, alert ? '#ff6a3d' : '#ffb347');
    },
  },

  ocean: {
    id: 'ocean',
    name: 'Deep Ocean',
    blurb: 'Sunbeams and bubbles drifting up through deep blue water.',
    font: 'sans',
    shadow: '#00142888',
    text: '#eafcff',
    dim: '#9fd8e6',
    heading: '#6ff0e0',
    title: '#ffffff',
    accent: '#3fe0c5',
    hi: '#ffc078',
    lo: '#74e0ff',
    good: '#63e6be',
    warn: '#ffd43b',
    bad: '#ff6b6b',
    chart: '#6ff0e0',
    bars: '#1c7ed6',
    crawlText: '#eafcff',
    labelText: '#00222b',
    rounded: 18,
    base(f) {
      f.gradient(0, 0, W, H, [[0, '#0f6d8c'], [0.45, '#0a3f66'], [1, '#04162e']]);
      // Light shafts from the surface.
      for (let i = 0; i < 6; i++) {
        const x = 120 + i * 210 + hash(i) * 60;
        f.polygon([[x, 0], [x + 70, 0], [x + 230, H], [x + 120, H]], '#ffffff0a');
      }
    },
    animate(f, t) {
      for (let i = 0; i < 26; i++) {
        const speed = 18 + hash(i) * 30;
        const y = H - ((hash(i + 40) * H + (t / 1000) * speed) % (H + 40)) + 20;
        const x = hash(i + 7) * W + Math.sin(t / 900 + i) * 8;
        const r = 2 + hash(i + 3) * 5;
        f.ring(x, y, r, 1.4, '#cff8ff66');
      }
    },
    header(f) {
      f.gradient(0, 0, W, 96, [[0, '#0b5574dd'], [1, '#0b557400']]);
      f.rect(0, 94, W, 2, '#6ff0e066');
    },
    panel(f, x, y, w, h) {
      f.roundRect(x, y, w, h, 18, '#03263fcc');
      f.roundRect(x, y, w, 3, 2, '#6ff0e077');
    },
    crawl(f, y, h) {
      f.rect(0, y, W, h, '#021a30ee');
      f.rect(0, y, W, 2, '#6ff0e066');
    },
    label(f, x, y, w, h, alert) {
      f.rect(x, y + 2, w, h - 2, alert ? '#ff6b6b' : '#3fe0c5');
    },
  },

  winter: {
    id: 'winter',
    name: 'Snow Day',
    blurb: 'Frosty blues and whites with snow drifting down.',
    font: 'sans',
    shadow: null,
    text: '#13315c',
    dim: '#4d6a92',
    heading: '#1c63c8',
    headerText: '#ffffff',
    headerDim: '#dbe9ff',
    title: '#ffffff',
    accent: '#4dabf7',
    hi: '#d9480f',
    lo: '#1c7ed6',
    good: '#2b8a3e',
    warn: '#e67700',
    bad: '#c92a2a',
    chart: '#1c7ed6',
    bars: '#74c0fc',
    crawlText: '#ffffff',
    labelText: '#ffffff',
    rounded: 20,
    base(f) {
      f.gradient(0, 0, W, H, [[0, '#7fb2e5'], [0.6, '#c3dcf5'], [1, '#eef6ff']]);
      // Snowy hills.
      f.sdf(0, 560, W, H, (x, y) => y - (618 + Math.sin(x / 210 + 1) * 18), '#ffffff');
      f.sdf(0, 600, W, H, (x, y) => y - (648 + Math.sin(x / 140) * 10), '#e3efff');
    },
    animate(f, t) {
      for (let i = 0; i < 70; i++) {
        const speed = 30 + hash(i) * 50;
        const y = ((hash(i + 50) * H + (t / 1000) * speed) % (H + 20)) - 10;
        const x = (hash(i + 9) * W + Math.sin(t / 1300 + i) * 20 + W) % W;
        const r = 1.5 + hash(i + 2) * 2.5;
        f.circle(x, y, r, '#ffffffdd');
      }
    },
    header(f) {
      f.roundRect(16, 12, W - 32, 80, 22, '#1c63c8');
      f.roundRect(16, 12, W - 32, 72, 22, '#3b82e0');
    },
    panel(f, x, y, w, h) {
      f.roundRect(x + 3, y + 5, w, h, 20, '#13315c22');
      f.roundRect(x, y, w, h, 20, '#fffffff2');
    },
    crawl(f, y, h) {
      f.roundRect(16, y + 6, W - 32, h - 12, (h - 12) / 2, '#1c63c8');
    },
    label(f, x, y, w, h, alert) {
      f.roundRect(x, y + 6, w, h - 12, (h - 12) / 2, alert ? '#c92a2a' : '#13315c');
    },
  },

  sunrise: {
    id: 'sunrise',
    name: 'Sunrise',
    blurb: 'Soft peach and coral morning colours, bright and easy to read.',
    font: 'sans',
    shadow: null,
    text: '#3d1f2b',
    dim: '#7a5361',
    heading: '#d9480f',
    headerText: '#ffffff',
    headerDim: '#fff3e0',
    title: '#ffffff',
    accent: '#ff6b6b',
    hi: '#e8590c',
    lo: '#5f3dc4',
    good: '#2b8a3e',
    warn: '#e67700',
    bad: '#c92a2a',
    chart: '#f76707',
    bars: '#ffa8a8',
    crawlText: '#ffffff',
    labelText: '#ffffff',
    rounded: 22,
    base(f) {
      f.gradient(0, 0, W, H, [[0, '#ff9a8b'], [0.45, '#ffc3a0'], [1, '#ffe8cc']]);
      f.circle(W - 180, H - 60, 150, '#fff3bf88');
      f.circle(W - 180, H - 60, 110, '#ffe066aa');
    },
    header(f) {
      f.gradient(0, 0, W, 96, [[0, '#e8590c'], [1, '#f76707']], true);
      f.rect(0, 96, W, 3, '#fff3bf');
    },
    panel(f, x, y, w, h) {
      f.roundRect(x + 3, y + 5, w, h, 22, '#3d1f2b1c');
      f.roundRect(x, y, w, h, 22, '#fffaf5f2');
    },
    crawl(f, y, h) {
      f.rect(0, y, W, h, '#5f3dc4');
    },
    label(f, x, y, w, h, alert) {
      f.rect(x, y, w, h, alert ? '#c92a2a' : '#e8590c');
    },
  },

  bluesky: {
    id: 'bluesky',
    name: 'Blue Skies 90s',
    blurb: 'Deep blue cloudy skies, big bold capitals and a two-tone title tab, like a late-90s cable forecast.',
    font: 'sans',
    caps: true,
    shadow: '#06123d',
    text: '#f4f4f4',
    dim: '#d6def5',
    heading: '#f2c94c',
    title: '#ffffff',
    accent: '#f2c94c',
    hi: '#ffd166',
    lo: '#9fd3ff',
    good: '#7be07b',
    warn: '#ffd166',
    bad: '#ff6b5b',
    chart: '#f2c94c',
    bars: '#7fb2ff',
    crawlText: '#ffffff',
    labelText: '#0b1d5c',
    mapStyle: 'classic',
    legendX: 470,
    base(f) {
      f.gradient(0, 0, W, H, [[0, '#1d3f9c'], [0.5, '#1a3a94'], [1, '#2a52b8']]);
      // Soft clouds: lots of faint puffs.
      for (let i = 0; i < 160; i++) {
        const x = hash(i) * (W + 200) - 100;
        const y = hash(i + 300) * (H + 100) - 50;
        const r = 40 + hash(i + 600) * 120;
        f.circle(x, y, r, [255, 255, 255, 0.035 + hash(i + 900) * 0.05]);
      }
    },
    animate(f, t) {
      // A few clouds drifting slowly.
      for (let i = 0; i < 6; i++) {
        const x = ((hash(i + 40) * (W + 600) + (t / 1000) * (6 + i)) % (W + 600)) - 300;
        const y = 80 + hash(i + 50) * 560;
        f.circle(x, y, 140 + hash(i + 60) * 80, '#ffffff0d');
      }
    },
    header() {},
    drawHeader(f, { title, clock, T }) {
      // A two-tone title tab: the first word on blue, the rest on silver.
      const words = String(title).toLowerCase().split(' ');
      const first = words[0];
      const rest = words.slice(1).join(' ');
      const a = f.measure(first, { font: 'sans', size: 54 }) + 36;
      const b = rest ? f.measure(rest, { font: 'sans', size: 54 }) + 40 : 0;
      f.rect(40, 18, 4, 70, '#c9d3ee');
      f.gradient(44, 18, a, 70, [[0, '#2d58c8'], [1, '#183a9a']]);
      if (b) f.gradient(44 + a, 18, b, 70, [[0, '#e9edf6'], [1, '#b9c3d8']]);
      f.rect(40, 88, a + b + 4, 3, '#c9d3ee');
      T(first, 62, 72, { size: 54, color: '#ffffff', shadow: '#0b1d5c' });
      if (rest) T(rest, 44 + a + 18, 72, { size: 54, color: '#3b3f4a', shadow: null });
      T(clock.date.toUpperCase(), 1000, 82, { size: 22, align: 'right', color: '#ffffff' });
      T(clock.time, W - 40, 82, { size: 22, align: 'right', color: '#ffffff' });
    },
    panel(f, x, y, w, h) {
      f.rect(x - 2, y - 2, w + 4, h + 4, '#0b1d5c99');
      f.gradient(x, y, w, h, [[0, '#2448b4e6'], [1, '#183a9ae6']]);
      f.rect(x, y, w, 3, '#7ea0ff');
      f.rect(x, y + h - 2, w, 2, '#0b1d5c');
    },
    crawl(f, y, h) {
      f.gradient(0, y, W, h, [[0, '#183a9aee'], [1, '#0f2a78ee']]);
      f.rect(0, y, W, 3, '#c9d3ee');
    },
    label(f, x, y, w, h, alert) {
      f.gradient(x, y + 3, w, h - 3, alert ? [[0, '#ff6b5b'], [1, '#b3261e']] : [[0, '#f5f7fb'], [1, '#c3cbe0']]);
    },
  },

  clearday: {
    id: 'clearday',
    name: 'Clear Day 2000s',
    blurb: 'A bright sky with sunbeams, frosted glass panels and a time-and-temperature ticker, like a mid-2000s cable forecast.',
    font: 'sans',
    caps: true,
    shadow: null,
    text: '#121821',
    dim: '#2c3a4d',
    heading: '#121821',
    headerText: '#ffffff',
    headerDim: '#eef3fb',
    title: '#eef0f4',
    accent: '#1f5fbf',
    hi: '#b4380f',
    lo: '#1d5fb8',
    good: '#1f7a35',
    warn: '#9a6400',
    bad: '#b3261e',
    chart: '#1f5fbf',
    bars: '#5b8fd8',
    crawlText: '#f2f6ff',
    crawlClockTemp: '#dfe8ff',
    labelText: '#dfe8ff',
    base(f) {
      f.gradient(0, 0, W, H, [[0, '#4f7fbf'], [0.45, '#8fb2dc'], [1, '#d5e2f1']]);
      // The sun in the top corner and its rays.
      for (let i = 0; i < 7; i++) {
        const a = 1.95 + i * 0.13;
        f.polygon([[W - 60, -40], [W - 60 + Math.cos(a) * 1500, -40 + Math.sin(a) * 1500], [W - 60 + Math.cos(a + 0.05) * 1500, -40 + Math.sin(a + 0.05) * 1500]], '#ffffff12');
      }
      f.circle(W - 60, -40, 170, '#ffffff22');
      f.circle(W - 60, -40, 100, '#ffffff55');
      // Thin high clouds.
      for (let i = 0; i < 40; i++) {
        const x = hash(i + 70) * W;
        const y = 380 + hash(i + 170) * 300;
        f.circle(x, y, 60 + hash(i + 270) * 90, '#ffffff14');
      }
    },
    header() {},
    drawHeader(f, { title, clock, T }) {
      T(title.replace(/^Current Conditions$/, 'Now'), 64, 82, { size: 54, color: '#eef0f4', shadow: '#2c4a7a66' });
      T(clock.date.toUpperCase(), W - 44, 72, { size: 22, align: 'right', color: '#ffffff', spacing: 2 });
    },
    panel(f, x, y, w, h) {
      f.rect(x, y, w, h, '#ffffffa8');
      f.gradient(x, y, w, 36, [[0, '#ffffffd0'], [1, '#ffffff90']]);
      f.rect(x, y + 36, w, 2, '#ffffffee');
    },
    crawl(f, y, h) {
      f.gradient(0, y, W, h, [[0, '#0a2a7a'], [1, '#021448']]);
      f.rect(0, y, W, 3, '#4f9bff');
      f.rect(0, y + h - 4, W, 4, '#1d5fd8');
    },
    label(f, x, y, w, h, alert) {
      f.gradient(x, y + 3, w, h - 7, alert ? [[0, '#e53935'], [1, '#8e1b18']] : [[0, '#0f3a9a'], [1, '#08236b']]);
      f.rect(x + w - 3, y + 3, 3, h - 7, '#4f9bff');
    },
    crawlClock(f, x, y, w, h) {
      f.gradient(x, y + 3, w, h - 7, [[0, '#0f3a9a'], [1, '#062063']]);
      f.rect(x, y + 3, 3, h - 7, '#4f9bff');
      f.rect(x + 128, y + 12, 2, h - 24, '#4f9bff88');
    },
  },

  teletext: {
    id: 'teletext',
    name: 'Teletext',
    blurb: 'Blocky colours on a black screen, like the text pages on an old TV.',
    font: 'mono',
    caps: true,
    shadow: null,
    text: '#ffffff',
    dim: '#00ffff',
    heading: '#ffff00',
    headerText: '#ffffff',
    title: '#ffff00',
    accent: '#ffff00',
    hi: '#ff5050',
    lo: '#00ffff',
    good: '#00ff00',
    warn: '#ffff00',
    bad: '#ff3030',
    chart: '#ffff00',
    bars: '#0050ff',
    crawlText: '#ffffff',
    labelText: '#000000',
    mapStyle: 'classic',
    base(f) {
      f.clear('#000000');
    },
    header() {},
    drawHeader(f, { title, clock, T }) {
      T('P101', 40, 34, { size: 22, color: '#ffffff' });
      T('WEATHER SCOUT', 170, 34, { size: 22, color: '#00ff00' });
      T(`${clock.date.toUpperCase()}  ${clock.time}`, W - 40, 34, { size: 22, align: 'right', color: '#ffff00' });
      f.rect(0, 46, W, 52, '#0000ff');
      f.rect(0, 46, 26, 52, '#ff0000');
      T(String(title).toUpperCase(), 56, 86, { size: 33, color: '#ffff00' });
    },
    panel(f, x, y, w, h) {
      f.rect(x, y, w, 6, '#0000ff');
      f.rect(x, y + h - 6, w, 6, '#0000ff');
    },
    crawl(f, y, h) {
      f.rect(0, y, W, h, '#000000');
      f.rect(0, y, W, 6, '#ff00ff');
    },
    label(f, x, y, w, h, alert) {
      f.rect(x, y + 6, w, h - 6, alert ? '#ff0000' : '#00ffff');
    },
  },

  vhs: {
    id: 'vhs',
    name: 'VHS Tape',
    blurb: 'The bright blue screen, white letters and wobbly tracking lines of a VCR.',
    font: 'mono',
    shadow: '#00000099',
    text: '#ffffff',
    dim: '#c9d6ff',
    heading: '#ffffff',
    title: '#ffffff',
    accent: '#ffffff',
    hi: '#ffe066',
    lo: '#9fe8ff',
    good: '#7dff9a',
    warn: '#ffe066',
    bad: '#ff7b7b',
    chart: '#ffffff',
    bars: '#7fa8ff',
    crawlText: '#ffffff',
    labelText: '#0018a8',
    mapStyle: 'classic',
    base(f) {
      f.gradient(0, 0, W, H, [[0, '#0624b8'], [1, '#021a96']]);
    },
    animate(f, t) {
      // A tracking band rolling up the screen now and then.
      const cycle = 9000;
      const k = (t % cycle) / cycle;
      if (k < 0.25) {
        const y = H - (k / 0.25) * (H + 80);
        for (let i = 0; i < 6; i++) f.rect(0, y + i * 7 + Math.sin(t / 40 + i) * 3, W, 2, '#ffffff1c');
      }
    },
    after(f, t) {
      // Fine noise lines.
      for (let i = 0; i < 14; i++) {
        const y = (hash(i + Math.floor(t / 120)) * H) | 0;
        f.rect(hash(i + 7 + Math.floor(t / 120)) * W, y, 40 + hash(i + 3) * 160, 1, '#ffffff22');
      }
    },
    header() {},
    drawHeader(f, { title, clock, T }) {
      f.polygon([[44, 22], [44, 52], [70, 37]], '#ffffff');
      T('PLAY', 84, 50, { size: 33, color: '#ffffff' });
      T(clock.time.replace(/:\d\d (AM|PM)$/, '$1'), W - 40, 50, { size: 33, align: 'right' });
      T(String(title).toUpperCase(), 44, 96, { size: 33, color: '#ffffff' });
      T(clock.date.toUpperCase(), W - 40, 96, { size: 22, align: 'right', color: '#c9d6ff' });
    },
    panel(f, x, y, w, h) {
      f.rect(x, y, w, h, '#00000026');
      f.rect(x, y, w, 2, '#ffffffaa');
      f.rect(x, y + h - 2, w, 2, '#ffffffaa');
      f.rect(x, y, 2, h, '#ffffffaa');
      f.rect(x + w - 2, y, 2, h, '#ffffffaa');
    },
    crawl(f, y, h) {
      f.rect(0, y, W, h, '#00148a');
      f.rect(0, y, W, 2, '#ffffffaa');
    },
    label(f, x, y, w, h, alert) {
      f.rect(x, y + 2, w, h - 2, alert ? '#ff7b7b' : '#ffffff');
    },
  },

  groovy: {
    id: 'groovy',
    name: 'Groovy 70s',
    blurb: 'Warm orange, brown and mustard stripes with rounded panels, straight out of the 1970s.',
    font: 'sans',
    shadow: null,
    text: '#3b2314',
    dim: '#7a5235',
    heading: '#c2491d',
    headerText: '#fff4dc',
    headerDim: '#ffe2b0',
    title: '#fff4dc',
    accent: '#e8862a',
    hi: '#c2491d',
    lo: '#2f6f73',
    good: '#4f7d1e',
    warn: '#b97a00',
    bad: '#b3261e',
    chart: '#c2491d',
    bars: '#e8a33a',
    crawlText: '#fff4dc',
    labelText: '#3b2314',
    rounded: 30,
    mapStyle: 'classic',
    base(f) {
      f.rect(0, 0, W, H, '#f6e7c8');
      // Wavy stripes across the bottom.
      const bands = ['#e8a33a', '#e8862a', '#c2491d', '#7a3b1c'];
      bands.forEach((c, i) => f.sdf(0, 500, W, H, (x, y) => (590 + i * 26 + Math.sin(x / 160) * 22) - y, c));
    },
    header(f) {
      const bands = ['#7a3b1c', '#c2491d', '#e8862a', '#e8a33a'];
      bands.forEach((c, i) => f.rect(0, i * 26, W, 26, c));
      f.rect(0, 104, W, 4, '#3b2314');
    },
    panel(f, x, y, w, h) {
      f.roundRect(x - 4, y - 4, w + 8, h + 8, 32, '#7a3b1c');
      f.roundRect(x, y, w, h, 28, '#fff4dc');
    },
    crawl(f, y, h) {
      f.roundRect(10, y + 6, W - 20, h - 12, (h - 12) / 2, '#3b2314');
    },
    label(f, x, y, w, h, alert) {
      f.roundRect(x + 10, y + 6, w - 10, h - 12, (h - 12) / 2, alert ? '#ff6b5b' : '#e8a33a');
    },
  },

  arcade: {
    id: 'arcade',
    name: 'Arcade',
    blurb: 'Neon pixel borders and a starfield, like an 8-bit game screen.',
    font: 'mono',
    shadow: null,
    text: '#ffffff',
    dim: '#00e5ff',
    heading: '#ffde00',
    title: '#ffde00',
    headerText: '#ffffff',
    accent: '#ff2bd6',
    hi: '#ff6b3d',
    lo: '#00e5ff',
    good: '#39ff14',
    warn: '#ffde00',
    bad: '#ff2b4e',
    chart: '#39ff14',
    bars: '#ff2bd6',
    crawlText: '#39ff14',
    labelText: '#000000',
    mapStyle: 'classic',
    base(f) {
      f.clear('#05010f');
    },
    animate(f, t) {
      // Stars streaming past.
      for (let i = 0; i < 80; i++) {
        const speed = 20 + hash(i) * 120;
        const x = W - ((hash(i + 11) * W + (t / 1000) * speed) % W);
        const y = (hash(i + 21) * H) | 0;
        const c = speed > 100 ? '#ffffff' : speed > 60 ? '#9fb4ff' : '#4b5a9a';
        f.rect(x | 0, y, speed > 100 ? 4 : 2, 2, c);
      }
    },
    header(f) {
      for (let x = 0; x < W; x += 16) f.rect(x, 96, 8, 6, (x / 16) % 2 ? '#ff2bd6' : '#00e5ff');
    },
    panel(f, x, y, w, h) {
      f.rect(x, y, w, h, '#05010fdd');
      const px = 6;
      f.rect(x, y, w, px, '#ff2bd6');
      f.rect(x, y + h - px, w, px, '#ff2bd6');
      f.rect(x, y, px, h, '#ff2bd6');
      f.rect(x + w - px, y, px, h, '#ff2bd6');
      f.rect(x + px, y + px, w - px * 2, 2, '#00e5ff');
    },
    crawl(f, y, h) {
      f.rect(0, y, W, h, '#05010f');
      for (let x = 0; x < W; x += 16) f.rect(x, y, 8, 4, (x / 16) % 2 ? '#ff2bd6' : '#00e5ff');
    },
    label(f, x, y, w, h, alert) {
      f.rect(x, y + 4, w, h - 4, alert ? '#ff2b4e' : '#ffde00');
    },
  },

  christmas: {
    id: 'christmas',
    name: "Rocky's Christmas",
    blurb: 'Snow falling on a starry Christmas night, twinkly lights, candy-cane stripes and Rocky in his Santa hat.',
    font: 'sans',
    shadow: null,
    // Rocky wears his Christmas outfit on this channel (web/public/rocky/rocky-christmas.png).
    rocky: 'christmas',
    text: '#2b1413',
    dim: '#7a5148',
    heading: '#c8102e',
    headerText: '#ffffff',
    headerDim: '#ffe7a8',
    title: '#ffffff',
    accent: '#1e8a4c',
    hi: '#d62839',
    lo: '#1c7ed6',
    good: '#1e8a4c',
    warn: '#d98a00',
    bad: '#c8102e',
    chart: '#c8102e',
    bars: '#2f9e44',
    crawlText: '#ffffff',
    labelText: '#ffffff',
    rounded: 22,
    base(f) {
      // A starry Christmas night over snowy hills with little pine trees.
      f.gradient(0, 0, W, H, [[0, '#08122e'], [0.55, '#1a2a5e'], [1, '#33427e']]);
      for (let i = 0; i < 110; i++) {
        const r = hash(i + 400) < 0.12 ? 2 : 1;
        f.circle(hash(i + 200) * W, 100 + hash(i + 300) * 440, r, [255, 255, 240, 120 + hash(i + 500) * 120]);
      }
      f.circle(1150, 170, 38, '#fff6d8');
      f.circle(1166, 160, 34, '#1b2b5f');
      f.sdf(0, 520, W, H, (x, y) => y - (590 + Math.sin(x / 190 + 1) * 20), '#f4f8ff');
      for (let i = 0; i < 9; i++) {
        const x = 40 + i * 150 + hash(i + 60) * 60;
        const g = 588 + Math.sin(x / 190 + 1) * 20;
        const h = 60 + hash(i + 70) * 40;
        f.rect(x - 5, g - 10, 10, 14, '#5b3a22');
        f.polygon([[x, g - h], [x - h * 0.38, g - 6], [x + h * 0.38, g - 6]], '#16603a');
        f.polygon([[x, g - h], [x - h * 0.2, g - h * 0.5], [x + h * 0.2, g - h * 0.5]], '#ffffffcc');
      }
      f.sdf(0, 600, W, H, (x, y) => y - (632 + Math.sin(x / 130) * 10), '#ffffff');
    },
    animate(f, t) {
      // Big soft snowflakes drifting down.
      for (let i = 0; i < 80; i++) {
        const speed = 24 + hash(i) * 46;
        const y = ((hash(i + 50) * H + (t / 1000) * speed) % (H + 20)) - 10;
        const x = (hash(i + 9) * W + Math.sin(t / 1400 + i) * 24 + W) % W;
        f.circle(x, y, 1.6 + hash(i + 2) * 2.8, '#ffffffdd');
      }
    },
    header(f, t) {
      // A red banner with white trim and a string of twinkling lights along the bottom.
      f.roundRect(16, 10, W - 32, 84, 24, '#9e0c22');
      f.roundRect(16, 10, W - 32, 76, 24, '#d62839');
      f.rect(40, 86, W - 80, 3, '#ffffff66');
      christmasLights(f, t, 93);
    },
    panel(f, x, y, w, h) {
      f.roundRect(x + 3, y + 6, w, h, 22, '#00000040');
      f.roundRect(x - 4, y - 4, w + 8, h + 8, 24, '#1e8a4c');
      f.roundRect(x, y, w, h, 20, '#fffdf8');
      // A candy-cane stripe along the top edge.
      f.clip(x + 20, y, w - 40, 8);
      for (let sx = x + 20 - 16; sx < x + w; sx += 32) f.polygon([[sx, y + 8], [sx + 16, y + 8], [sx + 24, y], [sx + 8, y]], '#e63946');
      f.unclip();
    },
    crawl(f, y, h) {
      f.rect(0, y, W, h, '#0f5132');
      // Candy-cane stripe on top.
      for (let x = -12; x < W; x += 24) f.polygon([[x, y + 8], [x + 12, y + 8], [x + 20, y], [x + 8, y]], '#e63946');
      f.rect(0, y, W, 1, '#ffffff');
    },
    label(f, x, y, w, h, alert) {
      f.rect(x, y + 8, w, h - 8, alert ? '#ff2b2b' : '#c8102e');
      if (!alert) for (let i = 0; i < 3; i++) f.circle(x + 18, y + 22 + i * 16, 3, '#ffffffaa');
    },
    after(f, t, { rocky } = {}) {
      // Rocky in his Santa hat waves from the banner on every page.
      if (!rocky) return;
      const h = 98;
      const w = (rocky.width / rocky.height) * h;
      const bob = Math.sin(t / 420) * 2;
      f.image(rocky, 884, 2 + bob, w, h);
    },
  },
};

export const THEME_IDS = Object.keys(THEMES);
export const themeFor = (id) => THEMES[id] || THEMES.retro;
