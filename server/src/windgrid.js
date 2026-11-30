// Wind for the animated wind layer: the current 10 m wind on a grid over the
// map view (up to 192 points), from Open-Meteo in one request. Sent as u/v
// components in m/s so the browser can move its particles.
import { fetchJson } from './cache.js';
import { snapBox } from './stormcells.js';
import { ptypeGrid } from '../../shared/stormcells.js';
import { sharedBudget } from './providers/modelmaps.js';

const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
const MIN = 60_000;

export function windGridUrl(grid) {
  const lat = [];
  const lon = [];
  for (const la of grid.lats) for (const lo of grid.lons) { lat.push(la); lon.push(lo); }
  const p = new URLSearchParams({
    latitude: lat.join(','), longitude: lon.join(','), current: 'wind_speed_10m,wind_direction_10m,wind_gusts_10m',
    wind_speed_unit: 'ms', timezone: 'GMT', cell_selection: 'nearest',
  });
  return `${FORECAST_URL}?${p}`;
}

// Meteorological direction is where the wind comes FROM: a north wind (0°) blows south.
export function toUv(speed, dirFrom) {
  if (!Number.isFinite(speed) || !Number.isFinite(dirFrom)) return [0, 0];
  const r = (dirFrom * Math.PI) / 180;
  return [Math.round(-speed * Math.sin(r) * 100) / 100, Math.round(-speed * Math.cos(r) * 100) / 100];
}

export function encodeWind(raw, grid) {
  const pts = Array.isArray(raw) ? raw : [raw];
  if (pts.length !== grid.rows * grid.cols) throw new Error(`Expected ${grid.rows * grid.cols} points, got ${pts.length}`);
  const u = [];
  const v = [];
  let max = 0;
  let maxGust = 0;
  let time = null;
  for (const p of pts) {
    const c = p.current || {};
    time ||= c.time || null;
    const [uu, vv] = toUv(c.wind_speed_10m, c.wind_direction_10m);
    u.push(uu);
    v.push(vv);
    max = Math.max(max, c.wind_speed_10m || 0);
    maxGust = Math.max(maxGust, c.wind_gusts_10m || 0);
  }
  return { u, v, maxMs: Math.round(max * 10) / 10, maxGustMs: Math.round(maxGust * 10) / 10, time: time ? `${time}Z`.replace(/ZZ$/, 'Z') : null };
}

export function registerWindGrid(app, { cache, fetchImpl, boxSchema, budget = sharedBudget }) {
  app.get('/api/wind/grid', { schema: boxSchema }, async (req) => {
    const q = req.query;
    const s = snapBox({ south: q.south, north: q.north, west: Math.max(-180, q.west), east: Math.min(180, q.east) });
    return cache.wrap(`windgrid:${s.south},${s.west},${s.north},${s.east}`, 30 * MIN, async () => {
      const grid = ptypeGrid(s);
      await budget.take(grid.rows * grid.cols, { maxWaitMs: 15_000 });
      const raw = await fetchJson(windGridUrl(grid), { source: 'open-meteo', fetchImpl, timeoutMs: 20000 });
      return { south: s.south, north: s.north, west: s.west, east: s.east, rows: grid.rows, cols: grid.cols, ...encodeWind(raw, grid), source: 'Open-Meteo (current 10 m wind)' };
    });
  });
}
