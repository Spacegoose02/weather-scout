// The last week and the next week at a place, in one Open-Meteo call: daily
// highs, lows, rain, snow and gusts for 7 days back and 7 ahead, plus hourly
// rain, snow, cloud cover and soil temperature. Shared by the weekly family
// recap, the garden helper and the citizen-science comparisons.
import { fetchJson } from './cache.js';
import { unitParams } from './providers/openmeteo.js';

const URL = 'https://api.open-meteo.com/v1/forecast';
const DAILY = ['weather_code', 'temperature_2m_max', 'temperature_2m_min', 'precipitation_sum', 'snowfall_sum', 'wind_gusts_10m_max', 'precipitation_probability_max'];
const HOURLY = ['precipitation', 'snowfall', 'cloud_cover', 'soil_temperature_6cm', 'soil_moisture_3_to_9cm', 'temperature_2m'];

export function weekUrl({ lat, lon, units }) {
  const p = new URLSearchParams({
    latitude: Number(lat).toFixed(4),
    longitude: Number(lon).toFixed(4),
    daily: DAILY.join(','),
    hourly: HOURLY.join(','),
    past_days: '7',
    forecast_days: '8',
    timezone: 'auto',
    ...unitParams(units),
  });
  return `${URL}?${p}`;
}

const col = (block, k, i) => block?.[k]?.[i] ?? null;

// Column arrays -> rows, with epoch times for the hourly rows.
export function normalizeWeek(raw, now = Date.now()) {
  const offsetMs = (raw?.utc_offset_seconds || 0) * 1000;
  const today = new Date(now + offsetMs).toISOString().slice(0, 10);
  const days = (raw?.daily?.time || []).map((time, i) => ({
    date: time,
    code: col(raw.daily, 'weather_code', i),
    high: col(raw.daily, 'temperature_2m_max', i),
    low: col(raw.daily, 'temperature_2m_min', i),
    precip: col(raw.daily, 'precipitation_sum', i),
    snow: col(raw.daily, 'snowfall_sum', i),
    gust: col(raw.daily, 'wind_gusts_10m_max', i),
    chance: col(raw.daily, 'precipitation_probability_max', i),
  }));
  const hours = (raw?.hourly?.time || []).map((time, i) => ({
    time,
    epoch: Date.parse(`${time}Z`) - offsetMs,
    precip: col(raw.hourly, 'precipitation', i),
    snow: col(raw.hourly, 'snowfall', i),
    cloud: col(raw.hourly, 'cloud_cover', i),
    soil: col(raw.hourly, 'soil_temperature_6cm', i),
    moisture: col(raw.hourly, 'soil_moisture_3_to_9cm', i),
    temp: col(raw.hourly, 'temperature_2m', i),
  }));
  return {
    today,
    utcOffsetSeconds: raw?.utc_offset_seconds || 0,
    timezone: raw?.timezone || null,
    past: days.filter((d) => d.date < today).slice(-7),
    todayRow: days.find((d) => d.date === today) || null,
    next: days.filter((d) => d.date > today).slice(0, 7),
    hours,
  };
}

// Sum one hourly field over [from, to) (epoch ms).
export function sumHours(hours, field, from, to) {
  let total = 0;
  let n = 0;
  for (const h of hours || []) {
    if (h.epoch >= from && h.epoch < to && h[field] != null) {
      total += h[field];
      n++;
    }
  }
  return n ? Math.round(total * 100) / 100 : null;
}

// The hourly row closest to a time (within 90 minutes).
export function hourAt(hours, epoch) {
  let best = null;
  for (const h of hours || []) {
    const d = Math.abs(h.epoch - epoch);
    if (d <= 90 * 60_000 && (!best || d < Math.abs(best.epoch - epoch))) best = h;
  }
  return best;
}

export async function getWeek(l, fetchImpl) {
  const raw = await fetchJson(weekUrl(l), { source: 'open-meteo', fetchImpl });
  return normalizeWeek(raw);
}
