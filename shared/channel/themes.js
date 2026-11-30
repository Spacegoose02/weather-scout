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
};

export const THEME_IDS = Object.keys(THEMES);
export const themeFor = (id) => THEMES[id] || THEMES.retro;
