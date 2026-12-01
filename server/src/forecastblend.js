// The main forecast: Open-Meteo's best-match forecast, blended with the
// National Blend of Models (NBM), the NWS forecasters' own hourly forecast and
// the big global models, each weighted by how well it has done here lately
// (the forecast scorecard). If Open-Meteo can't be reached, the forecast is
// built from the NWS (US) or MET Norway (everywhere else), and if those fail
// too, the last good forecast is shown with a "saved at" time.
import { fetchJson } from './cache.js';
import { unitParams, unitLabels } from './providers/openmeteo.js';
import { describeCode } from './weathercodes.js';

const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
const METNO_URL = 'https://api.met.no/weatherapi/locationforecast/2.0/compact';
const HOUR = 3600_000;

// The global models that go into the blend (the ones the scorecard grades).
export const BLEND_MODELS = [
  { id: 'ecmwf_ifs025', name: 'ECMWF' },
  { id: 'gfs_seamless', name: 'GFS' },
  { id: 'icon_seamless', name: 'ICON' },
  { id: 'gem_seamless', name: 'GEM' },
];
// NOAA's National Blend of Models: already a calibrated blend of ~30 models, US only.
export const NBM = { id: 'ncep_nbm_conus', name: 'National Blend (NBM)' };
export const NWS_MEMBER = { id: 'nws', name: 'NWS forecasters' };
export const BASE_MEMBER = { id: 'best_match', name: 'Open-Meteo best match' };

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const r1 = (n) => Math.round(n * 10) / 10;

export function multiModelUrl(l, models) {
  const p = new URLSearchParams({
    latitude: l.lat.toFixed(4),
    longitude: l.lon.toFixed(4),
    hourly: 'temperature_2m,precipitation_probability',
    daily: 'temperature_2m_max,temperature_2m_min,precipitation_probability_max',
    models: models.map((m) => m.id).join(','),
    forecast_days: '10',
    past_days: '1',
    timezone: 'auto',
    ...unitParams(l.units),
  });
  return `${FORECAST_URL}?${p}`;
}

// One Open-Meteo multi-model answer -> one member per model. With a single model
// Open-Meteo leaves the suffix off the column names.
export function membersFromOpenMeteo(raw, models) {
  if (!raw?.hourly?.time) return [];
  const offsetMs = (raw.utc_offset_seconds || 0) * 1000;
  const toEpoch = (t) => Date.parse(`${t}Z`) - offsetMs;
  const col = (block, name, id) => (models.length === 1 ? block?.[name] ?? block?.[`${name}_${id}`] : block?.[`${name}_${id}`]);
  return models.map((m) => {
    const temps = col(raw.hourly, 'temperature_2m', m.id) || [];
    const pops = col(raw.hourly, 'precipitation_probability', m.id) || [];
    const hourly = new Map();
    raw.hourly.time.forEach((t, i) => {
      if (!isNum(temps[i])) return;
      hourly.set(toEpoch(t), { temp: temps[i], pop: isNum(pops[i]) ? pops[i] : null });
    });
    const daily = new Map();
    const hi = col(raw.daily, 'temperature_2m_max', m.id) || [];
    const lo = col(raw.daily, 'temperature_2m_min', m.id) || [];
    const dp = col(raw.daily, 'precipitation_probability_max', m.id) || [];
    (raw.daily?.time || []).forEach((d, i) => {
      if (!isNum(hi[i]) || !isNum(lo[i])) return;
      daily.set(d, { high: hi[i], low: lo[i], pop: isNum(dp[i]) ? dp[i] : null });
    });
    return hourly.size ? { id: m.id, name: m.name, hourly, daily } : null;
  }).filter(Boolean);
}

// NWS hourly forecast (api.weather.gov gridpoints .../forecast/hourly) -> a member.
// Daily highs and lows come from the 12-hour day and night periods.
export function memberFromNws(hourlyRaw, periodsRaw) {
  const hourly = new Map();
  for (const p of hourlyRaw?.properties?.periods || []) {
    const t = Date.parse(p.startTime);
    if (!Number.isFinite(t) || !isNum(p.temperature)) continue;
    hourly.set(t, { temp: p.temperature, pop: isNum(p.probabilityOfPrecipitation?.value) ? p.probabilityOfPrecipitation.value : null });
  }
  const daily = new Map();
  for (const p of periodsRaw?.properties?.periods || []) {
    if (!isNum(p.temperature) || !p.startTime) continue;
    const d = p.startTime.slice(0, 10); // local date: NWS times carry the local offset
    const row = daily.get(d) || { high: null, low: null, pop: null };
    if (p.isDaytime) row.high = p.temperature;
    else row.low = p.temperature;
    const pop = p.probabilityOfPrecipitation?.value;
    if (isNum(pop)) row.pop = Math.max(row.pop ?? 0, pop);
    daily.set(d, row);
  }
  return hourly.size ? { ...NWS_MEMBER, hourly, daily } : null;
}

// Scorecard ranking -> weight per model id. A model that has been off by 1°
// on average counts about four times as much as one off by 3°. Members the
// scorecard doesn't grade (NBM, NWS, best match) count as much as the best
// graded model, since they are already blends of many models.
export function weightsFrom(scorecard) {
  const w = {};
  for (const m of scorecard?.ranking || []) {
    if (isNum(m.avgError)) w[m.id] = 1 / (0.75 + m.avgError) ** 2;
  }
  const vals = Object.values(w);
  const top = vals.length ? Math.max(...vals) : 1;
  return { scored: w, unscored: top, graded: vals.length > 0 };
}

function weighted(items) {
  let s = 0;
  let n = 0;
  for (const { v, w } of items) {
    if (!isNum(v) || !(w > 0)) continue;
    s += v * w;
    n += w;
  }
  return n > 0 ? s / n : null;
}

// Blend the members into the normalized forecast. Temperatures (and feels-like by
// the same amount) and rain chances change; everything else stays best-match.
export function applyBlend(fc, members, scorecard, now = Date.now()) {
  if (!fc || !members?.length) return fc;
  const { scored, unscored, graded } = weightsFrom(scorecard);
  const isGlobal = (id) => BLEND_MODELS.some((m) => m.id === id);
  const weightOf = (id) => scored[id] ?? (isGlobal(id) ? (graded ? 0 : unscored) : unscored);
  // In the next 12 hours the best match (which leans on HRRR and recent
  // observations) and NBM know more than the coarse global models.
  const hourWeight = (id, epoch) => weightOf(id) * (isGlobal(id) && epoch - now < 12 * HOUR ? 0.5 : 1);
  const all = [{ ...BASE_MEMBER, base: true }, ...members];
  const used = new Set();

  const hourly = fc.hourly.map((h) => {
    const temps = [{ v: h.temp, w: weightOf(BASE_MEMBER.id) }];
    const pops = [{ v: h.precipChance, w: weightOf(BASE_MEMBER.id) }];
    for (const m of members) {
      const x = m.hourly.get(h.epoch);
      if (!x) continue;
      temps.push({ v: x.temp, w: hourWeight(m.id, h.epoch) });
      if (isNum(x.pop)) pops.push({ v: x.pop, w: hourWeight(m.id, h.epoch) });
      used.add(m.id);
    }
    const t = weighted(temps);
    if (t == null || !isNum(h.temp)) return h;
    const delta = t - h.temp;
    const pop = weighted(pops);
    return {
      ...h,
      temp: r1(t),
      feelsLike: isNum(h.feelsLike) ? r1(h.feelsLike + delta) : h.feelsLike,
      dewPoint: isNum(h.dewPoint) ? Math.min(h.dewPoint, r1(t)) : h.dewPoint,
      precipChance: pop == null ? h.precipChance : Math.round(pop),
    };
  });

  const daily = fc.daily.map((d) => {
    const highs = [{ v: d.high, w: weightOf(BASE_MEMBER.id) }];
    const lows = [{ v: d.low, w: weightOf(BASE_MEMBER.id) }];
    const pops = [{ v: d.precipChance, w: weightOf(BASE_MEMBER.id) }];
    for (const m of members) {
      const x = m.daily.get(d.time);
      if (!x) continue;
      if (isNum(x.high)) highs.push({ v: x.high, w: weightOf(m.id) });
      if (isNum(x.low)) lows.push({ v: x.low, w: weightOf(m.id) });
      if (isNum(x.pop)) pops.push({ v: x.pop, w: weightOf(m.id) });
      used.add(m.id);
    }
    const hi = weighted(highs);
    const lo = weighted(lows);
    const pop = weighted(pops);
    const dh = isNum(d.high) && hi != null ? hi - d.high : 0;
    const dl = isNum(d.low) && lo != null ? lo - d.low : 0;
    return {
      ...d,
      high: hi == null ? d.high : r1(hi),
      low: lo == null ? d.low : r1(Math.min(lo, hi ?? lo)),
      feelsLikeHigh: isNum(d.feelsLikeHigh) ? r1(d.feelsLikeHigh + dh) : d.feelsLikeHigh,
      feelsLikeLow: isNum(d.feelsLikeLow) ? r1(d.feelsLikeLow + dl) : d.feelsLikeLow,
      precipChance: pop == null ? d.precipChance : Math.round(pop),
    };
  });

  const total = all.filter((m) => m.base || used.has(m.id)).reduce((s, m) => s + weightOf(m.id), 0) || 1;
  const sources = all
    .filter((m) => m.base || used.has(m.id))
    .map((m) => ({ id: m.id, name: m.name, weight: Math.round((weightOf(m.id) / total) * 100) }))
    .sort((a, b) => b.weight - a.weight);
  if (sources.length < 2) return fc;
  return {
    ...fc,
    hourly,
    daily,
    blend: {
      sources,
      graded,
      note: graded
        ? 'Temperatures and rain chances are a blend of these forecasts, weighted by how close each has been here over the last week.'
        : 'Temperatures and rain chances are a blend of these forecasts.',
    },
    source: `Smart blend of ${sources.map((s) => s.name).join(', ')}`,
  };
}

// ---------------------------------------------------------------------------
// Backups, in the same shape as the Open-Meteo forecast.

const CARDINAL = { N: 0, NNE: 22.5, NE: 45, ENE: 67.5, E: 90, ESE: 112.5, SE: 135, SSE: 157.5, S: 180, SSW: 202.5, SW: 225, WSW: 247.5, W: 270, WNW: 292.5, NW: 315, NNW: 337.5 };
const firstNum = (s) => {
  const m = String(s || '').match(/(\d+(?:\.\d+)?)(?:\s*to\s*(\d+(?:\.\d+)?))?/);
  return m ? Number(m[2] || m[1]) : null;
};

// NWS short forecast words -> the closest WMO weather code.
export function codeFromWords(text, isDay = true) {
  const s = String(text || '').toLowerCase();
  if (/thunder|t-storm/.test(s)) return 95;
  if (/freezing rain|freezing drizzle|sleet|ice/.test(s)) return 66;
  if (/snow|flurr|blizzard/.test(s)) return /heavy/.test(s) ? 75 : /light|flurr/.test(s) ? 71 : 73;
  if (/drizzle/.test(s)) return 53;
  if (/shower/.test(s)) return 80;
  if (/rain/.test(s)) return /heavy/.test(s) ? 65 : /light/.test(s) ? 61 : 63;
  if (/fog|haze|smoke/.test(s)) return 45;
  if (/overcast|^cloudy|mostly cloudy/.test(s)) return 3;
  if (/partly|mostly sunny|mostly clear/.test(s)) return 2;
  if (/sunny|clear/.test(s)) return isDay ? 0 : 0;
  return 2;
}

function localParts(epoch, offsetSec) {
  const iso = new Date(epoch + offsetSec * 1000).toISOString();
  return { time: iso.slice(0, 16), date: iso.slice(0, 10) };
}

function finish({ hourlyRows, dailyRows, offsetSec, timezone, units, source, now }) {
  const hourly = hourlyRows.filter((h) => h.epoch >= now - HOUR).slice(0, 48);
  const cur = hourly[0] || hourlyRows.at(-1) || {};
  const today = localParts(now, offsetSec).date;
  return {
    timezone,
    utcOffsetSeconds: offsetSec,
    units: unitLabels(units),
    current: {
      time: cur.time, temp: cur.temp ?? null, feelsLike: cur.feelsLike ?? cur.temp ?? null, humidity: cur.humidity ?? null,
      dewPoint: cur.dewPoint ?? null, pressure: cur.pressure ?? null, windSpeed: cur.windSpeed ?? null, windDir: cur.windDir ?? null,
      windGust: cur.windGust ?? null, uv: null, cloudCover: cur.cloudCover ?? null, visibility: null, precip: cur.precip ?? 0,
      solar: null, isDay: cur.isDay ?? true, pressureTrend3h: null, ...describeCode(cur.code ?? 2),
    },
    minutely: [],
    hourly,
    daily: dailyRows.filter((d) => d.time >= today).slice(0, 10),
    recent: { precipLast24h: null, precipLast6h: null, pressure: [] },
    source,
    backup: true,
  };
}

// NWS hourly + 12-hour periods -> a forecast (US only).
export function forecastFromNws(hourlyRaw, periodsRaw, units, now = Date.now()) {
  const periods = hourlyRaw?.properties?.periods || [];
  if (!periods.length) return null;
  const offsetMatch = String(periods[0].startTime).match(/([+-])(\d\d):(\d\d)$/);
  const offsetSec = offsetMatch ? (offsetMatch[1] === '-' ? -1 : 1) * (Number(offsetMatch[2]) * 3600 + Number(offsetMatch[3]) * 60) : 0;
  const metric = units === 'metric';
  const hourlyRows = periods.map((p) => {
    const epoch = Date.parse(p.startTime);
    const code = codeFromWords(p.shortForecast, p.isDaytime);
    let wind = firstNum(p.windSpeed);
    if (wind != null && metric && /mph/.test(p.windSpeed || '')) wind = r1(wind * 1.609);
    return {
      time: localParts(epoch, offsetSec).time, epoch, temp: p.temperature, feelsLike: p.temperature,
      precipChance: p.probabilityOfPrecipitation?.value ?? null, precip: null, rain: null, snow: null,
      windSpeed: wind, windGust: null, windDir: CARDINAL[p.windDirection] ?? null,
      dewPoint: p.dewpoint?.value != null ? (metric ? r1(p.dewpoint.value) : r1(p.dewpoint.value * 9 / 5 + 32)) : null,
      humidity: p.relativeHumidity?.value ?? null, pressure: null, uv: null, cloudCover: null, isDay: !!p.isDaytime, solar: null,
      ...describeCode(code),
    };
  }).filter((h) => Number.isFinite(h.epoch));
  const days = new Map();
  for (const p of periodsRaw?.properties?.periods || []) {
    const d = String(p.startTime || '').slice(0, 10);
    if (!d) continue;
    const row = days.get(d) || { time: d, high: null, low: null, precipChance: null, code: null };
    if (p.isDaytime) {
      row.high = p.temperature;
      row.code = codeFromWords(p.shortForecast, true);
    } else row.low = p.temperature;
    const pop = p.probabilityOfPrecipitation?.value;
    if (isNum(pop)) row.precipChance = Math.max(row.precipChance ?? 0, pop);
    days.set(d, row);
  }
  // Fill any missing high/low from the hourly temperatures.
  for (const h of hourlyRows) {
    const d = h.time.slice(0, 10);
    const row = days.get(d) || { time: d, high: null, low: null, precipChance: null, code: h.code };
    if (!days.has(d)) days.set(d, row);
    row._hi = Math.max(row._hi ?? -Infinity, h.temp);
    row._lo = Math.min(row._lo ?? Infinity, h.temp);
  }
  const dailyRows = [...days.values()].sort((a, b) => a.time.localeCompare(b.time)).map(({ _hi, _lo, ...d }) => ({
    ...d,
    high: d.high ?? (Number.isFinite(_hi) ? _hi : null),
    low: d.low ?? (Number.isFinite(_lo) ? _lo : null),
    feelsLikeHigh: null, feelsLikeLow: null, precipTotal: null, snowTotal: null, uvMax: null,
    sunrise: null, sunset: null, windMax: null, gustMax: null,
    ...describeCode(d.code ?? 2),
  }));
  return finish({ hourlyRows, dailyRows, offsetSec, timezone: null, units, source: 'National Weather Service (backup: Open-Meteo could not be reached)', now });
}

// MET Norway symbol codes -> WMO weather code.
export function codeFromSymbol(symbol) {
  const s = String(symbol || '').replace(/_(day|night|polartwilight)$/, '');
  if (/thunder/.test(s)) return 95;
  if (/sleet/.test(s)) return 66;
  if (/snow/.test(s)) return /heavy/.test(s) ? 75 : /light/.test(s) ? 71 : 73;
  if (/rain/.test(s)) return /shower/.test(s) ? 80 : /heavy/.test(s) ? 65 : /light/.test(s) ? 61 : 63;
  if (s === 'fog') return 45;
  if (s === 'cloudy') return 3;
  if (s === 'partlycloudy') return 2;
  if (s === 'fair') return 1;
  if (s === 'clearsky') return 0;
  return 2;
}

// MET Norway locationforecast (compact) -> a forecast. Always metric upstream.
export function forecastFromMetno(raw, units, offsetSec = 0, now = Date.now()) {
  const series = raw?.properties?.timeseries || [];
  if (!series.length) return null;
  const metric = units === 'metric';
  const t = (c) => (metric ? r1(c) : r1(c * 9 / 5 + 32));
  const w = (ms) => (metric ? r1(ms * 3.6) : r1(ms * 2.237));
  const mm = (v) => (v == null ? null : metric ? v : r1(v / 25.4 * 100) / 100);
  const hourlyRows = series.map((s) => {
    const epoch = Date.parse(s.time);
    const d = s.data?.instant?.details || {};
    const next = s.data?.next_1_hours || s.data?.next_6_hours || {};
    const symbol = next.summary?.symbol_code || '';
    const code = codeFromSymbol(symbol);
    return {
      time: localParts(epoch, offsetSec).time, epoch, temp: isNum(d.air_temperature) ? t(d.air_temperature) : null,
      feelsLike: isNum(d.air_temperature) ? t(d.air_temperature) : null, precipChance: null,
      precip: mm(next.details?.precipitation_amount ?? null), rain: null, snow: null,
      windSpeed: isNum(d.wind_speed) ? w(d.wind_speed) : null, windGust: null, windDir: d.wind_from_direction ?? null,
      dewPoint: isNum(d.dew_point_temperature) ? t(d.dew_point_temperature) : null, humidity: d.relative_humidity ?? null,
      pressure: d.air_pressure_at_sea_level ?? null, uv: null, cloudCover: d.cloud_area_fraction ?? null,
      isDay: !/_night$/.test(symbol), solar: null, ...describeCode(code),
    };
  }).filter((h) => Number.isFinite(h.epoch) && h.temp != null);
  const days = new Map();
  for (const h of hourlyRows) {
    const d = h.time.slice(0, 10);
    const row = days.get(d) || { time: d, high: -Infinity, low: Infinity, precipTotal: 0, codes: [] };
    row.high = Math.max(row.high, h.temp);
    row.low = Math.min(row.low, h.temp);
    row.precipTotal += h.precip || 0;
    if (h.isDay) row.codes.push(h.code);
    days.set(d, row);
  }
  const dailyRows = [...days.values()].map(({ codes, ...d }) => {
    const code = codes.length ? Math.max(...codes) : 2;
    return {
      ...d, precipTotal: r1(d.precipTotal), precipChance: null, feelsLikeHigh: null, feelsLikeLow: null, snowTotal: null,
      uvMax: null, sunrise: null, sunset: null, windMax: null, gustMax: null, ...describeCode(code),
    };
  });
  return finish({ hourlyRows, dailyRows, offsetSec, timezone: null, units, source: 'MET Norway (backup: Open-Meteo could not be reached)', now });
}

export function metnoUrl(l) {
  return `${METNO_URL}?lat=${l.lat.toFixed(4)}&lon=${l.lon.toFixed(4)}`;
}

// ---------------------------------------------------------------------------

/**
 * Builds the main forecast for a place. Dependencies are passed in so app.js
 * keeps its caches and tests can mock everything.
 *  - bestMatch(l): the Open-Meteo forecast (throws when unreachable)
 *  - point(l): NWS points answer ({ forecastUrl, forecastHourlyUrl }) or null outside the US
 *  - scorecard(l): the last scorecard for the place if cached, else null (never waits)
 */
export class ForecastService {
  // blendWaitMs: how long the forecast waits for the blend members (NWS and the
  // extra Open-Meteo models) before going out without fresh ones. The NWS
  // forecast often takes 5 to 15 seconds; nobody should wait for it.
  constructor({ fetchImpl, userAgent, bestMatch, point, scorecard, blend = true, blendWaitMs = 3000, log = console, now = () => Date.now() }) {
    Object.assign(this, { fetchImpl, userAgent, bestMatch, point, scorecard, blend, blendWaitMs, log, now });
    this.lastGood = new Map();
    this.lastMembers = new Map();
  }

  nwsHeaders() {
    return { 'User-Agent': this.userAgent, Accept: 'application/geo+json' };
  }

  async nwsRaw(l) {
    let pt = null;
    try {
      pt = await this.point(l);
    } catch {
      pt = null;
    }
    if (!pt?.forecastHourlyUrl) return null;
    const q = l.units === 'metric' ? '?units=si' : '';
    const [hourly, periods] = await Promise.all([
      fetchJson(`${pt.forecastHourlyUrl}${q}`, { source: 'nws', fetchImpl: this.fetchImpl, headers: this.nwsHeaders(), timeoutMs: 12000 }),
      pt.forecastUrl ? fetchJson(`${pt.forecastUrl}${q}`, { source: 'nws', fetchImpl: this.fetchImpl, headers: this.nwsHeaders(), timeoutMs: 12000 }).catch(() => null) : null,
    ]);
    return { hourly, periods };
  }

  async members(l, nws) {
    const om = (models) => fetchJson(multiModelUrl(l, models), { source: 'open-meteo', fetchImpl: this.fetchImpl })
      .then((raw) => membersFromOpenMeteo(raw, models))
      .catch(() => []);
    // NBM is asked for on its own: outside the US Open-Meteo refuses it, which mustn't sink the rest.
    const [globals, nbm, nwsRaw] = await Promise.all([om(BLEND_MODELS), om([NBM]), nws]);
    const nwsMember = nwsRaw ? memberFromNws(nwsRaw.hourly, nwsRaw.periods) : null;
    return [...nbm, ...(nwsMember ? [nwsMember] : []), ...globals];
  }

  async get(l) {
    const key = `${l.lat},${l.lon},${l.units}`;
    const nws = this.nwsRaw(l).catch(() => null);
    let base;
    try {
      base = await this.bestMatch(l);
    } catch (err) {
      this.log.warn?.({ err: err.message }, 'Open-Meteo forecast failed, trying a backup');
      return this.backup(l, key, nws, err);
    }
    let out = base;
    if (this.blend) {
      try {
        const [members, card] = await Promise.all([this.timelyMembers(l, key, nws), Promise.resolve(this.scorecard?.(l)).catch(() => null)]);
        out = applyBlend(base, members, card, this.now());
      } catch (err) {
        this.log.warn?.({ err: err.message }, 'forecast blend failed, using best match');
        out = base;
      }
    }
    this.lastGood.set(key, { at: this.now(), fc: out });
    if (this.lastGood.size > 200) this.lastGood.delete(this.lastGood.keys().next().value);
    return out;
  }

  // The blend members, but never later than blendWaitMs. A slow answer is still
  // kept when it arrives, and used (if under 6 hours old) the next time round.
  async timelyMembers(l, key, nws) {
    const fresh = this.members(l, nws).then((members) => {
      if (members.length) {
        this.lastMembers.set(key, { at: this.now(), members });
        if (this.lastMembers.size > 200) this.lastMembers.delete(this.lastMembers.keys().next().value);
      }
      return members;
    }).catch((err) => {
      // Never left unhandled: when it fails after the wait, nobody is listening.
      this.log.warn?.({ err: err.message }, 'forecast blend members failed');
      return null;
    });
    let timer;
    const late = new Promise((resolve) => {
      timer = setTimeout(() => resolve(null), this.blendWaitMs);
      timer.unref?.();
    });
    const members = await Promise.race([fresh, late]).finally(() => clearTimeout(timer));
    if (members?.length) return members;
    const prev = this.lastMembers.get(key);
    if (!members) this.log.info?.({ waitedMs: this.blendWaitMs, saved: !!prev }, 'forecast blend members slow or failed, not waiting for them');
    return prev && this.now() - prev.at < 6 * HOUR ? prev.members : [];
  }

  async backup(l, key, nwsP, cause) {
    const now = this.now();
    try {
      const nws = await nwsP;
      const fc = nws ? forecastFromNws(nws.hourly, nws.periods, l.units, now) : null;
      if (fc) return fc;
    } catch {
      // fall through
    }
    try {
      const raw = await fetchJson(metnoUrl(l), { source: 'met.no', fetchImpl: this.fetchImpl, headers: { 'User-Agent': this.userAgent } });
      const offset = this.lastGood.get(key)?.fc?.utcOffsetSeconds ?? Math.round(l.lon / 15) * 3600;
      const fc = forecastFromMetno(raw, l.units, offset, now);
      if (fc) return fc;
    } catch {
      // fall through
    }
    const saved = this.lastGood.get(key);
    if (saved && now - saved.at < 12 * HOUR) {
      return { ...saved.fc, stale: true, savedAt: new Date(saved.at).toISOString(), source: `${saved.fc.source} (saved copy: every forecast source is unreachable right now)` };
    }
    throw cause;
  }
}
