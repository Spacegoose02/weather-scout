import test from 'node:test';
import assert from 'node:assert/strict';
import { pointInGeometry, normalizeCanada, normalizeMeteoAlarm, placeNames, areaMatches, nearCanada } from '../src/intlalerts.js';
import { alertLevel } from '../src/push.js';
import { testApp, mockFetch } from './helpers.js';

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const square = (w, s, e, n) => ({ type: 'Polygon', coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] });

const canada = {
  features: [
    { id: 'a', geometry: square(-80, 43, -79, 44), properties: { identifier: 'w1', alert_name_en: 'snowfall warning', alert_type: 'warning', feature_name_en: 'City of Toronto', alert_text_en: '15 to 25 cm of snow.', publication_datetime: '2026-11-30T10:00:00Z', expiration_datetime: '2026-12-01T10:00:00Z' } },
    { id: 'b', geometry: square(-80, 43, -79, 44), properties: { identifier: 'w1', alert_name_en: 'snowfall warning', alert_type: 'warning' } },
    { id: 'c', geometry: square(-75, 45, -74, 46), properties: { identifier: 'w2', alert_name_en: 'wind warning', alert_type: 'warning' } },
    { id: 'd', geometry: { type: 'MultiPolygon', coordinates: [square(-80, 43, -79, 44).coordinates] }, properties: { identifier: 's1', alert_name_en: 'special weather statement', alert_type: 'statement' } },
  ],
};

test('point in polygon and Canada alerts', () => {
  assert.equal(pointInGeometry(square(0, 0, 1, 1), 0.5, 0.5), true);
  assert.equal(pointInGeometry(square(0, 0, 1, 1), 1.5, 0.5), false);
  const list = normalizeCanada(canada, { lat: 43.65, lon: -79.38 });
  assert.equal(list.length, 2, 'same alert in two pieces counts once; the far one is left out');
  assert.equal(list[0].event, 'Snowfall warning');
  assert.equal(list[0].severity, 'Severe');
  assert.equal(alertLevel(list[0]), 'warning');
  assert.equal(alertLevel(list[1]), 'advisory');
  assert.match(list[0].sender, /Canada/);
  assert.ok(nearCanada({ lat: 43.65, lon: -79.38 }));
  assert.ok(!nearCanada({ lat: 48.85, lon: 2.35 }));
});

const meteoalarm = {
  warnings: [
    {
      uuid: 'u1',
      alert: {
        identifier: 'm1',
        info: [
          { language: 'de-DE', event: 'Sturmböen', area: [{ areaDesc: 'Kreis Esslingen' }] },
          {
            language: 'en-GB', event: 'Wind gusts', severity: 'Moderate', headline: 'Official WARNING of WIND GUSTS', description: 'Gusts to 70 km/h.',
            onset: '2026-11-30T10:00:00Z', expires: '2099-01-01T00:00:00Z',
            parameter: [{ valueName: 'awareness_level', value: '3; orange; Severe' }, { valueName: 'awareness_type', value: '1; Wind' }],
            area: [{ areaDesc: 'Kreis Esslingen' }, { areaDesc: 'Stadt Stuttgart' }],
          },
        ],
      },
    },
    { uuid: 'u2', alert: { identifier: 'm2', info: [{ language: 'en', event: 'Fog', expires: '2099-01-01T00:00:00Z', parameter: [{ valueName: 'awareness_level', value: '2; yellow; Moderate' }], area: [{ areaDesc: 'Kreis Konstanz' }] }] } },
    { uuid: 'u3', alert: { identifier: 'm3', info: [{ language: 'en', event: 'Old', expires: '2000-01-01T00:00:00Z', area: [{ areaDesc: 'Stadt Stuttgart' }] }] } },
  ],
};

test('MeteoAlarm warnings for the place\'s own region only', () => {
  const names = placeNames({ city: 'Stuttgart', state: 'Baden-Württemberg', country_code: 'de' });
  assert.deepEqual(names, ['stuttgart', 'baden wurttemberg']);
  assert.ok(areaMatches('Stadt Stuttgart', names));
  assert.ok(!areaMatches('Kreis Konstanz', names));
  const list = normalizeMeteoAlarm(meteoalarm, names);
  assert.equal(list.length, 1);
  assert.equal(list[0].event, 'Orange wind gusts');
  assert.equal(list[0].severity, 'Severe');
  assert.equal(list[0].areaDesc, 'Stadt Stuttgart');
  assert.equal(alertLevel(list[0]), 'warning');
});

test('/api/weather uses Canada and MeteoAlarm outside the US', async () => {
  const fetchImpl = mockFetch({
    'api.weather.gov/points': () => json({ status: 404 }, 404),
    'api.weather.gc.ca': () => json(canada),
    'nominatim.openstreetmap.org': () => json({ address: { city: 'Stuttgart', state: 'Baden-Württemberg', country_code: 'de' } }),
    'feeds-germany': () => json(meteoalarm),
  });
  const { app } = await testApp({ fetchImpl });
  const to = (await app.inject({ url: '/api/weather?lat=43.65&lon=-79.38' })).json();
  assert.equal(to.alerts[0].event, 'Snowfall warning');
  assert.match(to.alertsSource, /Canada/);
  const de = (await app.inject({ url: '/api/weather?lat=48.78&lon=9.18' })).json();
  assert.equal(de.alerts.length, 1);
  assert.match(de.alertsSource, /MeteoAlarm/);
  assert.ok(!fetchImpl.calls.some((c) => c.url.includes('api.weather.gov/alerts')));
  await app.close();

  const nowhere = await testApp({ fetchImpl: mockFetch({ 'api.weather.gov/points': () => json({}, 404), 'nominatim.openstreetmap.org': () => json({ address: { country_code: 'jp' } }) }) });
  const jp = (await nowhere.app.inject({ url: '/api/weather?lat=35.68&lon=139.69' })).json();
  assert.equal(jp.alertsCovered, false);
  assert.equal(jp.alerts.length, 0);
  await nowhere.app.close();
});
