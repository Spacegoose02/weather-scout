// The channel's Local Radar page: the radar loop on a street map, with storm
// cell tracks, lightning, the home marker and a "storms nearby" panel.
import { Frame } from './raster.js';

// Reflectivity (dBZ) to colour: light green drizzle through red and purple downpours.
const SCALE = [
  [5, [70, 140, 170, 0.35]],
  [15, [60, 180, 120, 0.55]],
  [20, [40, 200, 70, 0.75]],
  [30, [20, 150, 40, 0.85]],
  [35, [240, 230, 40, 0.9]],
  [40, [250, 170, 20, 0.92]],
  [45, [240, 80, 20, 0.95]],
  [50, [210, 20, 30, 0.95]],
  [55, [160, 10, 60, 0.95]],
  [60, [200, 40, 200, 0.95]],
  [65, [245, 220, 255, 1]],
];
export function dbzColor(dbz) {
  if (dbz < SCALE[0][0]) return null;
  let c = SCALE[0][1];
  for (const [min, col] of SCALE) if (dbz >= min) c = col;
  return c;
}
export const RADAR_LEGEND = SCALE.map(([, c]) => c);

export const CELL_COLORS = { tornado: '#d62bd6', rotation: '#e0322b', hail: '#f08a24', strong: '#f2c12e', storm: '#5aa9e6' };
export const CELL_WORDS = { tornado: 'Possible tornado', rotation: 'Rotating storm', hail: 'Storm with hail', strong: 'Strong storm', storm: 'Rain or small storm' };

function bytes(b64) {
  if (typeof atob === 'function') {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  return new Uint8Array(Buffer.from(b64, 'base64'));
}

// Each radar frame is painted once at the map's size, then copied in.
const sprites = new Map();
export function radarSprite(radar, frame, width, height) {
  const key = `${frame.time}:${radar.box.west},${radar.box.north}:${width}x${height}`;
  let s = sprites.get(key);
  if (s) return s;
  s = new Frame(width, height, null, { transparent: true });
  const cells = bytes(frame.cells);
  const cw = width / radar.w;
  const ch = height / radar.h;
  const d = s.data;
  for (let gy = 0; gy < radar.h; gy++) {
    const y0 = Math.round(gy * ch);
    const y1 = Math.round((gy + 1) * ch);
    for (let gx = 0; gx < radar.w; gx++) {
      const v = cells[gy * radar.w + gx];
      if (!v) continue;
      const c = dbzColor(v + 4);
      if (!c) continue;
      const x0 = Math.round(gx * cw);
      const x1 = Math.round((gx + 1) * cw);
      for (let y = y0; y < y1; y++) {
        let i = (y * width + x0) * 4;
        for (let x = x0; x < x1; x++, i += 4) {
          d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = c[3] * 255;
        }
      }
    }
  }
  if (sprites.size > 24) sprites.delete(sprites.keys().next().value);
  sprites.set(key, s);
  return s;
}

const R = 3958.8;
const rad = (d) => (d * Math.PI) / 180;
export function miles(a, b) {
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Which radar frame shows at `elapsed` ms into the page: play through, then hold the newest. */
export function frameAt(count, elapsed, stepMs = 550, holdMs = 1800) {
  if (count <= 1) return 0;
  const cycle = count * stepMs + holdMs;
  const at = elapsed % cycle;
  return Math.min(count - 1, Math.floor(at / stepMs));
}

/** Lightning age (minutes) to a colour: fresh strikes are white-hot, older ones fade to red. */
export function strikeColor(age) {
  if (age < 5) return '#fffbe0';
  if (age < 10) return '#ffd43b';
  if (age < 20) return '#ff922b';
  return '#e03131cc';
}

/** Storms nearby, most urgent first: heading here soonest, then the strongest, then the closest. */
export function stormsNearby(cells = []) {
  const rank = { tornado: 4, rotation: 3, hail: 2, strong: 1, storm: 0 };
  return [...cells].sort((a, b) => ((a.eta ?? 999) - (b.eta ?? 999)) || (rank[b.level] - rank[a.level]) || ((a.miles ?? 999) - (b.miles ?? 999)));
}

/** Lightning in the last 30 minutes near home: how many within 10 and 30 miles, and the closest. */
export function lightningNear(strikes = [], home) {
  let closest = null;
  let within10 = 0;
  let within30 = 0;
  for (const [, lat, lon] of strikes) {
    const d = miles(home, { lat, lon });
    if (d <= 10) within10++;
    if (d <= 30) within30++;
    if (closest == null || d < closest) closest = d;
  }
  return { total: strikes.length, within10, within30, closest: closest == null ? null : Math.round(closest) };
}

// The map, one radar frame and the range rings, painted together once per frame.
const layers = new Map();
export function radarLayer(radar, frame, map, width, height, home) {
  const mapId = map ? (map.id ||= Math.random().toString(36).slice(2)) : 'none';
  const key = `${frame.time}:${mapId}:${width}x${height}:${home.lat},${home.lon}`;
  let l = layers.get(key);
  if (l) return l;
  l = new Frame(width, height);
  const { west, east, north, south } = radar.box;
  if (map && map.width === width && map.height === height) l.image(map, 0, 0, width, height);
  else {
    l.rect(0, 0, width, height, '#1c2330');
    for (let lat = Math.ceil(south * 2) / 2; lat <= north; lat += 0.5) l.rect(0, ((north - lat) / (north - south)) * height, width, 1, '#ffffff14');
    for (let lon = Math.ceil(west * 2) / 2; lon <= east; lon += 0.5) l.rect(((lon - west) / (east - west)) * width, 0, 1, height, '#ffffff14');
  }
  l.image(radarSprite(radar, frame, width, height), 0, 0, width, height);
  const hx = ((home.lon - west) / (east - west)) * width;
  const hy = ((north - home.lat) / (north - south)) * height;
  const perMile = height / ((north - south) * 69.05);
  for (const m of [25, 50, 75]) l.ring(hx, hy, m * perMile, 1.5, '#ffffff40');
  if (layers.size > 16) layers.delete(layers.keys().next().value);
  layers.set(key, l);
  return l;
}
