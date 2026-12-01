// A tiny software painter for the weather channel. Every frame of the show is
// drawn into a plain RGBA buffer, so the browser page and the server's TV
// stream (frames piped into FFmpeg) show exactly the same picture with no
// canvas library, no headless browser and no native modules.
//
// Shapes are drawn from signed distance functions, which gives smooth edges for
// circles, clouds, bolts and lines with one small routine. Text comes from the
// baked bitmap fonts in fonts.js.
import { FONTS } from './fonts.js';

// ---- colours ------------------------------------------------------------------
const colorCache = new Map();
/** '#rgb', '#rrggbb', '#rrggbbaa' or [r, g, b, a?] to [r, g, b, a(0..1)]. */
export function rgba(c) {
  if (Array.isArray(c)) return c.length === 4 ? c : [c[0], c[1], c[2], 1];
  let v = colorCache.get(c);
  if (v) return v;
  let h = String(c).replace('#', '');
  if (h.length === 3) h = h.split('').map((x) => x + x).join('');
  v = [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), h.length >= 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1];
  colorCache.set(c, v);
  return v;
}
export const mix = (a, b, t) => {
  const x = rgba(a);
  const y = rgba(b);
  return [x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t, x[3] + (y[3] - x[3]) * t];
};
export const withAlpha = (c, a) => {
  const x = rgba(c);
  return [x[0], x[1], x[2], x[3] * a];
};

// ---- fonts ------------------------------------------------------------------
const decoded = new Map();
function b64(s) {
  if (typeof atob === 'function') {
    const bin = atob(s);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  return new Uint8Array(Buffer.from(s, 'base64'));
}
function fontData(f) {
  let d = decoded.get(f);
  if (!d) {
    d = b64(f.data);
    decoded.set(f, d);
  }
  return d;
}
const nibble = (data, i) => ((i & 1) ? data[i >> 1] & 15 : data[i >> 1] >> 4) / 15;

/** The baked size to draw from, and the scale to apply, for a family and a pixel size. */
function pickFont(family, size, text) {
  const fam = FONTS[family] || FONTS.sans;
  const has = (s) => [...text].every((ch) => s.glyphs[ch.codePointAt(0)] || ch === ' ');
  if (fam.pixel) {
    // Whole-number scales only, so the pixels stay square and sharp.
    let best = null;
    for (const s of fam.sizes.filter(has)) {
      const k = Math.max(1, Math.round(size / s.size));
      const err = Math.abs(s.size * k - size);
      if (!best || err < best.err) best = { f: s, scale: k, err };
    }
    return best;
  }
  const usable = fam.sizes.filter((s) => s.size >= size * 0.92 && has(s));
  const f = usable.sort((a, b) => a.size - b.size)[0]
    || fam.sizes.filter((s) => has(s)).sort((a, b) => b.size - a.size)[0]
    || fam.sizes[0];
  return { f, scale: size / f.size };
}

// ---- the frame ----------------------------------------------------------------
export class Frame {
  /** `transparent` frames keep real alpha (for sprites drawn once and reused). */
  constructor(width, height, data, { transparent = false } = {}) {
    this.width = width;
    this.height = height;
    this.data = data || new Uint8ClampedArray(width * height * 4);
    this.transparent = transparent;
    this.clipBox = [0, 0, width, height];
  }

  clip(x, y, w, h) {
    this.clipBox = [Math.max(0, x | 0), Math.max(0, y | 0), Math.min(this.width, Math.ceil(x + w)), Math.min(this.height, Math.ceil(y + h))];
  }

  unclip() {
    this.clipBox = [0, 0, this.width, this.height];
  }

  /** Blend one pixel; a is 0..1 coverage times the colour's own alpha. */
  blend(i, r, g, b, a) {
    const d = this.data;
    if (a >= 1) {
      d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255;
      return;
    }
    if (this.transparent) {
      const da = d[i + 3] / 255;
      const oa = a + da * (1 - a);
      if (oa <= 0) return;
      const kd = (da * (1 - a)) / oa;
      const ks = a / oa;
      d[i] = r * ks + d[i] * kd;
      d[i + 1] = g * ks + d[i + 1] * kd;
      d[i + 2] = b * ks + d[i + 2] * kd;
      d[i + 3] = oa * 255;
      return;
    }
    const k = 1 - a;
    d[i] = r * a + d[i] * k;
    d[i + 1] = g * a + d[i + 1] * k;
    d[i + 2] = b * a + d[i + 2] * k;
    d[i + 3] = 255;
  }

  clear(color) {
    const [r, g, b] = rgba(color);
    const d = this.data;
    for (let i = 0; i < d.length; i += 4) {
      d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255;
    }
  }

  rect(x, y, w, h, color) {
    const [r, g, b, a] = rgba(color);
    if (a <= 0) return;
    const [cx0, cy0, cx1, cy1] = this.clipBox;
    const x0 = Math.max(cx0, Math.round(x));
    const y0 = Math.max(cy0, Math.round(y));
    const x1 = Math.min(cx1, Math.round(x + w));
    const y1 = Math.min(cy1, Math.round(y + h));
    for (let yy = y0; yy < y1; yy++) {
      let i = (yy * this.width + x0) * 4;
      for (let xx = x0; xx < x1; xx++, i += 4) this.blend(i, r, g, b, a);
    }
  }

  /** A rectangle shaded from c1 to c2, top to bottom (or left to right). Extra stops: [[t, colour], ...]. */
  gradient(x, y, w, h, stops, horizontal = false) {
    const list = stops.map(([t, c]) => [t, rgba(c)]);
    const at = (t) => {
      let j = 0;
      while (j < list.length - 2 && t > list[j + 1][0]) j++;
      const [t0, a] = list[j];
      const [t1, b] = list[j + 1];
      const k = t1 > t0 ? Math.min(1, Math.max(0, (t - t0) / (t1 - t0))) : 0;
      return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k, a[3] + (b[3] - a[3]) * k];
    };
    const [cx0, cy0, cx1, cy1] = this.clipBox;
    const x0 = Math.max(cx0, Math.round(x));
    const y0 = Math.max(cy0, Math.round(y));
    const x1 = Math.min(cx1, Math.round(x + w));
    const y1 = Math.min(cy1, Math.round(y + h));
    if (horizontal) {
      const cols = [];
      for (let xx = x0; xx < x1; xx++) cols.push(at((xx - x) / Math.max(1, w - 1)));
      for (let yy = y0; yy < y1; yy++) {
        let i = (yy * this.width + x0) * 4;
        for (let xx = x0; xx < x1; xx++, i += 4) {
          const c = cols[xx - x0];
          this.blend(i, c[0], c[1], c[2], c[3]);
        }
      }
      return;
    }
    for (let yy = y0; yy < y1; yy++) {
      const c = at((yy - y) / Math.max(1, h - 1));
      let i = (yy * this.width + x0) * 4;
      for (let xx = x0; xx < x1; xx++, i += 4) this.blend(i, c[0], c[1], c[2], c[3]);
    }
  }

  /**
   * Fill wherever dist(px, py) < 0 inside the box, with a one-pixel soft edge.
   * `color` may be a function (px, py) => colour for shading.
   */
  sdf(bx0, by0, bx1, by1, dist, color, soft = 1) {
    const [cx0, cy0, cx1, cy1] = this.clipBox;
    const x0 = Math.max(cx0, Math.floor(bx0 - 1));
    const y0 = Math.max(cy0, Math.floor(by0 - 1));
    const x1 = Math.min(cx1, Math.ceil(bx1 + 1));
    const y1 = Math.min(cy1, Math.ceil(by1 + 1));
    const fixed = typeof color === 'function' ? null : rgba(color);
    for (let yy = y0; yy < y1; yy++) {
      let i = (yy * this.width + x0) * 4;
      for (let xx = x0; xx < x1; xx++, i += 4) {
        const d = dist(xx + 0.5, yy + 0.5);
        if (d >= soft * 0.5) continue;
        const cov = d <= -soft * 0.5 ? 1 : 0.5 - d / soft;
        const c = fixed || rgba(color(xx + 0.5, yy + 0.5));
        this.blend(i, c[0], c[1], c[2], c[3] * cov);
      }
    }
  }

  circle(cx, cy, r, color) {
    this.sdf(cx - r, cy - r, cx + r, cy + r, (x, y) => Math.hypot(x - cx, y - cy) - r, color);
  }

  ring(cx, cy, r, width, color) {
    this.sdf(cx - r - width, cy - r - width, cx + r + width, cy + r + width, (x, y) => Math.abs(Math.hypot(x - cx, y - cy) - r) - width / 2, color);
  }

  roundRect(x, y, w, h, r, color) {
    x = Math.round(x);
    y = Math.round(y);
    w = Math.round(w);
    h = Math.round(h);
    r = Math.round(Math.min(r, w / 2, h / 2));
    if (r < 1) return this.rect(x, y, w, h, color);
    // Straight parts are plain fills; only the four corners need smoothing.
    this.rect(x, y + r, w, h - 2 * r, color);
    this.rect(x + r, y, w - 2 * r, r, color);
    this.rect(x + r, y + h - r, w - 2 * r, r, color);
    const corner = (cx, cy, bx, by) => this.sdf(bx, by, bx + r, by + r, (px, py) => {
      if (px < bx || py < by || px > bx + r || py > by + r) return 1;
      return Math.hypot(px - cx, py - cy) - r;
    }, color, 1);
    corner(x + r, y + r, x, y);
    corner(x + w - r, y + r, x + w - r, y);
    corner(x + r, y + h - r, x, y + h - r);
    corner(x + w - r, y + h - r, x + w - r, y + h - r);
  }

  /** A thick line with round ends. */
  line(x0, y0, x1, y1, width, color) {
    const r = width / 2;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len2 = dx * dx + dy * dy || 1;
    this.sdf(Math.min(x0, x1) - r, Math.min(y0, y1) - r, Math.max(x0, x1) + r, Math.max(y0, y1) + r, (px, py) => {
      const t = Math.max(0, Math.min(1, ((px - x0) * dx + (py - y0) * dy) / len2));
      return Math.hypot(px - x0 - dx * t, py - y0 - dy * t) - r;
    }, color);
  }

  /** A filled polygon from [[x, y], ...]. */
  polygon(points, color) {
    const xs = points.map((p) => p[0]);
    const ys = points.map((p) => p[1]);
    this.sdf(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), (px, py) => polygonDistance(points, px, py), color);
  }

  /**
   * Fill shapes made of rings ([[[x, y], ...], ...], even-odd, so holes work)
   * scanline by scanline. Fast for big outlines like states and risk areas.
   */
  fillRings(rings, color) {
    const [r, g, b, a] = rgba(color);
    if (a <= 0 || !rings.length) return;
    const [cx0, cy0, cx1, cy1] = this.clipBox;
    let minY = Infinity;
    let maxY = -Infinity;
    const edges = [];
    for (const ring of rings) {
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [x0, y0] = ring[j];
        const [x1, y1] = ring[i];
        if (y0 === y1) continue;
        edges.push(y0 < y1 ? [y0, y1, x0, (x1 - x0) / (y1 - y0)] : [y1, y0, x1, (x0 - x1) / (y0 - y1)]);
        minY = Math.min(minY, y0, y1);
        maxY = Math.max(maxY, y0, y1);
      }
    }
    const yStart = Math.max(cy0, Math.floor(minY));
    const yEnd = Math.min(cy1, Math.ceil(maxY));
    if (yStart >= yEnd) return;
    // Edges sorted by their top, so each row only looks at the ones it crosses.
    edges.sort((p, q) => p[0] - q[0]);
    const w = cx1 - cx0;
    const cover = new Float32Array(w + 1);
    const xs = [];
    const SUB = 4;
    let first = 0;
    for (let y = yStart; y < yEnd; y++) {
      cover.fill(0);
      while (first < edges.length && edges[first][1] <= y) first++;
      let any = false;
      for (let s = 0; s < SUB; s++) {
        const sy = y + (s + 0.5) / SUB;
        xs.length = 0;
        for (let k = first; k < edges.length && edges[k][0] <= sy; k++) {
          const e = edges[k];
          if (sy >= e[0] && sy < e[1]) xs.push(e[2] + (sy - e[0]) * e[3]);
        }
        if (xs.length < 2) continue;
        xs.sort((p, q) => p - q);
        for (let k = 0; k + 1 < xs.length; k += 2) {
          const xa = Math.max(cx0, xs[k]) - cx0;
          const xb = Math.min(cx1, xs[k + 1]) - cx0;
          if (xb <= xa) continue;
          any = true;
          const ia = Math.floor(xa);
          const ib = Math.floor(xb);
          if (ia === ib) { cover[ia] += (xb - xa) / SUB; continue; }
          cover[ia] += (ia + 1 - xa) / SUB;
          for (let x = ia + 1; x < ib; x++) cover[x] += 1 / SUB;
          if (ib < w) cover[ib] += (xb - ib) / SUB;
        }
      }
      if (!any) continue;
      let i = (y * this.width + cx0) * 4;
      for (let x = 0; x < w; x++, i += 4) {
        const c = cover[x];
        if (c > 0.001) this.blend(i, r, g, b, a * Math.min(1, c));
      }
    }
  }

  /** Draw an RGBA image ({ width, height, data }) scaled into a box, smoothly. */
  image(img, x, y, w, h, alpha = 1) {
    if (!img) return;
    const [cx0, cy0, cx1, cy1] = this.clipBox;
    const x0 = Math.max(cx0, Math.floor(x));
    const y0 = Math.max(cy0, Math.floor(y));
    const x1 = Math.min(cx1, Math.ceil(x + w));
    const y1 = Math.min(cy1, Math.ceil(y + h));
    const sx = img.width / w;
    const sy = img.height / h;
    const src = img.data;
    const iw = img.width;
    if (sx === 1 && sy === 1 && x === Math.round(x) && y === Math.round(y)) {
      // Same size: copy pixel for pixel.
      for (let yy = y0; yy < y1; yy++) {
        let i = (yy * this.width + x0) * 4;
        let j = ((yy - y) * iw + (x0 - x)) * 4;
        for (let xx = x0; xx < x1; xx++, i += 4, j += 4) {
          const a = src[j + 3];
          if (!a) continue;
          if (a === 255 && alpha >= 1) {
            this.data[i] = src[j]; this.data[i + 1] = src[j + 1]; this.data[i + 2] = src[j + 2]; this.data[i + 3] = 255;
          } else this.blend(i, src[j], src[j + 1], src[j + 2], (a / 255) * alpha);
        }
      }
      return;
    }
    // Shrinking a lot: average a small block so it doesn't sparkle.
    const step = Math.max(1, Math.floor(Math.min(sx, sy) / 1.5));
    for (let yy = y0; yy < y1; yy++) {
      const fy = (yy + 0.5 - y) * sy;
      let i = (yy * this.width + x0) * 4;
      for (let xx = x0; xx < x1; xx++, i += 4) {
        const fx = (xx + 0.5 - x) * sx;
        let r = 0;
        let g = 0;
        let b = 0;
        let a = 0;
        let n = 0;
        for (let oy = 0; oy < step; oy++) {
          const py = Math.min(img.height - 1, Math.floor(fy - step / 2 + oy + 0.5));
          if (py < 0) continue;
          for (let ox = 0; ox < step; ox++) {
            const px = Math.min(iw - 1, Math.floor(fx - step / 2 + ox + 0.5));
            if (px < 0) continue;
            const j = (py * iw + px) * 4;
            const pa = src[j + 3] / 255;
            r += src[j] * pa; g += src[j + 1] * pa; b += src[j + 2] * pa; a += pa;
            n++;
          }
        }
        if (!n || a <= 0) continue;
        this.blend(i, r / a, g / a, b / a, (a / n) * alpha);
      }
    }
  }

  // ---- text -------------------------------------------------------------------
  measure(text, { size = 24, font = 'sans', spacing = 0 } = {}) {
    const s = String(text ?? '');
    const { f, scale } = pickFont(font, size, s);
    let w = 0;
    for (const ch of s) {
      const g = f.glyphs[ch.codePointAt(0)] || f.glyphs[63];
      w += g[0] * scale + spacing;
    }
    return Math.max(0, w - (s.length ? spacing : 0));
  }

  /**
   * Draw text. y is the baseline unless `top` is set. align: left | center | right.
   * `shadow` draws a dark copy offset down-right first (the TV look).
   */
  text(text, x, y, opts = {}) {
    const { size = 24, font = 'sans', color = '#fff', align = 'left', top = false, shadow = null, spacing = 0, maxWidth = 0, outline = null } = opts;
    let s = String(text ?? '');
    let sz = size;
    if (maxWidth && this.measure(s, { size: sz, font, spacing }) > maxWidth) {
      // Shrink a little first, then trim with an ellipsis.
      sz = Math.max(size * 0.78, size * (maxWidth / this.measure(s, { size, font, spacing })));
      while (s.length > 1 && this.measure(s, { size: sz, font, spacing }) > maxWidth) s = `${s.slice(0, -2).trimEnd()}…`.replace('……', '…');
    }
    const { f, scale } = pickFont(font, sz, s);
    const w = this.measure(s, { size: sz, font, spacing });
    let px = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
    const base = top ? y + f.ascent * scale : y;
    if (shadow) {
      const off = Math.max(1, Math.round(sz / 14));
      this.#glyphs(s, f, scale, px + off, base + off, rgba(shadow), spacing);
    }
    if (outline) {
      const o = Math.max(1, Math.round(sz / 18));
      for (const [dx, dy] of [[-o, 0], [o, 0], [0, -o], [0, o]]) this.#glyphs(s, f, scale, px + dx, base + dy, rgba(outline), spacing);
    }
    this.#glyphs(s, f, scale, px, base, rgba(color), spacing);
    return w;
  }

  #glyphs(s, f, scale, px, base, [r, g, b, a], spacing) {
    const data = fontData(f);
    const pixel = scale === Math.round(scale);
    const [cx0, cy0, cx1, cy1] = this.clipBox;
    for (const ch of s) {
      const gl = f.glyphs[ch.codePointAt(0)] || f.glyphs[63];
      const [adv, gx, gy, gw, gh, off] = gl;
      if (gw && gh) {
        const ox = px + gx * scale;
        const oy = base + gy * scale;
        const dw = gw * scale;
        const dh = gh * scale;
        const x0 = Math.max(cx0, Math.floor(ox));
        const y0 = Math.max(cy0, Math.floor(oy));
        const x1 = Math.min(cx1, Math.ceil(ox + dw));
        const y1 = Math.min(cy1, Math.ceil(oy + dh));
        for (let yy = y0; yy < y1; yy++) {
          const fy = (yy + 0.5 - oy) / scale - 0.5;
          let i = (yy * this.width + x0) * 4;
          for (let xx = x0; xx < x1; xx++, i += 4) {
            const fx = (xx + 0.5 - ox) / scale - 0.5;
            let cov;
            if (pixel) {
              const sx = Math.round(fx);
              const sy = Math.round(fy);
              cov = sx >= 0 && sy >= 0 && sx < gw && sy < gh ? nibble(data, off + sy * gw + sx) : 0;
            } else {
              // Bilinear sample of the baked alpha.
              const ix = Math.floor(fx);
              const iy = Math.floor(fy);
              const tx = fx - ix;
              const ty = fy - iy;
              const at = (cx, cy) => (cx >= 0 && cy >= 0 && cx < gw && cy < gh ? nibble(data, off + cy * gw + cx) : 0);
              cov = (at(ix, iy) * (1 - tx) + at(ix + 1, iy) * tx) * (1 - ty) + (at(ix, iy + 1) * (1 - tx) + at(ix + 1, iy + 1) * tx) * ty;
            }
            if (cov > 0.01) this.blend(i, r, g, b, a * cov);
          }
        }
      }
      px += adv * scale + spacing;
    }
  }

  /** Break text into lines that fit a width. */
  wrap(text, width, opts = {}) {
    const words = String(text ?? '').split(/\s+/).filter(Boolean);
    const lines = [];
    let line = '';
    for (const w of words) {
      const next = line ? `${line} ${w}` : w;
      if (line && this.measure(next, opts) > width) {
        lines.push(line);
        line = w;
      } else line = next;
    }
    if (line) lines.push(line);
    return lines;
  }
}

/** Signed distance from a point to a polygon (negative inside). */
export function polygonDistance(v, px, py) {
  let d = (px - v[0][0]) ** 2 + (py - v[0][1]) ** 2;
  let s = 1;
  for (let i = 0, j = v.length - 1; i < v.length; j = i, i++) {
    const ex = v[j][0] - v[i][0];
    const ey = v[j][1] - v[i][1];
    const wx = px - v[i][0];
    const wy = py - v[i][1];
    const t = Math.max(0, Math.min(1, (wx * ex + wy * ey) / (ex * ex + ey * ey || 1)));
    const bx = wx - ex * t;
    const by = wy - ey * t;
    d = Math.min(d, bx * bx + by * by);
    const c1 = py >= v[i][1];
    const c2 = py < v[j][1];
    const c3 = ex * wy > ey * wx;
    if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s;
  }
  return s * Math.sqrt(d);
}
