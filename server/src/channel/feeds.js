// Extra feeds for the channel's segments: the latest readings at nearby airport
// weather stations (National Weather Service), forecasts for many towns at once
// (Open-Meteo, for the regional maps and the travel forecast) and the day-1 SPC
// outlook squeezed down to simple outlines for the outlook map.
import { fetchJson } from '../cache.js';
import { describeCode } from '../weathercodes.js';
import { unitParams } from '../providers/openmeteo.js';
import { iconFromText } from '../channel.js';

const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
const NWS = 'https://api.weather.gov';
const HOUR = 3600_000;

const r0 = (v) => (v == null || Number.isNaN(v) ? null : Math.round(v));

/** One NWS station observation in the place's units, or null when it's old or empty. */
export function parseObservation(raw, units = 'imperial', now = Date.now()) {
  const p = raw?.properties;
  if (!p) return null;
  const t = Date.parse(p.timestamp);
  if (!Number.isFinite(t) || now - t > 3 * HOUR) return null;
  const c = p.temperature?.value;
  if (c == null) return null;
  const metric = units === 'metric';
  const kmh = p.windSpeed?.value;
  const text = p.textDescription || '';
  return {
    time: new Date(t).toISOString(),
    temp: r0(metric ? c : (c * 9) / 5 + 32),
    label: text || null,
    icon: text ? iconFromText(text) : null,
    humidity: r0(p.relativeHumidity?.value),
    windDir: p.windDirection?.value ?? null,
    windSpeed: kmh == null ? null : r0(metric ? kmh : kmh / 1.609),
  };
}

/** Latest readings at these stations ([{ station, city, ... }]), the ones that answered. */
export async function latestObservations(places, { fetchImpl, userAgent, units, cache }) {
  const one = async (pl) => {
    try {
      const raw = await cache.wrap(`chobs:${pl.station}`, 10 * 60_000, () => fetchJson(`${NWS}/stations/${pl.station}/observations/latest`, {
        source: 'National Weather Service', fetchImpl, timeoutMs: 8000, headers: { 'user-agent': userAgent, accept: 'application/geo+json' },
      }));
      const o = parseObservation(raw, units);
      return o ? { code: pl.code, city: pl.city, state: pl.state, miles: pl.miles, ...o } : null;
    } catch {
      return null;
    }
  };
  return (await Promise.all(places.map(one))).filter(Boolean);
}

/** Now and the next days for many places in one request. */
export function multiForecastUrl(points, units) {
  const p = new URLSearchParams({
    latitude: points.map((x) => x.lat.toFixed(3)).join(','),
    longitude: points.map((x) => x.lon.toFixed(3)).join(','),
    current: 'temperature_2m,weather_code,is_day',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
    forecast_days: '4',
    timezone: 'auto',
    ...unitParams(units),
  });
  return `${FORECAST_URL}?${p}`;
}

export function parseMultiForecast(raw, points) {
  const list = Array.isArray(raw) ? raw : [raw];
  return points.map((pt, i) => {
    const r = list[i] || {};
    const c = r.current || {};
    const d = r.daily || {};
    const now = c.weather_code == null ? null : describeCode(c.weather_code);
    const days = (d.time || []).map((time, k) => {
      const w = describeCode(d.weather_code?.[k]);
      return { time, high: r0(d.temperature_2m_max?.[k]), low: r0(d.temperature_2m_min?.[k]), icon: w.icon, label: w.label, precipChance: d.precipitation_probability_max?.[k] ?? null };
    });
    return {
      code: pt.code,
      city: pt.city,
      state: pt.state,
      lat: pt.lat,
      lon: pt.lon,
      now: now ? { temp: r0(c.temperature_2m), icon: now.icon, label: now.label, isDay: c.is_day !== 0 } : null,
      days,
    };
  });
}

export async function multiForecast(points, { fetchImpl, units }) {
  if (!points.length) return [];
  const raw = await fetchJson(multiForecastUrl(points, units), { source: 'Open-Meteo', fetchImpl, timeoutMs: 15000 });
  return parseMultiForecast(raw, points);
}

// ---- the SPC outlook map -------------------------------------------------------------
const OUTLOOK_COLORS = { TSTM: '#c1e9c1', MRGL: '#66a366', SLGT: '#f6f67b', ENH: '#e6c27a', MDT: '#e67f7f', HIGH: '#ff66ff' };
const ORDER = ['TSTM', 'MRGL', 'SLGT', 'ENH', 'MDT', 'HIGH'];

/** Drop points closer than `tol` degrees, so a ring keeps its shape in a few dozen points. */
export function thinRing(ring, tol = 0.08) {
  const out = [];
  for (const [lon, lat] of ring) {
    const last = out[out.length - 1];
    if (!last || Math.abs(lon - last[0]) > tol || Math.abs(lat - last[1]) > tol) out.push([Math.round(lon * 100) / 100, Math.round(lat * 100) / 100]);
  }
  return out.length >= 3 ? out : null;
}

/** The outlook's areas, lowest risk first, as { label, color, rings }. */
export function outlookAreas(outlook) {
  const areas = [];
  for (const f of outlook?.features || []) {
    const label = f.properties?.label;
    if (!ORDER.includes(label)) continue;
    const g = f.geometry;
    const polys = g?.type === 'Polygon' ? [g.coordinates] : g?.type === 'MultiPolygon' ? g.coordinates : [];
    const rings = polys.flatMap((p) => p.map((r) => thinRing(r)).filter(Boolean));
    if (rings.length) areas.push({ label, color: OUTLOOK_COLORS[label], rings });
  }
  return areas.sort((a, b) => ORDER.indexOf(a.label) - ORDER.indexOf(b.label));
}
