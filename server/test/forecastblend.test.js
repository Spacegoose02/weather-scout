import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyBlend, membersFromOpenMeteo, memberFromNws, weightsFrom, forecastFromNws, forecastFromMetno,
  codeFromWords, codeFromSymbol, ForecastService, BLEND_MODELS, NBM,
} from '../src/forecastblend.js';
import { normalizeForecast } from '../src/providers/openmeteo.js';
import { fakeForecast, testApp, mockFetch } from './helpers.js';

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const HOUR = 3600_000;

function baseForecast(temp = 70) {
  return normalizeForecast(fakeForecast({ temp, chance: 20 }), 'imperial');
}

// A member whose temperatures are `temp` at every hour/day the base has.
function flatMember(id, fc, temp, pop = null) {
  return {
    id, name: id,
    hourly: new Map(fc.hourly.map((h) => [h.epoch, { temp, pop }])),
    daily: new Map(fc.daily.map((d) => [d.time, { high: temp + 8, low: temp - 10, pop }])),
  };
}

test('weights favor the models that have been closest lately', () => {
  const w = weightsFrom({ ranking: [{ id: 'ecmwf_ifs025', avgError: 1 }, { id: 'gfs_seamless', avgError: 3 }] });
  assert.ok(w.scored.ecmwf_ifs025 > 3 * w.scored.gfs_seamless);
  assert.equal(w.unscored, w.scored.ecmwf_ifs025);
  assert.equal(w.graded, true);
  assert.equal(weightsFrom(null).graded, false);
});

test('blend moves temperatures toward the members and keeps everything else', () => {
  const fc = baseForecast(70);
  const out = applyBlend(fc, [flatMember(NBM.id, fc, 74, 60)], null, Date.now());
  // Base and NBM count the same without a scorecard: halfway.
  assert.equal(out.hourly[5].temp, 72);
  assert.equal(out.hourly[5].feelsLike, 72);
  assert.equal(out.hourly[5].precipChance, 40);
  assert.equal(out.hourly[5].windSpeed, fc.hourly[5].windSpeed);
  assert.equal(out.daily[1].high, 80);
  assert.equal(out.daily[1].low, 62);
  assert.equal(out.blend.sources.length, 2);
  assert.match(out.source, /Smart blend/);
  assert.equal(out.current.temp, fc.current.temp);
});

test('scorecard weights and short-range trust in the blend', () => {
  const fc = baseForecast(70);
  const now = Date.now();
  const card = { ranking: [{ id: 'ecmwf_ifs025', avgError: 0.5 }, { id: 'gfs_seamless', avgError: 6 }] };
  const ec = flatMember('ecmwf_ifs025', fc, 60);
  const gfs = flatMember('gfs_seamless', fc, 90);
  const out = applyBlend(fc, [ec, gfs], card, now);
  const later = out.hourly.find((h) => h.epoch - now > 24 * HOUR);
  const soon = out.hourly.find((h) => h.epoch - now > 0 && h.epoch - now < 6 * HOUR);
  // ECMWF has been far better, so the blend leans cold, and less so in the first hours.
  assert.ok(later.temp < 68, `later ${later.temp}`);
  assert.ok(soon.temp > later.temp, `soon ${soon.temp} later ${later.temp}`);
  const names = out.blend.sources.map((s) => s.id);
  assert.ok(names.includes('best_match') && names.includes('ecmwf_ifs025'));
  // A global model the scorecard didn't grade gets no say once there is a scorecard.
  const icon = flatMember('icon_seamless', fc, 120);
  const out2 = applyBlend(fc, [ec, icon], card, now);
  assert.ok(!out2.blend.sources.some((s) => s.id === 'icon_seamless' && s.weight > 0));
});

test('reads Open-Meteo multi-model columns, and single-model columns without a suffix', () => {
  const raw = {
    utc_offset_seconds: 0,
    hourly: { time: ['2026-11-30T10:00', '2026-11-30T11:00'], temperature_2m_ecmwf_ifs025: [50, 51], temperature_2m_gfs_seamless: [55, null] },
    daily: { time: ['2026-11-30'], temperature_2m_max_ecmwf_ifs025: [60], temperature_2m_min_ecmwf_ifs025: [40] },
  };
  const m = membersFromOpenMeteo(raw, BLEND_MODELS);
  assert.equal(m.length, 2);
  assert.equal(m[0].hourly.get(Date.parse('2026-11-30T10:00Z')).temp, 50);
  assert.equal(m[0].daily.get('2026-11-30').high, 60);
  assert.equal(m[1].hourly.size, 1);
  const single = membersFromOpenMeteo({ hourly: { time: ['2026-11-30T10:00'], temperature_2m: [44] }, daily: {} }, [NBM]);
  assert.equal(single[0].hourly.size, 1);
});

// NWS writes times in local time with the offset, like 2026-11-30T09:00:00-05:00.
const nwsTime = (t) => `${new Date(t - 5 * HOUR).toISOString().slice(0, 19)}-05:00`;
const hourStart = Math.floor(Date.now() / HOUR) * HOUR;
const nwsHourly = {
  properties: {
    periods: Array.from({ length: 30 }, (_, i) => ({
      startTime: nwsTime(hourStart + i * HOUR),
      temperature: 60 + (i % 10), isDaytime: true, shortForecast: i < 5 ? 'Chance Rain Showers' : 'Mostly Sunny',
      probabilityOfPrecipitation: { value: i < 5 ? 40 : 5 }, windSpeed: '10 mph', windDirection: 'NW',
      dewpoint: { value: 5 }, relativeHumidity: { value: 55 },
    })),
  },
};
const nwsPeriods = {
  properties: {
    periods: [
      { startTime: '2026-11-30T06:00:00-05:00', isDaytime: true, temperature: 68, shortForecast: 'Sunny', probabilityOfPrecipitation: { value: 10 } },
      { startTime: '2026-11-30T18:00:00-05:00', isDaytime: false, temperature: 45, shortForecast: 'Clear', probabilityOfPrecipitation: { value: 0 } },
    ],
  },
};

test('NWS hourly becomes a blend member and a full backup forecast', () => {
  const m = memberFromNws(nwsHourly, nwsPeriods);
  assert.equal(m.id, 'nws');
  assert.equal(m.hourly.size, 30);
  assert.deepEqual(m.daily.get('2026-11-30'), { high: 68, low: 45, pop: 10 });
  const fc = forecastFromNws(nwsHourly, nwsPeriods, 'imperial');
  assert.ok(fc.backup);
  assert.ok(fc.hourly.length > 20);
  assert.equal(fc.hourly[0].windDir, 315);
  assert.equal(fc.hourly[0].dewPoint, 41);
  assert.equal(fc.current.temp, fc.hourly[0].temp);
  assert.match(fc.source, /National Weather Service/);
  assert.ok(fc.daily.length >= 1);
});

test('MET Norway backup outside the US', () => {
  const now = Date.now();
  const series = Array.from({ length: 30 }, (_, i) => ({
    time: new Date(Math.floor(now / HOUR) * HOUR + i * HOUR).toISOString(),
    data: {
      instant: { details: { air_temperature: 10, wind_speed: 5, wind_from_direction: 200, relative_humidity: 80, air_pressure_at_sea_level: 1010, cloud_area_fraction: 90 } },
      next_1_hours: { summary: { symbol_code: 'lightrain_day' }, details: { precipitation_amount: 0.5 } },
    },
  }));
  const fc = forecastFromMetno({ properties: { timeseries: series } }, 'imperial', 0, now);
  assert.equal(fc.current.temp, 50);
  assert.equal(fc.hourly[0].windSpeed, 11.2);
  assert.equal(fc.hourly[0].code, 61);
  assert.match(fc.source, /MET Norway/);
  assert.equal(codeFromSymbol('heavysnowshowers_night'), 75);
  assert.equal(codeFromWords('Slight Chance Showers And Thunderstorms'), 95);
  assert.equal(codeFromWords('Light Snow Likely'), 71);
});

test('falls back to NWS, then MET Norway, then a saved copy', async () => {
  let omUp = true;
  let metUp = true;
  const fetchImpl = async (url) => {
    const u = String(url);
    if (u.includes('forecast/hourly')) return json(nwsHourly);
    if (u.includes('gridpoints')) return json(nwsPeriods);
    if (u.includes('met.no')) return metUp ? json({ properties: { timeseries: [{ time: new Date().toISOString(), data: { instant: { details: { air_temperature: 0 } } } }] } }) : json({}, 503);
    if (u.includes('open-meteo')) return omUp ? json(fakeForecast()) : json({}, 502);
    return json({}, 404);
  };
  const bestMatch = async (l) => {
    if (!omUp) throw new Error('down');
    return baseForecast();
  };
  const us = (l) => ({ forecastUrl: 'https://api.weather.gov/gridpoints/AKQ/1,1/forecast', forecastHourlyUrl: 'https://api.weather.gov/gridpoints/AKQ/1,1/forecast/hourly' });
  const svc = new ForecastService({ fetchImpl, userAgent: 'test', bestMatch, point: us, scorecard: () => null, log: {} });
  const l = { lat: 37.5, lon: -77.4, units: 'imperial' };
  const good = await svc.get(l);
  assert.ok(good.blend, 'blended with NWS');
  assert.ok(good.blend.sources.some((s) => s.id === 'nws'));

  omUp = false;
  const nwsBackup = await svc.get(l);
  assert.match(nwsBackup.source, /National Weather Service/);

  const abroad = new ForecastService({ fetchImpl, userAgent: 'test', bestMatch, point: () => null, scorecard: () => null, log: {} });
  omUp = true;
  const paris = { lat: 48.85, lon: 2.35, units: 'metric' };
  await abroad.get(paris);
  omUp = false;
  assert.match((await abroad.get(paris)).source, /MET Norway/);
  metUp = false;
  const saved = await abroad.get(paris);
  assert.equal(saved.stale, true);
  assert.ok(saved.savedAt);
});

test('/api/forecast blends in NBM and keeps working when Open-Meteo is down', async () => {
  const { app } = await testApp({
    fetchImpl: mockFetch({
      'models=ncep_nbm_conus': (u) => {
        const raw = fakeForecast({ temp: 80, chance: 20 });
        return json(raw);
      },
    }),
  });
  const res = await app.inject({ url: '/api/forecast?lat=37.54&lon=-77.43' });
  assert.equal(res.statusCode, 200);
  const fc = res.json();
  assert.ok(fc.blend);
  assert.ok(fc.hourly[3].temp > 70 && fc.hourly[3].temp < 80);
  await app.close();

  const down = await testApp({
    fetchImpl: mockFetch({
      'api.open-meteo.com': () => json({ error: true }, 502),
      'api.weather.gov/points': () => json({ properties: { cwa: 'AKQ', forecast: 'https://api.weather.gov/gridpoints/AKQ/1,1/forecast', forecastHourly: 'https://api.weather.gov/gridpoints/AKQ/1,1/forecast/hourly', relativeLocation: { properties: { city: 'Richmond', state: 'VA' } } } }),
      'forecast/hourly': () => json(nwsHourly),
      'gridpoints/AKQ/1,1/forecast': () => json(nwsPeriods),
    }),
  });
  const r2 = await down.app.inject({ url: '/api/forecast?lat=37.54&lon=-77.43' });
  assert.equal(r2.statusCode, 200);
  assert.match(r2.json().source, /National Weather Service/);
  await down.app.close();
});

test('FORECAST_BLEND=false keeps the plain best match', async () => {
  const { app } = await testApp({ env: { FORECAST_BLEND: 'false' } });
  const fc = (await app.inject({ url: '/api/forecast?lat=37.54&lon=-77.43' })).json();
  assert.equal(fc.blend, undefined);
  assert.match(fc.source, /Open-Meteo/);
  await app.close();
});

test('a slow NWS forecast never holds up the main forecast', async () => {
  let nwsDelay = 0;
  const pending = [];
  const fetchImpl = async (url) => {
    const u = String(url);
    if (u.includes('weather.gov')) {
      if (nwsDelay) await new Promise((r) => { pending.push(setTimeout(r, nwsDelay)); });
      return json(u.includes('hourly') ? nwsHourly : nwsPeriods);
    }
    return json({}, 404); // no extra Open-Meteo models: NWS is the only member
  };
  const us = () => ({ forecastUrl: 'https://api.weather.gov/gridpoints/AKQ/1,1/forecast', forecastHourlyUrl: 'https://api.weather.gov/gridpoints/AKQ/1,1/forecast/hourly' });
  const svc = new ForecastService({ fetchImpl, userAgent: 'test', bestMatch: async () => baseForecast(), point: us, scorecard: () => null, blendWaitMs: 50, log: {} });
  const l = { lat: 37.5, lon: -77.4, units: 'imperial' };

  // NWS slow on the very first try: best match alone, quickly.
  nwsDelay = 400;
  let t = Date.now();
  const first = await svc.get(l);
  assert.ok(Date.now() - t < 300, `waited ${Date.now() - t} ms`);
  assert.equal(first.blend, undefined);

  // The slow answer is kept when it lands, and blended in next time even if NWS is slow again.
  await new Promise((r) => { setTimeout(r, 500); });
  t = Date.now();
  const second = await svc.get(l);
  assert.ok(Date.now() - t < 300, `waited ${Date.now() - t} ms`);
  assert.ok(second.blend?.sources.some((s) => s.id === 'nws'), 'used the NWS answer that arrived late');
  pending.forEach(clearTimeout);
});

test('a blend member that fails after the wait is not left unhandled', async () => {
  const unhandled = [];
  const onUnhandled = (err) => unhandled.push(err);
  process.on('unhandledRejection', onUnhandled);
  const svc = new ForecastService({
    fetchImpl: async () => json({}, 404), userAgent: 'test', bestMatch: async () => baseForecast(), point: () => null,
    scorecard: () => null, blendWaitMs: 10, log: {},
  });
  svc.members = () => new Promise((_, reject) => { setTimeout(() => reject(new Error('boom')), 50); });
  const fc = await svc.get({ lat: 37.5, lon: -77.4, units: 'imperial' });
  assert.ok(fc.hourly.length);
  await new Promise((r) => { setTimeout(r, 100); });
  process.off('unhandledRejection', onUnhandled);
  assert.deepEqual(unhandled, []);
});
