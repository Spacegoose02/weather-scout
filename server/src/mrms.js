// Hail swaths and rotation tracks from NOAA's MRMS (Multi-Radar Multi-Sensor),
// the same products RadarScope and the NWS use after a storm. Free, no key:
//  - MESH (Maximum Estimated Size of Hail), the largest hail the radars saw
//    over the last 24 hours or 60 minutes, in millimetres.
//  - Rotation tracks (low-level azimuthal shear, 0-2 km), the strongest spin
//    over the last 24 hours or 60 minutes: where a mesocyclone or tornado went.
//  - Precipitation flag, the radars' own call on what is falling right now
//    (rain, snow or rain with hail), drawn over the composite reflectivity so
//    the radar shows snow in blues and rain in greens (the "winter radar").
// MRMS publishes these as GRIB2 on a 0.01° CONUS grid every 2 minutes. This
// module reads that GRIB2 (PNG or simple packing), keeps a max-pooled ~3 km
// grid in memory, and serves a coloured map overlay and "did hail hit here?".
import zlib from 'node:zlib';
import { UpstreamError } from './cache.js';

export const MRMS_BASE = 'https://mrms.ncep.noaa.gov/data/2D';
const MIN = 60_000;

export const MRMS_PRODUCTS = {
  hail24: { dir: 'MESH_Max_1440min', name: 'Hail swaths, 24 hours', kind: 'hail', hours: 24 },
  hail1: { dir: 'MESH_Max_60min', name: 'Hail swaths, last hour', kind: 'hail', hours: 1 },
  // MRMS stores azimuthal shear in units of 0.001 s⁻¹; `scale` turns it into s⁻¹.
  rotation24: { dir: 'RotationTrack1440min', name: 'Rotation tracks, 24 hours', kind: 'rotation', hours: 24, scale: 0.001 },
  rotation1: { dir: 'RotationTrack60min', name: 'Rotation tracks, last hour', kind: 'rotation', hours: 1, scale: 0.001 },
  ptype: { dir: 'PrecipFlag', name: 'Rain and snow on radar', kind: 'ptype', hours: 0 },
  // Right now, not a swath: the hail size each storm is making this scan (mm).
  hailNow: { dir: 'MESH', name: 'Hail size now', kind: 'hail', hours: 0 },
  // How high the storm clouds reach: the 18 dBZ echo top, km above sea level.
  tops: { dir: 'EchoTop_18', name: 'Storm-top height', kind: 'tops', hours: 0 },
  // Rain (melted snow) in the last hour, radar only (mm).
  rain1h: { dir: 'RadarOnly_QPE_01H', name: 'Rain in the last hour', kind: 'rain', hours: 1 },
};
// Read alongside the precipitation flag to shade it light to heavy. Not a map layer of its own.
export const REFLECTIVITY_DIR = 'MergedReflectivityQCComposite';
const dirUrl = (dir) => `${MRMS_BASE}/${dir}/MRMS_${dir}.latest.grib2.gz`;
export const mrmsUrl = (p) => dirUrl(MRMS_PRODUCTS[p]?.dir || p);

// ---------------------------------------------------------------------------
// GRIB2

// GRIB2 signed numbers are sign-and-magnitude, not two's complement.
const sint32 = (b, o) => {
  const v = b.readUInt32BE(o);
  return v & 0x80000000 ? -(v & 0x7fffffff) : v;
};
const sint16 = (b, o) => {
  const v = b.readUInt16BE(o);
  return v & 0x8000 ? -(v & 0x7fff) : v;
};

const paeth = (a, b, c) => {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
};

// Greyscale PNG (8 or 16 bit; or RGB/RGBA 8-bit read as 24/32-bit integers, as
// GRIB2 template 5.41 allows) -> calls row(y, getter) per row of integers.
export function readPngRows(buf, onRow) {
  if (buf.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') throw new Error('GRIB2 data is not a PNG');
  let i = 8;
  let width = 0;
  let height = 0;
  let depth = 0;
  let color = 0;
  const idat = [];
  while (i + 8 <= buf.length) {
    const len = buf.readUInt32BE(i);
    const type = buf.toString('ascii', i + 4, i + 8);
    const body = buf.subarray(i + 8, i + 8 + len);
    if (type === 'IHDR') {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      depth = body[8];
      color = body[9];
    } else if (type === 'IDAT') idat.push(body);
    else if (type === 'IEND') break;
    i += 12 + len;
  }
  const channels = { 0: 1, 2: 3, 6: 4 }[color];
  if (!channels || (depth !== 8 && depth !== 16) || (color !== 0 && depth !== 8)) throw new Error(`PNG type ${color}/${depth} is not supported`);
  const bpp = channels * (depth / 8); // bytes per pixel
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * bpp;
  let prev = new Uint8Array(stride);
  let cur = new Uint8Array(stride);
  const vals = new Uint32Array(width);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? cur[x - bpp] : 0;
      const b = prev[x];
      const c = x >= bpp ? prev[x - bpp] : 0;
      const v = line[x];
      cur[x] = filter === 0 ? v : filter === 1 ? v + a : filter === 2 ? v + b : filter === 3 ? v + ((a + b) >> 1) : v + paeth(a, b, c);
    }
    for (let x = 0; x < width; x++) {
      let n = 0;
      for (let k = 0; k < bpp; k++) n = n * 256 + cur[x * bpp + k];
      vals[x] = n;
    }
    onRow(y, vals, width);
    [prev, cur] = [cur, prev];
  }
  return { width, height };
}

/**
 * Reads the first field of a GRIB2 message on a regular lat/lon grid and
 * max-pools it by `pool` cells in each direction. Values at or below 0 (MRMS
 * uses -1 and -3 for "no coverage" and "missing") count as nothing. `map`
 * turns each value into the number to pool first (category codes become ranks).
 * Returns { cols, rows, north, west, dLat, dLon, values: Float32Array, validTime }.
 */
export function decodeGrib2(buf, { pool = 3, map = null } = {}) {
  if (buf.toString('ascii', 0, 4) !== 'GRIB' || buf[7] !== 2) throw new Error('Not a GRIB2 message');
  let o = 16;
  let grid = null;
  let pack = null;
  let validTime = null;
  let data = null;
  while (o + 5 <= buf.length) {
    if (buf.toString('ascii', o, o + 4) === '7777') break;
    const len = buf.readUInt32BE(o);
    const num = buf[o + 4];
    const s = buf.subarray(o, o + len);
    if (num === 1) {
      validTime = Date.UTC(s.readUInt16BE(12), s[14] - 1, s[15], s[16], s[17], s[18]);
    } else if (num === 3) {
      const tmpl = s.readUInt16BE(12);
      if (tmpl !== 0) throw new Error(`Grid template 3.${tmpl} is not supported`);
      grid = {
        ni: s.readUInt32BE(30), nj: s.readUInt32BE(34),
        la1: sint32(s, 46) / 1e6, lo1: sint32(s, 50) / 1e6, la2: sint32(s, 55) / 1e6, lo2: sint32(s, 59) / 1e6,
        di: s.readUInt32BE(63) / 1e6, dj: s.readUInt32BE(67) / 1e6, scan: s[71],
      };
    } else if (num === 5) {
      pack = { tmpl: s.readUInt16BE(9), r: s.readFloatBE(11), e: sint16(s, 15), d: sint16(s, 17), bits: s[19] };
    } else if (num === 7) {
      data = s.subarray(5);
      break; // first field only
    }
    o += len;
  }
  if (!grid || !pack || !data) throw new Error('GRIB2 message is missing its grid or data');
  const { ni, nj } = grid;
  const cols = Math.ceil(ni / pool);
  const rows = Math.ceil(nj / pool);
  const values = new Float32Array(cols * rows);
  const scale = 2 ** pack.e;
  const dec = 10 ** pack.d;
  const northFirst = !(grid.scan & 0x40); // bit 2: rows go south to north
  const put = (y, getVal) => {
    const r = Math.floor((northFirst ? y : nj - 1 - y) / pool);
    const base = r * cols;
    for (let x = 0; x < ni; x++) {
      const v = map ? map(getVal(x)) : getVal(x);
      if (!(v > 0)) continue;
      const k = base + Math.floor(x / pool);
      if (v > values[k]) values[k] = v;
    }
  };
  if (pack.tmpl === 41) {
    readPngRows(data, (y, ints) => put(y, (x) => (pack.r + ints[x] * scale) / dec));
  } else if (pack.tmpl === 0) {
    if (pack.bits === 0) {
      // Constant field: every value is the reference value.
      const v = map ? map(pack.r / dec) : pack.r / dec;
      if (v > 0) values.fill(v);
    } else {
      let bit = 0;
      const read = () => {
        let n = 0;
        for (let k = 0; k < pack.bits; k++, bit++) n = n * 2 + ((data[bit >> 3] >> (7 - (bit & 7))) & 1);
        return n;
      };
      const row = new Float64Array(ni);
      for (let y = 0; y < nj; y++) {
        for (let x = 0; x < ni; x++) row[x] = (pack.r + read() * scale) / dec;
        put(y, (x) => row[x]);
      }
    }
  } else {
    throw new Error(`GRIB2 packing 5.${pack.tmpl} is not supported`);
  }
  // Edges, not cell centres: the first row's centre is half a cell below the top.
  const north = Math.max(grid.la1, grid.la2) + grid.dj / 2;
  const west = (grid.lo1 > 180 ? grid.lo1 - 360 : grid.lo1) - grid.di / 2;
  return { cols, rows, north, west, dLat: grid.dj * pool, dLon: grid.di * pool, values, validTime, pool };
}

// Largest value within `miles` of a place.
export function maxNear(g, { lat, lon }, miles = 2) {
  const rLat = miles / 69;
  const rLon = miles / (69 * Math.cos(lat * Math.PI / 180));
  const r0 = Math.max(0, Math.floor((g.north - (lat + rLat)) / g.dLat));
  const r1 = Math.min(g.rows - 1, Math.floor((g.north - (lat - rLat)) / g.dLat));
  const c0 = Math.max(0, Math.floor((lon - rLon - g.west) / g.dLon));
  const c1 = Math.min(g.cols - 1, Math.floor((lon + rLon - g.west) / g.dLon));
  let best = 0;
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) best = Math.max(best, g.values[r * g.cols + c]);
  return best;
}

// Largest value anywhere in a box, and where.
export function maxIn(g, { north, south, east, west }) {
  let best = { value: 0, lat: null, lon: null };
  const r0 = Math.max(0, Math.floor((g.north - north) / g.dLat));
  const r1 = Math.min(g.rows - 1, Math.floor((g.north - south) / g.dLat));
  const c0 = Math.max(0, Math.floor((west - g.west) / g.dLon));
  const c1 = Math.min(g.cols - 1, Math.floor((east - g.west) / g.dLon));
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      const v = g.values[r * g.cols + c];
      if (v > best.value) best = { value: v, lat: g.north - (r + 0.5) * g.dLat, lon: g.west + (c + 0.5) * g.dLon };
    }
  }
  return best;
}

// ---------------------------------------------------------------------------
// Colours and words

// Hail size (inches) with the everyday object NWS spotters use.
export const HAIL_SIZES = [
  [0.25, 'pea'], [0.5, 'marble'], [0.75, 'penny'], [0.88, 'nickel'], [1, 'quarter'], [1.25, 'half dollar'],
  [1.5, 'ping pong ball'], [1.75, 'golf ball'], [2, 'hen egg'], [2.5, 'tennis ball'], [2.75, 'baseball'],
  [3, 'teacup'], [4, 'softball'],
];
export function hailWord(inches) {
  let w = null;
  for (const [size, word] of HAIL_SIZES) if (inches >= size - 0.04) w = word;
  return w;
}

// Colour stops: [value, [r, g, b, a]]. Hail in mm, rotation in s⁻¹.
export const HAIL_COLORS = [
  [6.35, [0, 200, 120, 170]], [12.7, [120, 220, 0, 190]], [19.05, [255, 230, 0, 200]], [25.4, [255, 150, 0, 215]],
  [38.1, [255, 40, 0, 225]], [50.8, [200, 0, 90, 235]], [63.5, [150, 0, 200, 240]], [76.2, [255, 255, 255, 250]],
];
export const ROTATION_COLORS = [
  [0.003, [120, 120, 120, 120]], [0.005, [180, 180, 60, 170]], [0.008, [255, 200, 0, 200]],
  [0.011, [255, 110, 0, 220]], [0.014, [230, 0, 0, 235]], [0.018, [200, 0, 200, 245]],
];
// Echo tops in km; labelled in thousands of feet, the way pilots and the NWS say them.
export const TOPS_COLORS = [
  [3, [150, 150, 170, 110]], [6, [90, 170, 230, 160]], [9, [40, 200, 120, 190]], [10.7, [240, 220, 0, 210]],
  [12.2, [255, 140, 0, 225]], [13.7, [230, 20, 20, 235]], [15.2, [200, 0, 200, 245]], [16.8, [255, 255, 255, 250]],
];
// Hourly rain in mm; labelled in inches.
export const RAIN_COLORS = [
  [0.25, [170, 220, 255, 120]], [2.54, [80, 170, 250, 170]], [6.35, [30, 110, 230, 200]], [12.7, [20, 190, 90, 215]],
  [25.4, [250, 220, 0, 230]], [38.1, [255, 130, 0, 240]], [50.8, [230, 0, 0, 245]], [76.2, [200, 0, 200, 250]],
];
const STOPS = { hail: HAIL_COLORS, rotation: ROTATION_COLORS, tops: TOPS_COLORS, rain: RAIN_COLORS };
const rgbaCss = (c) => `rgba(${c[0]},${c[1]},${c[2]},${(c[3] / 255).toFixed(2)})`;
export const legendFor = (kind) => {
  if (kind === 'hail') return HAIL_COLORS.map(([v, c]) => ({ label: `${Number((v / 25.4).toFixed(2))}″`, word: hailWord(v / 25.4), color: rgbaCss(c) }));
  if (kind === 'tops') return TOPS_COLORS.map(([v, c]) => ({ label: `${Math.round((v * 3.28084))}k ft`, value: v, color: rgbaCss(c) }));
  if (kind === 'rain') return RAIN_COLORS.map(([v, c]) => ({ label: `${Number((v / 25.4).toFixed(2))}″`, value: v, color: rgbaCss(c) }));
  return ROTATION_COLORS.map(([v, c], i) => ({ label: ['faint', 'weak', 'moderate', 'strong', 'very strong', 'violent'][i], value: v, color: rgbaCss(c) }));
};

function colorOf(stops, v) {
  let c = null;
  for (const [min, rgba] of stops) if (v >= min) c = rgba;
  return c;
}

// RGBA -> PNG (no filtering; the overlay is mostly transparent, so it deflates well).
const CRC = new Int32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}
function chunk(type, body) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(body.length);
  const tb = Buffer.concat([Buffer.from(type, 'ascii'), body]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(tb));
  return Buffer.concat([len, tb, crc]);
}
export function encodePng(width, height, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    Buffer.from(rgba.buffer, rgba.byteOffset + y * width * 4, width * 4).copy(raw, y * (width * 4 + 1) + 1);
  }
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 6 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// The grid as a coloured overlay in Web Mercator rows, so a plain Leaflet
// imageOverlay over gridBounds() lines up with the map at every latitude.
// `colorAt(k)` gives the RGBA for grid cell k, or null for clear.
const mercY = (lat) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
function mercatorPng(g, colorAt) {
  const b = gridBounds(g);
  const yN = mercY(b.north);
  const yS = mercY(b.south);
  const width = g.cols;
  // Same pixel size at the middle latitude as the source grid.
  const height = Math.round(g.rows * ((yN - yS) / ((b.north - b.south) * Math.PI / 180)) * Math.cos(((b.north + b.south) / 2) * Math.PI / 180));
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const my = yN - ((y + 0.5) / height) * (yN - yS);
    const lat = (2 * Math.atan(Math.exp(my)) - Math.PI / 2) * 180 / Math.PI;
    const r = Math.min(g.rows - 1, Math.max(0, Math.floor((g.north - lat) / g.dLat)));
    for (let c = 0; c < width; c++) {
      const col = colorAt(r * g.cols + c);
      if (col) rgba.set(col, (y * width + c) * 4);
    }
  }
  return encodePng(width, height, rgba);
}

export function overlayPng(g, kind) {
  const stops = STOPS[kind] || ROTATION_COLORS;
  return mercatorPng(g, (k) => {
    const v = g.values[k];
    return v > 0 ? colorOf(stops, v) : null;
  });
}

// ---------------------------------------------------------------------------
// Rain or snow, from the radars

// MRMS PrecipFlag codes -> what is falling. 0 is "no precipitation" and
// negative values are "no coverage". Codes 1, 6, 10, 91 and 96 are kinds of
// rain (warm, convective, cold, and two tropical mixes); 3 is snow; 7 is rain
// mixed with hail. MRMS has no freezing rain or sleet code: the model fills
// those in on the map.
export const PRECIP_FLAG_TYPE = { 1: 'rain', 3: 'snow', 6: 'rain', 7: 'hail', 10: 'rain', 91: 'rain', 96: 'rain' };
// Pooling keeps the "biggest" type in a block: hail over snow over rain.
export const RADAR_PTYPE_RANK = { rain: 1, snow: 2, hail: 3 };
export const RADAR_PTYPE_FROM_RANK = [null, 'rain', 'snow', 'hail'];
export const precipFlagRank = (v) => RADAR_PTYPE_RANK[PRECIP_FLAG_TYPE[Math.round(v)]] || 0;

// Colours by reflectivity (dBZ): rain in greens to reds, snow in blues to
// white, hail in pink to white. The radar's usual rain colours, but snow
// reads as snow at a glance.
export const RADAR_PTYPE_COLORS = {
  rain: [[0, [150, 230, 150, 150]], [15, [80, 200, 80, 185]], [25, [20, 150, 20, 210]], [35, [250, 225, 0, 225]], [45, [255, 140, 0, 235]], [50, [230, 0, 0, 240]], [60, [200, 0, 200, 245]]],
  snow: [[0, [185, 215, 255, 160]], [12, [120, 175, 250, 195]], [20, [50, 120, 235, 220]], [28, [25, 60, 190, 240]], [36, [235, 240, 255, 250]]],
  hail: [[0, [255, 90, 200, 235]], [55, [255, 255, 255, 250]]],
};
const RADAR_PTYPE_LABELS = { rain: 'Rain', snow: 'Snow', hail: 'Rain with hail' };
const css = (c) => `rgba(${c[0]},${c[1]},${c[2]},${(c[3] / 255).toFixed(2)})`;
export const radarPtypeLegend = () => Object.entries(RADAR_PTYPE_COLORS).map(([type, stops]) => ({
  type, label: RADAR_PTYPE_LABELS[type], colors: stops.map(([, c]) => css(c)),
}));

// Overlay from the pooled type ranks and (when it lines up) the pooled reflectivity.
export function ptypeOverlayPng(types, dbz) {
  const aligned = dbz && dbz.cols === types.cols && dbz.rows === types.rows;
  return mercatorPng(types, (k) => {
    const t = RADAR_PTYPE_FROM_RANK[types.values[k]];
    if (!t) return null;
    return colorOf(RADAR_PTYPE_COLORS[t], aligned ? dbz.values[k] : 0);
  });
}

// How many grid cells of each type are in a box (for "snow and rain in view").
export function radarPtypeCounts(types, { north, south, east, west }) {
  const out = { rain: 0, snow: 0, hail: 0 };
  const r0 = Math.max(0, Math.floor((types.north - north) / types.dLat));
  const r1 = Math.min(types.rows - 1, Math.floor((types.north - south) / types.dLat));
  const c0 = Math.max(0, Math.floor((west - types.west) / types.dLon));
  const c1 = Math.min(types.cols - 1, Math.floor((east - types.west) / types.dLon));
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      const t = RADAR_PTYPE_FROM_RANK[types.values[r * types.cols + c]];
      if (t) out[t]++;
    }
  }
  return out;
}

export const gridBounds = (g) => ({ north: g.north, south: g.north - g.rows * g.dLat, west: g.west, east: g.west + g.cols * g.dLon });

// "Hail up to about 1 inch (quarter size) within 2 miles in the last 24 hours."
export function hailText(mm, miles, hours) {
  if (!(mm >= 6.35)) return `No hail on the radar within ${miles} miles in the last ${hours === 1 ? 'hour' : `${hours} hours`}.`;
  const inches = mm / 25.4;
  const w = hailWord(inches);
  const size = String(Number(inches.toFixed(inches < 1 ? 2 : 1)));
  return `Hail up to about ${size} inch${inches >= 1.05 ? 'es' : ''}${w ? ` (${w} size)` : ''} within ${miles} miles in the last ${hours === 1 ? 'hour' : `${hours} hours`}, from radar.`;
}

export function rotationText(v, miles, hours) {
  if (!(v >= 0.005)) return `No strong rotation tracked within ${miles} miles in the last ${hours === 1 ? 'hour' : `${hours} hours`}.`;
  const level = v >= 0.014 ? 'very strong' : v >= 0.011 ? 'strong' : v >= 0.008 ? 'moderate' : 'weak';
  return `A ${level} rotation track passed within ${miles} miles in the last ${hours === 1 ? 'hour' : `${hours} hours`}. Rotation is not proof of a tornado: check NWS storm reports.`;
}

// ---------------------------------------------------------------------------

export class Mrms {
  constructor({ fetchImpl = fetch, cache, log = console }) {
    Object.assign(this, { fetchImpl, cache, log });
  }

  async download(dir, opts) {
    const res = await this.fetchImpl(dirUrl(dir), { signal: AbortSignal.timeout(30_000) });
    if (!res.ok) throw new UpstreamError('MRMS', res.status);
    let buf = Buffer.from(await res.arrayBuffer());
    if (buf[0] === 0x1f && buf[1] === 0x8b) buf = zlib.gunzipSync(buf);
    return decodeGrib2(buf, { pool: 3, ...opts });
  }

  // The decoded grid for a product, refreshed every 4 minutes, served stale up to 30.
  // For ptype, `g` holds the rain/snow/hail ranks and `dbz` the reflectivity.
  grid(product) {
    if (!MRMS_PRODUCTS[product]) throw Object.assign(new Error('Unknown product'), { statusCode: 404 });
    return this.cache.wrapStale(`mrms:${product}`, 4 * MIN, 30 * MIN, async () => {
      const kind = MRMS_PRODUCTS[product].kind;
      if (kind === 'ptype') {
        const [types, dbz] = await Promise.allSettled([
          this.download(MRMS_PRODUCTS.ptype.dir, { map: precipFlagRank }),
          this.download(REFLECTIVITY_DIR),
        ]);
        if (types.status === 'rejected') throw types.reason;
        // Without reflectivity the types still draw, in their lightest shade.
        if (dbz.status === 'rejected') this.log.warn?.({ err: dbz.reason?.message }, 'MRMS reflectivity unavailable; rain/snow drawn without shading');
        const shade = dbz.status === 'fulfilled' ? dbz.value : null;
        return { g: types.value, dbz: shade, png: ptypeOverlayPng(types.value, shade), at: Date.now() };
      }
      const { dir, scale } = MRMS_PRODUCTS[product];
      const g = await this.download(dir, scale ? { map: (v) => v * scale } : {});
      return { g, png: overlayPng(g, kind), at: Date.now() };
    });
  }

  async info(product, box = null) {
    const { g } = await this.grid(product);
    const p = MRMS_PRODUCTS[product];
    const out = {
      id: product, name: p.name, kind: p.kind, hours: p.hours, bounds: gridBounds(g),
      validTime: g.validTime ? new Date(g.validTime).toISOString() : null,
      image: `/api/mrms/${product}/overlay.png`, legend: p.kind === 'ptype' ? radarPtypeLegend() : legendFor(p.kind),
      source: 'NOAA MRMS (Multi-Radar Multi-Sensor)',
    };
    if (p.kind === 'ptype' && box) out.counts = radarPtypeCounts(g, box);
    return out;
  }

  async png(product) {
    return (await this.grid(product)).png;
  }

  // What the radars say about one storm: the biggest hail and strongest spin
  // within `miles` in the last hour, and what is falling there now. Each part
  // is left out when its feed can't be reached.
  async stormNear(l, { miles = 6 } = {}) {
    const [hail, rot, ptype] = await Promise.allSettled([this.grid('hail1'), this.grid('rotation1'), this.grid('ptype')]);
    const out = {};
    if (hail.status === 'fulfilled') {
      const mm = maxNear(hail.value.g, l, miles);
      out.hail = { mm: Math.round(mm * 10) / 10, inches: Math.round((mm / 25.4) * 100) / 100, word: mm >= 6.35 ? hailWord(mm / 25.4) : null };
    }
    if (rot.status === 'fulfilled') out.rotation = Math.round(maxNear(rot.value.g, l, miles) * 10000) / 10000;
    if (ptype.status === 'fulfilled') out.falling = RADAR_PTYPE_FROM_RANK[maxNear(ptype.value.g, l, miles)] || null;
    return out;
  }

  // Did hail fall or a rotation track pass near a place?
  async near(l, { miles = 2 } = {}) {
    const out = { miles, source: 'NOAA MRMS (Multi-Radar Multi-Sensor)' };
    const [hail, rot] = await Promise.allSettled([this.grid('hail24'), this.grid('rotation24')]);
    if (hail.status === 'fulfilled') {
      const mm = maxNear(hail.value.g, l, miles);
      out.hail = { mm: Math.round(mm * 10) / 10, inches: Math.round((mm / 25.4) * 100) / 100, word: mm >= 6.35 ? hailWord(mm / 25.4) : null, text: hailText(mm, miles, 24), validTime: hail.value.g.validTime ? new Date(hail.value.g.validTime).toISOString() : null };
    }
    if (rot.status === 'fulfilled') {
      const v = maxNear(rot.value.g, l, miles);
      out.rotation = { value: Math.round(v * 10000) / 10000, text: rotationText(v, miles, 24) };
    }
    if (!out.hail && !out.rotation) throw new UpstreamError('MRMS', 502, 'MRMS could not be reached');
    out.inCoverage = l.lat > 20 && l.lat < 55 && l.lon > -130 && l.lon < -60;
    return out;
  }
}

export function registerMrms(app, { mrms, latLonSchema, loc }) {
  app.get('/api/mrms/:product/info', async (req) => {
    // Optional view box, for counts of rain and snow in view on the ptype layer.
    const q = req.query || {};
    const [south, west, north, east] = ['south', 'west', 'north', 'east'].map((k) => Number(q[k]));
    const box = [south, west, north, east].every(Number.isFinite) ? { south, west, north, east } : null;
    return mrms.info(req.params.product, box);
  });
  app.get('/api/mrms/:product/overlay.png', async (req, reply) => {
    const png = await mrms.png(req.params.product);
    return reply.type('image/png').header('cache-control', 'public, max-age=120').send(png);
  });
  app.get('/api/mrms/near', { schema: latLonSchema }, async (req) => mrms.near(loc(req.query)));
}
