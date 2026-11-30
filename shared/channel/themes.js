// The channel's looks. A theme sets the colours, the font, how a panel is drawn
// and what sits behind everything. All four are Weather Scout's own designs.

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
};

export const THEME_IDS = Object.keys(THEMES);
export const themeFor = (id) => THEMES[id] || THEMES.retro;
