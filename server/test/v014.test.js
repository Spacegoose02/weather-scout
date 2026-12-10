// v0.14: kid citizen science, storm replay, weekly family recap, garden helper.
import test from 'node:test';
import assert from 'node:assert/strict';
import { testApp, cookieFrom } from './helpers.js';
import { compareReading, coverOf, fallingFromCode, reportLine, scienceStreak } from '../../shared/science.js';
import { cleanReading, modelView } from '../src/science.js';
import { gardenReport, frostLevel, mdFromWords, seasonPhase } from '../../shared/garden.js';
import { weatherRecap, recapDue, recapPush, recapEmail, familyLine } from '../src/recap.js';
import { framesBetween, frameUrl, recentStorm, FAMOUS, MAX_FRAMES } from '../src/replay.js';
import { normalizeWeek, sumHours } from '../src/week.js';

const H = 3600_000;
const ADMIN = { ADMIN_USERNAME: 'admin', ADMIN_PASSWORD: 'correct-horse-9' };

async function adminApp({ env = {}, ...opts } = {}) {
  const { app } = await testApp({ env: { ...ADMIN, ...env }, ...opts });
  const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { username: 'admin', password: 'correct-horse-9' } });
  const headers = { cookie: cookieFrom(login) };
  return { app, headers };
}

// ---- citizen science ---------------------------------------------------------------

test('science: readings are checked and tidied', () => {
  assert.deepEqual(cleanReading({ kind: 'rain', value: '0.256' }), { kind: 'rain', reading: { value: 0.26 } });
  assert.throws(() => cleanReading({ kind: 'rain', value: -1 }), /how much rain/);
  assert.throws(() => cleanReading({ kind: 'rain', value: 50 }), /how much rain/, 'over 20 inches is a typo');
  assert.equal(cleanReading({ kind: 'rain', value: 50, units: 'metric' }).reading.value, 50);
  assert.deepEqual(cleanReading({ kind: 'sky', cover: 'broken', clouds: ['cumulus', 'cumulus', 'nope'] }).reading, { cover: 'broken', clouds: ['cumulus'] });
  assert.throws(() => cleanReading({ kind: 'sky', cover: 'purple' }), /how much of the sky/);
  assert.throws(() => cleanReading({ kind: 'falling', type: 'frogs' }), /what is falling/);
  assert.throws(() => cleanReading({ kind: 'mood' }), /what you measured/);
});

test('science: comparing with the weather model', () => {
  let c = compareReading('rain', { value: 0.4 }, { precip24: 0.38 });
  assert.equal(c.match, true);
  assert.match(c.text, /0\.4 in.*0\.38 in.*match/);
  c = compareReading('rain', { value: 1.2 }, { precip24: 0.3 });
  assert.equal(c.match, false);
  assert.match(c.text, /more than/);
  assert.equal(compareReading('rain', { value: 0 }, { precip24: 0 }).match, true);
  assert.equal(compareReading('rain', { value: 0.2 }, { precip24: null }).match, null);
  assert.equal(compareReading('rain', { value: 6 }, { precip24: 5.5 }, 'metric').match, true);
  assert.equal(compareReading('snow', { value: 3 }, { snow24: 2.6 }).match, true);
  assert.equal(coverOf(95).id, 'overcast');
  assert.equal(coverOf(5).id, 'clear');
  assert.equal(compareReading('sky', { cover: 'broken' }, { cloud: 92 }).match, true, 'one class apart is close');
  assert.equal(compareReading('sky', { cover: 'clear' }, { cloud: 95 }).match, false);
  assert.equal(fallingFromCode(73), 'snow');
  assert.equal(fallingFromCode(66), 'freezing');
  assert.equal(fallingFromCode(2), 'none');
  assert.equal(compareReading('falling', { type: 'mix' }, { code: 71 }).match, true);
  assert.equal(compareReading('falling', { type: 'sleet' }, { code: 61 }).match, false);
  assert.match(reportLine('rain', { value: 0.25 }, { when: 'Dec 10, 7:05 AM' }), /^Rain: 0\.25 in in my gauge, read Dec 10/);
  assert.equal(scienceStreak(['2026-12-08', '2026-12-09', '2026-12-10'], '2026-12-10'), 3);
  assert.equal(scienceStreak(['2026-12-08', '2026-12-09'], '2026-12-10'), 2, 'still alive before today’s reading');
  assert.equal(scienceStreak(['2026-12-01'], '2026-12-10'), 0);
});

test('science: the model view sums the last 24 hours', () => {
  const now = Date.parse('2026-12-10T12:00:00Z');
  const hours = Array.from({ length: 48 }, (_, i) => ({ epoch: now - (47 - i) * H, precip: 0.05, snow: 0, cloud: 40 }));
  assert.equal(modelView('rain', { hours }, null, now).precip24, 1.2);
  assert.equal(modelView('sky', { hours }, null, now).cloud, 40);
  assert.equal(modelView('falling', null, { current: { code: 61 } }, now).code, 61);
});

test('science: sign in, send a reading, see the log, hand-off and the family list', async () => {
  const { app, headers } = await adminApp();
  const anon = await app.inject({ method: 'POST', url: '/api/science', payload: { kind: 'rain', value: 0.2, lat: 37.5, lon: -77.4 } });
  assert.equal(anon.statusCode, 401);
  const r = await app.inject({ method: 'POST', url: '/api/science', headers, payload: { kind: 'rain', value: 0, lat: 37.5412, lon: -77.4361, units: 'imperial' } });
  assert.equal(r.statusCode, 201, r.body);
  const o = r.json();
  assert.equal(o.kind, 'rain');
  assert.equal(o.lat, 37.54, 'rounded, not the front door');
  assert.equal(o.compare.match, true, 'dry gauge, dry model');
  assert.equal(o.share.name, 'CoCoRaHS');
  assert.match(o.share.line, /^Rain: 0 in/);
  const again = await app.inject({ method: 'POST', url: '/api/science', headers, payload: { kind: 'rain', value: 0.1, lat: 37.54, lon: -77.43 } });
  assert.equal(again.statusCode, 429);
  const sky = await app.inject({ method: 'POST', url: '/api/science', headers, payload: { kind: 'sky', cover: 'isolated', clouds: ['cumulus'], lat: 37.54, lon: -77.43 } });
  assert.equal(sky.statusCode, 201, sky.body);
  assert.equal(sky.json().share.name, 'NASA GLOBE Observer');
  const soon = await app.inject({ method: 'POST', url: '/api/science', headers, payload: { kind: 'sky', cover: 'clear', lat: 37.54, lon: -77.43 } });
  assert.equal(soon.statusCode, 429, 'one of each kind every few minutes');

  const list = (await app.inject({ url: '/api/science?lat=37.54&lon=-77.43', headers })).json();
  assert.equal(list.mine.length, 2);
  assert.equal(list.stats.total, 2);
  assert.equal(list.stats.days, 1);
  assert.equal(list.stats.byKind.sky, 1);
  assert.equal(list.family.length, 2);
  assert.equal(list.family[0].share, undefined, 'hand-offs are only for your own readings');
  assert.equal(list.leaderboard[0].n, 2);

  const del = await app.inject({ method: 'DELETE', url: `/api/science/${o.id}`, headers });
  assert.equal(del.statusCode, 200);
  assert.equal((await app.inject({ url: '/api/science', headers })).json().mine.length, 1);
  await app.close();
});

// ---- garden helper -----------------------------------------------------------------

const odds = {
  lastFreeze: { typical: 'April 8', latest: 'May 2', earliest: 'March 10', happens: 100 },
  firstFreeze: { typical: 'October 28', earliest: 'October 5', latest: 'November 25', happens: 100 },
};

test('garden: frost words, freeze dates and the season', () => {
  assert.equal(frostLevel(27), 'hard');
  assert.equal(frostLevel(31), 'freeze');
  assert.equal(frostLevel(35), 'frost');
  assert.equal(frostLevel(40), null);
  assert.equal(frostLevel(-1, true), 'freeze');
  assert.equal(mdFromWords('April 8'), '04-08');
  assert.equal(mdFromWords('nope'), null);
  const winter = seasonPhase(odds, '2026-12-10');
  assert.equal(winter.phase, 'planning');
  assert.equal(winter.daysToLastFreeze, 119);
  assert.match(winter.text, /April 8.*May 2/);
  assert.match(winter.seedStart, /February/);
  const summer = seasonPhase(odds, '2026-07-01');
  assert.equal(summer.phase, 'growing');
  assert.match(summer.text, /October 28/);
  assert.equal(seasonPhase({ firstFreeze: { happens: 10 } }, '2026-07-01').phase, 'mild');
});

test('garden: what to plant, frost tonight and watering', () => {
  const now = Date.parse('2026-04-20T18:00:00Z');
  const hours = Array.from({ length: 72 }, (_, i) => ({ epoch: now - (71 - i) * H, soil: 52 }));
  const week = { hours, past: Array.from({ length: 7 }, (_, i) => ({ date: `2026-04-1${i}`, precip: 0.1 })) };
  const daily = [
    { time: '2026-04-20', low: 40, precipTotal: 0, precipChance: 10 },
    { time: '2026-04-21', low: 31, precipTotal: 0.2, precipChance: 70 },
    { time: '2026-04-22', low: 48, precipTotal: 0, precipChance: 10 },
  ];
  const g = gardenReport({ week, daily, odds, today: '2026-04-20', now });
  assert.equal(g.frost.level, 'freeze');
  assert.equal(g.nights[0].low, 31, "tonight is tomorrow morning's low");
  // With hourly temperatures, tonight is the coldest hour from 6 PM to 10 AM.
  const hourly = Array.from({ length: 24 }, (_, i) => ({ time: `2026-04-2${i < 6 ? 0 : 1}T${String((18 + i) % 24).padStart(2, '0')}:00`, temp: i === 10 ? 27 : 40, epoch: 0 }));
  assert.equal(gardenReport({ week: { hours: hourly, past: [] }, daily, today: '2026-04-20', now }).nights[0].level, 'hard');
  assert.match(g.tip, /freeze tonight/);
  const crop = Object.fromEntries(g.crops.map((c) => [c.id, c]));
  assert.equal(crop.cool.ready, true);
  assert.equal(crop.roots.ready, true);
  assert.equal(crop.warm.ready, false);
  assert.match(crop.warm.why, /Soil needs 60/);
  assert.equal(g.water.status, 'water', '0.7 in this week, 0.2 on the way');
  assert.equal(g.season.phase, 'growing');
  const wet = gardenReport({ week: { hours, past: [{ precip: 1.4 }] }, daily: daily.map((d) => ({ ...d, low: 48 })), odds: null, today: '2026-04-20', now });
  assert.equal(wet.water.status, 'plenty');
  assert.equal(wet.frost, null);
  const cold = gardenReport({ week: { hours: hours.map((h) => ({ ...h, soil: 34 })), past: [] }, daily, odds, today: '2026-04-20', now });
  assert.equal(cold.water.status, 'dormant');
  assert.equal(cold.crops.every((c) => !c.ready), true);
});

test('garden: the endpoint answers with the week, forecast and season odds', async () => {
  const { app } = await testApp();
  const r = await app.inject({ url: '/api/garden?lat=37.54&lon=-77.43' });
  assert.equal(r.statusCode, 200, r.body);
  const g = r.json();
  assert.equal(g.nights.length, 3);
  assert.equal(g.crops.length, 4);
  assert.ok(g.water.text);
  await app.close();
});

// ---- weekly recap ------------------------------------------------------------------

test('recap: the week in weather and Sunday timing', () => {
  const week = {
    past: [
      { date: '2026-12-03', high: 50, low: 30, precip: 0, snow: 0, gust: 20 },
      { date: '2026-12-04', high: 62, low: 41, precip: 0.6, snow: 0, gust: 35 },
      { date: '2026-12-05', high: 45, low: 28, precip: 0.5, snow: 0, gust: 15 },
    ],
  };
  const w = weatherRecap(week, { units: { temp: '°F' }, daily: [{ time: '2026-12-10', high: 50, low: 40 }, { time: '2026-12-11', high: 48, low: 30, precipChance: 10 }] });
  assert.match(w.headline, /soggy week: 1\.1 in/);
  assert.equal(w.facts.find((f) => f.id === 'hot').text, '62°F on Friday');
  assert.equal(w.facts.find((f) => f.id === 'cold').text, '28°F Saturday morning');
  assert.match(w.ahead.text, /freeze Friday night \(30°F\)/);
  assert.equal(weatherRecap({ past: [] }, null), null);
  // 2026-12-13 is a Sunday.
  assert.equal(recapDue(0, Date.parse('2026-12-13T18:00:00Z')), '2026-12-13');
  assert.equal(recapDue(0, Date.parse('2026-12-13T16:00:00Z')), null, 'not before 5 PM');
  assert.equal(recapDue(0, Date.parse('2026-12-13T21:30:00Z')), null, 'not in quiet hours');
  assert.equal(recapDue(-5 * 3600, Date.parse('2026-12-13T23:00:00Z')), '2026-12-13', '6 PM in New York');
  assert.equal(recapDue(0, Date.parse('2026-12-14T18:00:00Z')), null, 'Monday');
  const fam = { people: [{ name: 'Sam', badges: ['sci-first', 'bingo'], journal: 3, science: 2, reports: 0 }], totals: { badges: 2, journal: 3, science: 2, reports: 0 } };
  assert.equal(familyLine(fam), 'The family logged 2 badges, 3 journal pages, 2 science readings.');
  const p = recapPush({ weather: w, family: fam }, 'Home');
  assert.equal(p.title, '📬 Your week in weather for Home');
  assert.match(p.body, /soggy.*2 badges.*Next week/);
  const mail = recapEmail({ weather: w, family: { ...fam, people: [{ ...fam.people[0], name: '<Sam>' }] } }, { name: 'Grandma', place: 'Richmond', manage: 'https://wx/m' });
  assert.match(mail.text, /^Hi Grandma,/);
  assert.ok(mail.html.includes('&lt;Sam&gt;'), 'names are escaped');
});

test('recap: the card shows the family only when signed in, and the Sunday push and email go out once', async () => {
  const sent = [];
  const mails = [];
  const mailTransport = { sendMail: async (m) => { mails.push(m); return { messageId: '1' }; } };
  const { app, headers } = await adminApp({
    env: { SMTP_HOST: 'smtp.example.com', EMAIL_FROM: 'wx@example.com', PUBLIC_URL: 'https://wx.example/' },
    pushSend: async (s, p) => sent.push(JSON.parse(p)),
    mailTransport,
  });
  await app.inject({ method: 'POST', url: '/api/science', headers, payload: { kind: 'falling', type: 'none', lat: 37.54, lon: -77.43 } });
  const guest = (await app.inject({ url: '/api/recap?lat=37.54&lon=-77.43' })).json();
  assert.ok(guest.weather);
  assert.equal(guest.family, null);
  const mine = (await app.inject({ url: '/api/recap?lat=37.54&lon=-77.43', headers })).json();
  assert.equal(mine.family.totals.science, 1);

  const sub = { endpoint: 'https://push.example/send/recap', keys: { p256dh: 'BPublicKey', auth: 'authsecret' } };
  const s = await app.inject({ method: 'POST', url: '/api/push/subscribe', payload: { subscription: sub, place: { name: 'Home', lat: 37.54, lon: -77.43 }, levels: [], units: 'imperial', rules: { recap: true } } });
  assert.equal(s.statusCode, 201, s.body);
  assert.equal(s.json().rules.recap, true);
  // The fake forecast is on UTC-5: Sunday 6 PM there.
  const sunday = Date.parse('2026-12-13T23:00:00Z');
  let r = await app.push.checkRules(app.pushForecast, null, sunday);
  assert.equal(r.sent, 1);
  assert.match(sent[0].title, /Your week in weather for Home/);
  r = await app.push.checkRules(app.pushForecast, null, sunday + 30 * 60_000);
  assert.equal(r.sent, 0, 'once a week');
  r = await app.push.checkRules(app.pushForecast, null, Date.parse('2026-12-14T23:00:00Z'));
  assert.equal(r.sent, 0, 'not on Monday');

  const add = await app.inject({ method: 'POST', url: '/api/admin/email-alerts', headers, payload: { email: 'grandma@example.com', name: 'Grandma', kinds: ['recap'], place: { lat: 37.54, lon: -77.43, name: 'Richmond, VA' } } });
  assert.equal(add.statusCode, 201, add.body);
  const rows = app.emailAlerts.db.prepare('SELECT * FROM email_recipients').all();
  let m = await app.emailAlerts.checkRecaps(rows, sunday);
  assert.equal(m.sent, 1);
  assert.match(mails[0].subject, /Your week in weather in Richmond, VA/);
  assert.match(mails[0].headers['List-Unsubscribe'], /email-alerts\/manage/);
  m = await app.emailAlerts.checkRecaps(rows, sunday + 60_000);
  assert.equal(m.sent, 0);
  // A recap-only person gets no warnings.
  const before = mails.length;
  await app.emailAlerts.check(app.pushAlerts);
  assert.equal(mails.length, before);
  await app.close();
});

// ---- storm replay ------------------------------------------------------------------

test('replay: frames from the radar archive', () => {
  assert.match(frameUrl(Date.parse('2020-08-10T17:00:00Z')), /ridge::USCOMP-N0Q-202008101700\/\{z\}/);
  assert.match(frameUrl(Date.parse('2005-08-29T12:00:00Z')), /USCOMP-N0R-200508291200/, '4-bit mosaic before Nov 2010');
  const f = framesBetween(Date.parse('2020-08-10T12:02:00Z'), Date.parse('2020-08-11T00:00:00Z'));
  assert.ok(f.length <= MAX_FRAMES && f.length > 20);
  assert.equal(f[0].time, '2020-08-10T12:05:00.000Z');
  assert.ok(f.every((x) => new Date(x.time).getUTCMinutes() % 5 === 0));
  const short = framesBetween(Date.parse('2013-05-20T19:00:00Z'), Date.parse('2013-05-20T20:00:00Z'));
  assert.equal(short.length, 13, 'every 5 minutes for a short window');
  for (const s of FAMOUS) {
    assert.ok(s.steps.every((st) => st.at >= s.start && st.at <= s.end), `${s.id} steps fit its window`);
    assert.ok(s.steps.every((st) => st.adult && (!s.kidSafe || st.kid)), `${s.id} is told for its audience`);
  }
});

test('replay: the wettest stretch near you this week', () => {
  const now = Date.parse('2026-12-10T12:00:00Z');
  const hours = Array.from({ length: 7 * 24 }, (_, i) => {
    const epoch = now - (7 * 24 - 1 - i) * H;
    const fromPeak = Math.abs(epoch - (now - 50 * H)) / H;
    return { epoch, time: new Date(epoch).toISOString().slice(0, 16), precip: fromPeak <= 2 ? 0.3 - fromPeak * 0.1 : 0, snow: 0 };
  });
  const s = recentStorm({ hours }, { now });
  assert.equal(s.id, 'recent');
  assert.equal(s.steps.length, 3);
  assert.match(s.steps[1].kid, /0\.3 in in just one hour/);
  assert.equal(Date.parse(s.start), now - 54 * H);
  assert.equal(recentStorm({ hours: hours.map((h) => ({ ...h, precip: 0 })) }, { now }), null, 'a dry week has no replay');
});

test('replay: endpoints', async () => {
  const { app } = await testApp();
  const kid = (await app.inject({ url: '/api/replay/storms?kid=1' })).json().storms;
  const all = (await app.inject({ url: '/api/replay/storms' })).json().storms;
  assert.ok(kid.length < all.length);
  assert.ok(kid.every((s) => s.kidSafe && s.frames.length));
  const fr = await app.inject({ url: '/api/replay/frames?start=2016-01-22T12:00:00Z&hours=24' });
  assert.equal(fr.statusCode, 200);
  assert.ok(fr.json().frames.length > 20 && fr.json().frames.length <= MAX_FRAMES);
  assert.equal((await app.inject({ url: '/api/replay/frames?start=1990-01-01T00:00:00Z' })).statusCode, 400);
  assert.equal((await app.inject({ url: '/api/replay/frames?start=2099-01-01T00:00:00Z' })).statusCode, 400);
  const outside = (await app.inject({ url: '/api/replay/recent?lat=51.5&lon=-0.1' })).json();
  assert.equal(outside.outside, true);
  await app.close();
});

test('week: one call, split into last week, today and next week', () => {
  const now = Date.parse('2026-12-10T17:00:00Z');
  const days = Array.from({ length: 15 }, (_, i) => new Date(Date.parse('2026-12-03T12:00:00Z') + i * 86_400_000).toISOString().slice(0, 10));
  const raw = {
    utc_offset_seconds: -18000,
    daily: { time: days, temperature_2m_max: days.map(() => 50), precipitation_sum: days.map(() => 0.1) },
    hourly: { time: ['2026-12-10T10:00', '2026-12-10T11:00'], precipitation: [0.2, 0.3] },
  };
  const w = normalizeWeek(raw, now);
  assert.equal(w.today, '2026-12-10');
  assert.equal(w.past.length, 7);
  assert.equal(w.past.at(-1).date, '2026-12-09');
  assert.equal(w.next.length, 7);
  assert.equal(w.hours[0].epoch, Date.parse('2026-12-10T15:00:00Z'));
  assert.equal(sumHours(w.hours, 'precip', 0, now), 0.5);
});
