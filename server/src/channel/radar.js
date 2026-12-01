// The channel's Local Radar page: the last half hour of NEXRAD reflectivity
// around the home location (the same national mosaic the rain timer reads),
// a dark street map underneath, storm cell tracks, lightning and the SPC risk.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawn } from 'node:child_process';
import { MOSAIC, cropPng, blockGrid, inCoverage } from '../radarcast.js';
import { decodePng } from './png.js';
import { estimateMotion } from '../../../shared/radarcast.js';
import { MAP_AREA } from '../../../shared/channel/maps.js';

const MIN = 60_000;
const BLOCK = 4; // 0.02° cells, about 1.4 miles
const HALF_LAT = 1.3; // about 90 miles north and south
export const RADAR_FRAMES = 6; // 30 minutes, one mosaic every 5

/** The mosaic pixel window around a place, and the lat/lon box it covers. */
export function radarWindow({ lat, lon }) {
  // Wide enough for the full-width retro radar; the close-up radar shows the middle.
  const halfLon = Math.min(4.8, (HALF_LAT * (MAP_AREA.w / MAP_AREA.h)) / Math.cos((lat * Math.PI) / 180));
  const px = (deg) => Math.round(deg / MOSAIC.res);
  const cols = Math.round((MOSAIC.east - MOSAIC.west) / MOSAIC.res);
  const rows = Math.round((MOSAIC.north - MOSAIC.south) / MOSAIC.res);
  const snap = (v, up) => (up ? Math.ceil(v / BLOCK) : Math.floor(v / BLOCK)) * BLOCK;
  const x0 = Math.max(0, snap(px(lon - halfLon - MOSAIC.west), false));
  const x1 = Math.min(cols, snap(px(lon + halfLon - MOSAIC.west), true));
  const y0 = Math.max(0, snap(px(MOSAIC.north - (lat + HALF_LAT)), false));
  const y1 = Math.min(rows, snap(px(MOSAIC.north - (lat - HALF_LAT)), true));
  const box = {
    west: MOSAIC.west + x0 * MOSAIC.res,
    east: MOSAIC.west + x1 * MOSAIC.res,
    north: MOSAIC.north - y0 * MOSAIC.res,
    south: MOSAIC.north - y1 * MOSAIC.res,
  };
  return { win: { x0, x1, y0, y1 }, box };
}

/**
 * dBZ grid to one byte a cell (0 = nothing, else dBZ - 4, 5 dBZ and up), run
 * length coded as [count, value] pairs, since most of a radar map is empty.
 */
export function encodeGrid(grid) {
  const n = grid.w * grid.h;
  const out = [];
  let prev = -1;
  let run = 0;
  for (let i = 0; i < n; i++) {
    const v = grid.data[i];
    const b = Number.isFinite(v) && v >= 5 ? Math.min(255, Math.round(v) - 4) : 0;
    if (b === prev && run < 255) run++;
    else {
      if (run) out.push(run, prev);
      prev = b;
      run = 1;
    }
  }
  if (run) out.push(run, prev);
  return Buffer.from(out).toString('base64');
}

/** The radar window for a place, snapped to a quarter degree so nearby places share it. */
export const radarFor = (place) => radarWindow({ lat: Math.round(place.lat * 4) / 4, lon: Math.round(place.lon * 4) / 4 });

/** The radar loop for the channel, or null outside the lower 48 or when the mosaic can't be reached. */
export async function radarLoop(nowcast, place, { frames = RADAR_FRAMES } = {}) {
  if (!inCoverage(place)) return null;
  const { win, box } = radarFor(place);
  const latest = await nowcast.latest();
  const times = Array.from({ length: frames }, (_, i) => latest - (frames - 1 - i) * 5 * MIN);
  const grids = await Promise.all(times.map(async (t) => {
    try {
      const key = `chradar:${t}:${win.x0},${win.y0},${win.x1},${win.y1}`;
      return await nowcast.cache.wrap(key, 40 * MIN, async () => blockGrid(await cropPng(await nowcast.png(t), win), BLOCK));
    } catch {
      return null;
    }
  }));
  const ok = times.map((t, i) => [t, grids[i]]).filter(([, g]) => g);
  if (!ok.length) return null;
  const { w, h } = ok[0][1];
  // Which way the rain is sliding (cells a minute), from the frames 10 minutes apart, for Future Radar.
  let motion = null;
  if (ok.length >= 3) {
    const [ta, a] = ok[ok.length - 3];
    const [tb, b] = ok[ok.length - 1];
    const m = estimateMotion(a, b);
    const mins = (tb - ta) / MIN;
    if (m && mins > 0) motion = { dx: Math.round((m.dx / mins) * 1000) / 1000, dy: Math.round((m.dy / mins) * 1000) / 1000 };
  }
  return {
    box,
    w,
    h,
    motion,
    frames: ok.map(([t, g]) => ({ time: new Date(t).toISOString(), cells: encodeGrid(g) })),
    source: 'NEXRAD mosaic via Iowa Environmental Mesonet',
    credit: BASEMAP_CREDIT,
  };
}

// ---- the street map underneath ----------------------------------------------------
const ARCGIS = 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas';
export const BASEMAP_LAYERS = [
  `${ARCGIS}/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}`,
  `${ARCGIS}/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}`,
];
export const BASEMAP_CREDIT = 'Map: Esri, HERE, Garmin, OpenStreetMap';
const TILE = 256;

const tileX = (lon, z) => ((lon + 180) / 360) * 2 ** z;
const tileY = (lat, z) => {
  const r = (lat * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z;
};

/** Decode a map tile (PNG or JPEG) to RGBA. PNGs are read here; anything else goes through FFmpeg. */
export async function decodeTile(buf, ffmpeg = 'ffmpeg') {
  if (buf.subarray(0, 4).toString('hex') === '89504e47') {
    try {
      return decodePng(buf);
    } catch { /* a PNG kind we don't read: let FFmpeg try */ }
  }
  return new Promise((resolve, reject) => {
    const p = spawn(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-i', 'pipe:0', '-f', 'rawvideo', '-pix_fmt', 'rgba', 'pipe:1'], { stdio: ['pipe', 'pipe', 'ignore'] });
    const parts = [];
    p.stdout.on('data', (d) => parts.push(d));
    p.on('error', reject);
    p.on('close', (code) => {
      const data = Buffer.concat(parts);
      if (code !== 0 || data.length !== TILE * TILE * 4) return reject(new Error('Could not decode a map tile'));
      resolve({ width: TILE, height: TILE, data: new Uint8ClampedArray(data.buffer, data.byteOffset, data.length) });
    });
    p.stdin.on('error', () => {});
    p.stdin.end(buf);
  });
}

/**
 * A map picture covering `box` (lat/lon, drawn plate carrée like the radar grid)
 * at width x height, made from web map tiles. Saved under cacheDir so it is only
 * downloaded once.
 */
export async function buildBasemap(box, width, height, { fetchImpl, ffmpeg = 'ffmpeg', cacheDir, log, zoom } = {}) {
  const key = `${box.west.toFixed(3)}_${box.south.toFixed(3)}_${box.east.toFixed(3)}_${box.north.toFixed(3)}_${width}x${height}`;
  const file = cacheDir ? path.join(cacheDir, `basemap-${key}.rgba.gz`) : null;
  if (file && fs.existsSync(file)) {
    const raw = zlib.gunzipSync(fs.readFileSync(file));
    if (raw.length === width * height * 4) return { width, height, data: new Uint8ClampedArray(raw.buffer, raw.byteOffset, raw.length) };
  }
  // Pick a zoom where one tile pixel is about one output pixel.
  const z = zoom ?? Math.max(5, Math.min(11, Math.round(Math.log2((360 * width) / ((box.east - box.west) * TILE)))));
  const tx0 = Math.floor(tileX(box.west, z));
  const tx1 = Math.floor(tileX(box.east, z));
  const ty0 = Math.floor(tileY(box.north, z));
  const ty1 = Math.floor(tileY(box.south, z));
  if ((tx1 - tx0 + 1) * (ty1 - ty0 + 1) > 64) throw new Error('Map area too large');
  const tiles = new Map();
  const jobs = [];
  for (let l = 0; l < BASEMAP_LAYERS.length; l++) {
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        jobs.push((async () => {
          const url = BASEMAP_LAYERS[l].replace('{z}', z).replace('{x}', tx).replace('{y}', ty);
          const res = await fetchImpl(url, { signal: AbortSignal.timeout(15000), headers: { 'user-agent': 'WeatherScout (self-hosted weather app)' } });
          if (!res.ok) throw new Error(`Map tile ${res.status}`);
          tiles.set(`${l}:${tx}:${ty}`, await decodeTile(Buffer.from(await res.arrayBuffer()), ffmpeg));
        })().catch((err) => {
          // The base layer is needed; the labels are a bonus.
          if (l === 0) throw err;
          log?.warn({ err: err.message }, 'channel: map labels missing');
        }));
      }
    }
  }
  await Promise.all(jobs);
  const out = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    const lat = box.north - ((y + 0.5) / height) * (box.north - box.south);
    const fy = tileY(lat, z);
    const ty = Math.floor(fy);
    const py = Math.min(TILE - 1, Math.floor((fy - ty) * TILE));
    for (let x = 0; x < width; x++) {
      const lon = box.west + ((x + 0.5) / width) * (box.east - box.west);
      const fx = tileX(lon, z);
      const tx = Math.floor(fx);
      const px = Math.min(TILE - 1, Math.floor((fx - tx) * TILE));
      const o = (y * width + x) * 4;
      let r = 0;
      let g = 0;
      let b = 0;
      for (let l = 0; l < BASEMAP_LAYERS.length; l++) {
        const t = tiles.get(`${l}:${tx}:${ty}`);
        if (!t) continue;
        const i = (py * TILE + px) * 4;
        const a = t.data[i + 3] / 255;
        r = t.data[i] * a + r * (1 - a);
        g = t.data[i + 1] * a + g * (1 - a);
        b = t.data[i + 2] * a + b * (1 - a);
      }
      out[o] = r;
      out[o + 1] = g;
      out[o + 2] = b;
      out[o + 3] = 255;
    }
  }
  if (file) {
    try {
      fs.mkdirSync(cacheDir, { recursive: true });
      fs.writeFileSync(file, zlib.gzipSync(Buffer.from(out.buffer)));
    } catch (err) {
      log?.warn({ err: err.message }, 'channel: could not save the map');
    }
  }
  return { width, height, data: out };
}
