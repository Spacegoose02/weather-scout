import { test } from 'node:test';
import assert from 'node:assert/strict';
import { testApp, mockFetch } from './helpers.js';
import { severeContext, nearestArea, activeMcds, spcTime } from '../src/severectx.js';
import { normalizeOutlook } from '../src/providers/severe.js';

const KEY = { ANTHROPIC_API_KEY: 'sk-test-key' };
const SALEM = { lat: 37.293, lon: -80.055 };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const box = (w, s, e, n) => ({ type: 'Polygon', coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] });
const feat = (LABEL, geometry, extra = {}) => ({ type: 'Feature', geometry, properties: { LABEL, VALID: '202612061200', EXPIRE: '202612071200', ...extra } });
const fc = (...features) => ({ type: 'FeatureCollection', features });

// Day 1: Salem in Marginal, a Slight area starting ~45 miles east, Enhanced over the Carolinas.
const DAY1 = fc(
  feat('TSTM', box(-90, 30, -70, 42)),
  feat('MRGL', box(-82, 34, -74, 39)),
  feat('SLGT', box(-79.2, 34.5, -75, 38.5)),
  feat('ENH', box(-80, 34, -77, 35.5)),
);
const DAY2 = fc(feat('TSTM', box(-90, 30, -70, 42)), feat('SLGT', box(-82, 35, -77, 39)));
const DAY3 = fc(feat('TSTM', box(-90, 30, -70, 42)));
const PROB = {
  'day1otlk_torn': fc(feat('0.02', box(-82, 35, -77, 39)), feat('0.05', box(-80, 34, -77, 35.5))),
  'day1otlk_hail': fc(feat('0.05', box(-82, 34, -74, 39))),
  'day1otlk_wind': fc(feat('0.05', box(-82, 34, -74, 39)), feat('0.15', box(-80.5, 36, -76, 38.5)), feat('SIGN', box(-80.5, 37, -79.5, 38))),
  'day2otlk_torn': fc(),
  'day2otlk_hail': fc(feat('0.05', box(-82, 35, -77, 39))),
  'day2otlk_wind': fc(feat('0.15', box(-82, 35, -77, 39))),
  'day3otlk_prob': fc(),
};
const in1h = new Date(Date.now() + 3600_000).toISOString();
const MCDS = {
  mcds: [
    { spcurl: 'https://www.spc.noaa.gov/products/md/2026/md2481.html', year: 2026, utc_issue: new Date(Date.now() - 1800_000).toISOString(), utc_expire: in1h, product_num: 2481, concerning: 'SEVERE POTENTIAL...WATCH POSSIBLE', watch_confidence: 40, most_prob_tornado: null, most_prob_hail: null, most_prob_gust: '55-70 MPH' },
    { spcurl: 'https://www.spc.noaa.gov/products/md/2026/md1200.html', year: 2026, utc_issue: '2026-06-01T20:00:00Z', utc_expire: '2026-06-01T22:00:00Z', product_num: 1200, concerning: 'SEVERE THUNDERSTORM WATCH 400', watch_confidence: null },
  ],
};

function setup({ spcDown = false, mcdDown = false } = {}) {
  const bodies = [];
  const fetchImpl = mockFetch({
    'api.anthropic.com/v1/messages': (u, opts) => {
      const body = JSON.parse(opts.body);
      bodies.push(body);
      return json({ id: 'msg_1', type: 'message', role: 'assistant', model: body.model, usage: { input_tokens: 1, output_tokens: 1 }, stop_reason: 'end_turn', content: [{ type: 'text', text: 'ok' }] });
    },
    'CurrentStorms.json': () => json({ activeStorms: [] }),
    'spcmcd.py': (u) => (mcdDown ? json({}, 503) : json(MCDS)),
    'spc.noaa.gov/products/outlook/': (u) => {
      if (spcDown) return json({}, 503);
      const name = u.match(/(day\dotlk_\w+)\.lyr/)[1];
      if (name.endsWith('_cat')) return json({ day1otlk_cat: DAY1, day2otlk_cat: DAY2, day3otlk_cat: DAY3 }[name]);
      return json(PROB[name] || fc());
    },
  });
  return { fetchImpl, bodies };
}
const sysOf = (body) => body.system.map((b) => b.text).join('\n');
const ask = (payload) => ({ method: 'POST', url: '/api/ai/chat', payload: { messages: [{ role: 'user', content: 'Is Salem in a level 2 risk tomorrow?' }], ...payload } });

test('Ask Rocky gets the SPC Day 1-3 risk level, chances and mesoscale discussions for the place', async () => {
  const { fetchImpl, bodies } = setup();
  const { app } = await testApp({ env: KEY, fetchImpl });
  const res = await app.inject(ask({ ...SALEM, place: 'Salem, VA' }));
  assert.equal(res.statusCode, 200);
  const sys = sysOf(bodies[0]);
  assert.match(sys, /exact level name and number/);
  assert.match(sys, /Day 1 \[valid Sun, Dec 6, 7 AM to Mon, Dec 7, 7 AM local time\]: Salem, VA is in Marginal risk, level 1 of 5; highest anywhere in the US: Enhanced risk, level 3 of 5; nearest Slight \(level 2\) area is about 4\d miles east; nearest Enhanced \(level 3\) area is about 1\d\d miles south/);
  assert.ok(fetchImpl.calls.some((c) => /spcmcd\.py\?lat=37\.29\d*&lon=-80\.0\d+/.test(c.url)), 'discussions looked up at the place');
  assert.match(sys, /tornado 2%, large hail \(1 inch\+\) 5%, damaging wind \(58 mph\+\) 15% \(hatched: very strong gusts \(75 mph\+\) possible\)/);
  assert.match(sys, /Day 2 .*: Salem, VA is in Slight risk, level 2 of 5; that is the highest risk anywhere that day; chance within 25 miles here: tornado under 2%, large hail \(1 inch\+\) 5%, damaging wind \(58 mph\+\) 15%/);
  assert.match(sys, /Day 3.*: Salem, VA is in general thunderstorms only \(below level 1; no severe risk outlined\); no severe risk is outlined anywhere in the US that day; chance within 25 miles here: any severe weather under 5%/);
  assert.match(sys, /SPC Mesoscale Discussion 2481 covers Salem, VA; concerning: severe potential\.\.\.watch possible; chance a watch is issued: 40%; most probable: gusts 55-70 mph/);
  assert.doesNotMatch(sys, /Discussion 1200/, 'expired discussions are left out');
  await app.close();
});

test('Kid Mode Rocky is told to explain the risk level gently', async () => {
  const { fetchImpl, bodies } = setup();
  const { app } = await testApp({ env: KEY, fetchImpl });
  await app.inject(ask({ ...SALEM, place: 'Salem, VA', kidMode: true }));
  const sys = sysOf(bodies[0]);
  assert.match(sys, /Rocky the raccoon/);
  assert.match(sys, /storm risk level \(1 to 5\)/);
  assert.match(sys, /Salem, VA is in Marginal risk, level 1 of 5/);
  await app.close();
});

test('a broken SPC feed is said plainly, and places outside the US get no SPC level', async () => {
  let { fetchImpl, bodies } = setup({ spcDown: true, mcdDown: true });
  let { app } = await testApp({ env: KEY, fetchImpl });
  await app.inject(ask({ ...SALEM, place: 'Salem, VA' }));
  assert.match(sysOf(bodies[0]), /severe thunderstorm outlooks.*could not be loaded right now, so you cannot say what the risk level is/);
  await app.close();

  ({ fetchImpl, bodies } = setup());
  ({ app } = await testApp({ env: KEY, fetchImpl }));
  await app.inject(ask({ lat: 51.5, lon: -0.12, place: 'London' }));
  assert.match(sysOf(bodies[0]), /only cover the lower 48 US states/);
  assert.ok(!fetchImpl.calls.some((c) => c.url.includes('spc.noaa.gov')), 'no SPC fetch outside the US');
  await app.close();
});

test('helpers: nearest higher-risk area, active discussions, SPC times', () => {
  const day1 = normalizeOutlook(DAY1, 1);
  const n = nearestArea(day1, SALEM, 'SLGT');
  assert.equal(n.dir, 'east');
  assert.ok(n.miles > 40 && n.miles < 60, `${n.miles}`);
  assert.equal(nearestArea(normalizeOutlook(DAY3, 3), SALEM, 'MRGL'), null);
  assert.deepEqual(activeMcds(MCDS).map((m) => m.num), [2481]);
  assert.equal(activeMcds(null).length, 0);
  assert.equal(spcTime('202612061200'), 'Dec 6 12:00 UTC');
  assert.equal(spcTime('2026-12-07T12:00:00Z'), 'Dec 7 12:00 UTC');
  assert.equal(spcTime('202612071200', 'America/Chicago'), 'Mon, Dec 7, 6 AM');
  assert.equal(spcTime('junk'), null);
  // No MCD lookup at all: the context says so rather than "none".
  assert.match(severeContext({ place: { name: 'X' }, spc: { days: [{ day: 1, here: 'NONE', top: 'NONE', nearby: [], probs: {} }], mcds: null } }), /Mesoscale discussions: could not be loaded/);
});
