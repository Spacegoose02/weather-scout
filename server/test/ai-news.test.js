import { test } from 'node:test';
import assert from 'node:assert/strict';
import { testApp, mockFetch, cookieFrom } from './helpers.js';
import { newsContext, ageText } from '../src/newsctx.js';

const KEY = { ANTHROPIC_API_KEY: 'sk-test-key', ADMIN_USERNAME: 'admin', ADMIN_PASSWORD: 'password123' };
const RICHMOND = { lat: 37.55, lon: -77.46, place: 'Richmond, VA' };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const ago = (min) => new Date(Date.now() - min * 60_000);
const rss = (title, items) => `<?xml version="1.0"?><rss version="2.0"><channel><title>${title}</title>${items.map((i) => `<item><title>${i.title}</title><link>${i.link}</link><pubDate>${i.at.toUTCString()}</pubDate><description>${i.desc || ''}</description></item>`).join('')}</channel></rss>`;

const SPC = rss('NOAA Storm Prediction Center', [
  { title: 'SPC Tornado Watch 713', link: 'https://www.spc.noaa.gov/products/watch/ww0713.html', at: ago(6), desc: 'Tornado Watch for portions of Northwest Arkansas Eastern Oklahoma' },
  { title: 'SPC MD 2499', link: 'https://www.spc.noaa.gov/products/md/md2499.html', at: ago(5), desc: 'Severe potential...watch likely for parts of central and eastern Oklahoma' },
]);
const NHC = rss('NOAA National Hurricane Center (Eastern Pacific)', [
  { title: 'The Eastern North Pacific hurricane season runs from May 15th through November 30th.', link: 'https://www.nhc.noaa.gov/?epac', at: ago(1) },
]);
const AFD = '000\nFXUS61 KAKQ\nAFDAKQ\n\nArea Forecast Discussion\nNational Weather Service Wakefield VA\n200 PM EST Sat Dec 5 2026\n\n.KEY MESSAGES...\n1) Expect a decent rainfall starting Sunday afternoon.\n\n.DISCUSSION...\nA strong cold front crosses Monday morning with a line of showers.\n\n$$';
const HWO = '000\nFLUS41 KAKQ\nHWOAKQ\n\nHazardous Weather Outlook\nNational Weather Service Wakefield VA\n600 AM EST Sat Dec 5 2026\n\n.DAY ONE...This afternoon and tonight.\n\nHazardous weather is not expected at this time.\n\n$$';

function setup() {
  const bodies = [];
  const now = ago(60).toISOString();
  const fetchImpl = mockFetch({
    'api.anthropic.com/v1/messages': (u, opts) => {
      const body = JSON.parse(opts.body);
      bodies.push(body);
      return json({ id: 'msg_1', type: 'message', role: 'assistant', model: body.model, usage: { input_tokens: 1, output_tokens: 1 }, stop_reason: 'end_turn', content: [{ type: 'text', text: 'ok' }] });
    },
    'CurrentStorms.json': () => json({ activeStorms: [] }),
    'spcrss.xml': () => new Response(SPC),
    'index-ep.xml': () => new Response(NHC),
    'products/types/HWO/locations/AKQ': () => json({ '@graph': [{ id: 'hwo-1', issuanceTime: now }] }),
    'products/types/AFD/locations/AKQ': () => json({ '@graph': [{ id: 'afd-1', issuanceTime: now }] }),
    'products/types/PNS/locations/AKQ': () => json({ '@graph': [] }),
    'products/hwo-1': () => json({ id: 'hwo-1', issuanceTime: now, productText: HWO }),
    'products/afd-1': () => json({ id: 'afd-1', issuanceTime: now, productText: AFD }),
  });
  return { fetchImpl, bodies };
}
// An admin adds the suggested NHC (kid-safe) and SPC (grown-ups only) feeds.
async function start(fetchImpl) {
  const { app } = await testApp({ env: KEY, fetchImpl });
  const cookie = cookieFrom(await app.inject({ method: 'POST', url: '/api/auth/login', payload: { username: 'admin', password: 'password123' } }));
  for (const [url, kidSafe] of [['https://www.spc.noaa.gov/products/spcrss.xml', false], ['https://www.nhc.noaa.gov/index-ep.xml', true]]) {
    const res = await app.inject({ method: 'POST', url: '/api/admin/media', headers: { cookie }, payload: { kind: 'rss', url, kidSafe } });
    assert.equal(res.statusCode, 201, res.body);
  }
  return app;
}
const sysOf = (body) => body.system.map((b) => b.text).join('\n');
const ask = (payload) => ({ method: 'POST', url: '/api/ai/chat', payload: { messages: [{ role: 'user', content: "What's in the weather news?" }], ...payload } });

test('Ask Rocky reads the local NWS office products and the national news feed', async () => {
  const { fetchImpl, bodies } = setup();
  const app = await start(fetchImpl);
  const res = await app.inject(ask(RICHMOND));
  assert.equal(res.statusCode, 200);
  const sys = sysOf(bodies[0]);
  assert.match(sys, /what the forecasters are saying/);
  assert.match(sys, /From the local NWS office AKQ, which covers Richmond, VA \(https:\/\/www\.weather\.gov\/akq\)/);
  assert.match(sys, /- Forecast discussion, issued 1 hour ago: 1\) Expect a decent rainfall starting Sunday afternoon\./);
  assert.match(sys, /Full text \(start\): .*strong cold front crosses Monday morning/);
  assert.match(sys, /- Hazardous Weather Outlook, issued 1 hour ago: This afternoon and tonight/);
  assert.match(sys, /- "SPC MD 2499" \(NOAA Storm Prediction Center, 5 minutes ago\): Severe potential\.\.\.watch likely .* https:\/\/www\.spc\.noaa\.gov\/products\/md\/md2499\.html/);
  assert.match(sys, /- "SPC Tornado Watch 713" \(NOAA Storm Prediction Center, 6 minutes ago\)/);
  assert.match(sys, /"The Eastern North Pacific hurricane season runs from May 15th through November 30th\." \(NOAA National Hurricane Center \(Eastern Pacific\), 1 minute ago\) https/);
  assert.ok(sys.indexOf('SPC MD 2499') < sys.indexOf('Tornado Watch 713'), 'newest first');
  await app.close();
});

test('Kid Mode Rocky gets only kid-safe news, without the technical full text', async () => {
  const { fetchImpl, bodies } = setup();
  const app = await start(fetchImpl);
  await app.inject(ask({ ...RICHMOND, kidMode: true }));
  const sys = sysOf(bodies[0]);
  assert.match(sys, /Never retell anything scary or sad/);
  assert.match(sys, /Hazardous Weather Outlook/);
  assert.doesNotMatch(sys, /Forecast discussion/, 'the technical discussion is grown-ups only, like the card');
  assert.doesNotMatch(sys, /Full text/);
  assert.doesNotMatch(sys, /Tornado Watch 713|SPC MD/, 'the SPC feed is not kid-safe');
  assert.match(sys, /hurricane season runs from May 15th/);
  await app.close();
});

test('with no place picked, Rocky still gets the national news', async () => {
  const { fetchImpl, bodies } = setup();
  const app = await start(fetchImpl);
  await app.inject(ask({}));
  const sys = sysOf(bodies[0]);
  assert.match(sys, /No location was picked/);
  assert.match(sys, /SPC MD 2499/);
  assert.doesNotMatch(sys, /NWS office/);
  await app.close();
});

test('helpers: ages, broken feeds and quiet offices', () => {
  const now = Date.parse('2026-12-06T03:00:00Z');
  assert.equal(ageText('2026-12-06T02:59:30Z', now), '1 minute ago');
  assert.equal(ageText('2026-12-06T00:00:00Z', now), '3 hours ago');
  assert.equal(ageText('2026-12-03T03:00:00Z', now), '3 days ago');
  assert.equal(ageText(null, now), null);
  const down = newsContext({ office: null, stories: null, now });
  assert.match(down, /office products: could not be loaded/);
  assert.match(down, /news feeds: could not be loaded/);
  assert.match(newsContext({ office: { id: 'RNK', place: 'Salem, VA', link: 'https://www.weather.gov/rnk', products: [] }, stories: [], now }), /Local NWS office RNK \(covers Salem, VA\): nothing new in the last day/);
  const many = Array.from({ length: 20 }, (_, i) => ({ title: `Story ${i}`, link: `https://x.example/${i}`, source: 'X' }));
  assert.equal(newsContext({ stories: many, now }).match(/Story \d+/g).length, 12);
  assert.equal(newsContext({ stories: many, kid: true, now }).match(/Story \d+/g).length, 6);
});
