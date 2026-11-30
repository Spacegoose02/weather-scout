// Weather pictures for the channel, drawn from simple shapes so they scale to
// any size and match every theme. The kinds are the app's own icon names
// (server/src/weathercodes.js): clear, partly-cloudy, cloudy, fog, drizzle,
// rain, sleet, snow, thunder.

import { Frame } from './raster.js';

const SUN = '#ffc93c';
const SUN_EDGE = '#ff9d1c';
const MOON = '#f2efd8';

function sun(f, cx, cy, r) {
  const rays = 8;
  for (let i = 0; i < rays; i++) {
    const a = (i / rays) * Math.PI * 2 + Math.PI / 8;
    f.line(cx + Math.cos(a) * r * 1.3, cy + Math.sin(a) * r * 1.3, cx + Math.cos(a) * r * 1.75, cy + Math.sin(a) * r * 1.75, Math.max(2, r * 0.22), SUN);
  }
  f.circle(cx, cy, r, SUN_EDGE);
  f.circle(cx, cy, r * 0.86, (x, y) => (y < cy - r * 0.2 ? '#ffe27a' : SUN));
}

function moon(f, cx, cy, r) {
  // A crescent: the disc minus a shifted disc.
  const ox = cx + r * 0.55;
  const oy = cy - r * 0.35;
  const d = (x, y) => Math.max(Math.hypot(x - cx, y - cy) - r, -(Math.hypot(x - ox, y - oy) - r * 0.85));
  f.sdf(cx - r - 2, cy - r - 2, cx + r + 2, cy + r + 2, (x, y) => d(x, y) - 1.5, '#9a937a');
  f.sdf(cx - r, cy - r, cx + r, cy + r, d, MOON);
}

function cloud(f, cx, cy, w, { dark = false } = {}) {
  const h = w * 0.55;
  const parts = [
    [cx - w * 0.22, cy + h * 0.05, w * 0.22],
    [cx + w * 0.02, cy - h * 0.22, w * 0.27],
    [cx + w * 0.26, cy + h * 0.02, w * 0.2],
  ];
  const baseY = cy + h * 0.12;
  const left = cx - w * 0.42;
  const right = cx + w * 0.44;
  const bottom = cy + h * 0.42;
  const dist = (x, y, grow = 0) => {
    let d = Infinity;
    for (const [px, py, pr] of parts) d = Math.min(d, Math.hypot(x - px, y - py) - pr - grow);
    // A flat-bottomed body joining the puffs.
    const qx = Math.abs(x - (left + right) / 2) - (right - left) / 2 + h * 0.3;
    const qy = Math.abs(y - (baseY + bottom) / 2) - (bottom - baseY) / 2 + h * 0.0;
    const body = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - h * 0.3 - grow;
    return Math.min(d, body);
  };
  const top = cy - h * 0.22 - w * 0.27;
  const edge = Math.max(1.5, w * 0.035);
  const [hi, lo, rim] = dark ? ['#b8c0cc', '#7c8595', '#4a5160'] : ['#ffffff', '#d5dde8', '#7f8a9c'];
  f.sdf(left - edge * 2, top - edge * 2, right + edge * 2, bottom + edge * 2, (x, y) => dist(x, y, edge), rim);
  f.sdf(left - edge, top - edge, right + edge, bottom + edge, (x, y) => dist(x, y), (x, y) => (y < cy ? hi : lo));
  return { bottom, left, right };
}

function drops(f, cx, top, w, n, color, len, width) {
  for (let i = 0; i < n; i++) {
    const x = cx - w / 2 + (w / (n - 1 || 1)) * i;
    const y = top + (i % 2) * len * 0.45;
    f.line(x + len * 0.18, y, x - len * 0.18, y + len, width, color);
  }
}

function flakes(f, cx, top, w, n, r) {
  for (let i = 0; i < n; i++) {
    const x = cx - w / 2 + (w / (n - 1 || 1)) * i;
    const y = top + r + (i % 2) * r * 1.6;
    for (const [color, grow] of [['#5b8fd0', 2], ['#ffffff', 0]]) {
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI;
        f.line(x - Math.cos(a) * r, y - Math.sin(a) * r, x + Math.cos(a) * r, y + Math.sin(a) * r, Math.max(1.5, r * 0.32) + grow, color);
      }
    }
  }
}

function bolt(f, cx, top, s) {
  const p = [[0.1, 0], [-0.32, 0.55], [-0.02, 0.55], [-0.2, 1.05], [0.35, 0.38], [0.04, 0.38], [0.24, 0]]
    .map(([x, y]) => [cx + x * s, top + y * s]);
  f.polygon(p.map(([x, y]) => [x + s * 0.05, y + s * 0.05]), '#8a5a00');
  f.polygon(p, '#ffd43b');
}

// Each picture is drawn once per kind and size, then copied in.
const sprites = new Map();
/** Draw a weather picture of `kind` centred on (cx, cy), about `size` pixels across. */
export function drawIcon(f, kind, cx, cy, size, { isDay = true } = {}) {
  const s = Math.round(size);
  const key = `${kind}:${s}:${isDay ? 1 : 0}`;
  let sprite = sprites.get(key);
  if (!sprite) {
    const box = Math.ceil(s * 1.25);
    sprite = new Frame(box, box, null, { transparent: true });
    paintIcon(sprite, kind, box / 2, box / 2, s, { isDay });
    if (sprites.size > 300) sprites.clear();
    sprites.set(key, sprite);
  }
  const x = Math.round(cx - sprite.width / 2);
  const y = Math.round(cy - sprite.height / 2);
  f.image(sprite, x, y, sprite.width, sprite.height);
}

function paintIcon(f, kind, cx, cy, size, { isDay = true } = {}) {
  const s = size;
  const sky = (x, y, r) => (isDay ? sun(f, x, y, r) : moon(f, x, y, r * 1.05));
  switch (kind) {
    case 'clear':
      sky(cx, cy, s * 0.26);
      return;
    case 'partly-cloudy':
      sky(cx - s * 0.14, cy - s * 0.12, s * 0.2);
      cloud(f, cx + s * 0.08, cy + s * 0.08, s * 0.72);
      return;
    case 'cloudy':
      cloud(f, cx - s * 0.12, cy - s * 0.1, s * 0.6, { dark: true });
      cloud(f, cx + s * 0.06, cy + s * 0.06, s * 0.8);
      return;
    case 'fog': {
      cloud(f, cx, cy - s * 0.12, s * 0.75, { dark: true });
      for (let i = 0; i < 3; i++) {
        const y = cy + s * (0.16 + i * 0.12);
        const inset = (i % 2) * s * 0.08;
        f.line(cx - s * 0.36 + inset, y, cx + s * 0.36 - inset, y, Math.max(2, s * 0.05), '#c9d1dc');
      }
      return;
    }
    case 'drizzle': {
      const c = cloud(f, cx, cy - s * 0.12, s * 0.8);
      drops(f, cx, c.bottom + s * 0.06, s * 0.42, 4, '#6cc4ff', s * 0.1, Math.max(1.5, s * 0.035));
      return;
    }
    case 'rain': {
      const c = cloud(f, cx, cy - s * 0.14, s * 0.8, { dark: true });
      drops(f, cx, c.bottom + s * 0.05, s * 0.48, 4, '#3fa6ff', s * 0.2, Math.max(2, s * 0.05));
      return;
    }
    case 'sleet': {
      const c = cloud(f, cx, cy - s * 0.14, s * 0.8, { dark: true });
      drops(f, cx - s * 0.12, c.bottom + s * 0.05, s * 0.22, 2, '#3fa6ff', s * 0.18, Math.max(2, s * 0.045));
      flakes(f, cx + s * 0.14, c.bottom + s * 0.04, s * 0.2, 2, s * 0.06);
      return;
    }
    case 'snow': {
      const c = cloud(f, cx, cy - s * 0.14, s * 0.8);
      flakes(f, cx, c.bottom + s * 0.03, s * 0.5, 4, s * 0.065);
      return;
    }
    case 'thunder': {
      const c = cloud(f, cx, cy - s * 0.16, s * 0.82, { dark: true });
      bolt(f, cx, c.bottom - s * 0.08, s * 0.4);
      drops(f, cx - s * 0.26, c.bottom + s * 0.04, s * 0.1, 2, '#3fa6ff', s * 0.14, Math.max(2, s * 0.04));
      return;
    }
    default:
      cloud(f, cx, cy, s * 0.8);
  }
}

/** The moon as it looks tonight: illumination 0..100, waxing lights the right side. */
export function drawMoonPhase(f, cx, cy, r, illumination = 50, waxing = true) {
  const k = Math.max(0, Math.min(1, illumination / 100));
  f.circle(cx, cy, r + 2, '#00000055');
  f.circle(cx, cy, r, '#3a3f4b');
  // The terminator is an ellipse with half-width |1 - 2k| * r.
  const e = (1 - 2 * k) * r;
  f.sdf(cx - r, cy - r, cx + r, cy + r, (x, y) => {
    const dx = (x - cx) * (waxing ? 1 : -1);
    const dy = y - cy;
    const disc = Math.hypot(dx, dy) - r;
    if (disc > 0) return disc;
    const half = Math.sqrt(Math.max(0, r * r - dy * dy));
    const edge = half === 0 ? 0 : (e / r) * half;
    // Lit side is dx > edge (for waxing, the right side).
    return Math.max(disc, edge - dx);
  }, MOON);
}
