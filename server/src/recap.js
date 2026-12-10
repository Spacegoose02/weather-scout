// Weekly family recap: how the last 7 days went (warmest, coldest, rain, snow,
// wind), what the family did in the app (badges, journal pages, science
// readings, weather reports), and a look at the week ahead. Shown as a
// dashboard card, sent as a Sunday-evening push (personal alert "recap") and
// emailed to family on the email list who ticked "Weekly family recap".
import { niceDays } from '../../shared/niceday.js';

const DAY = 86_400_000;
export const RECAP_HOUR = 17; // Sunday 5 PM local, until quiet hours at 9 PM
const RECAP_UNTIL = 21;
const WEEKDAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const weekday = (date) => WEEKDAY[new Date(`${date}T12:00:00Z`).getUTCDay()];
const firstName = (s) => (s || 'Someone').split(/\s+/)[0];

// Is it Sunday evening at the place? (Local date, from its UTC offset.)
export function recapDue(offsetSeconds, now = Date.now()) {
  const d = new Date(now + (offsetSeconds || 0) * 1000);
  const h = d.getUTCHours();
  return d.getUTCDay() === 0 && h >= RECAP_HOUR && h < RECAP_UNTIL ? d.toISOString().slice(0, 10) : null;
}

const pick = (rows, f, better) => rows.reduce((a, r) => (r[f] == null ? a : a == null || better(r[f], a[f]) ? r : a), null);

// The weather half, from the week data (normalized by week.js) and the forecast.
export function weatherRecap(week, fc, units = 'imperial') {
  const metric = units === 'metric';
  const past = week?.past || [];
  if (!past.length) return null;
  const hot = pick(past, 'high', (a, b) => a > b);
  const cold = pick(past, 'low', (a, b) => a < b);
  const windy = pick(past, 'gust', (a, b) => a > b);
  const rain = past.reduce((s, d) => s + (d.precip || 0), 0);
  const snow = past.reduce((s, d) => s + (d.snow || 0), 0);
  const wetDays = past.filter((d) => (d.precip || 0) >= (metric ? 0.3 : 0.01)).length;
  const t = metric ? '°C' : '°F';
  const p = metric ? 'mm' : 'in';
  const s = metric ? 'cm' : 'in';
  const w = metric ? 'km/h' : 'mph';
  const r1 = (n) => Math.round(n * (metric ? 1 : 100)) / (metric ? 1 : 100);
  const facts = [];
  if (hot) facts.push({ id: 'hot', emoji: '🌡️', label: 'Warmest', text: `${Math.round(hot.high)}${t} on ${weekday(hot.date)}` });
  if (cold) facts.push({ id: 'cold', emoji: '🥶', label: 'Coldest', text: `${Math.round(cold.low)}${t} ${weekday(cold.date)} morning` });
  facts.push({ id: 'rain', emoji: '🌧️', label: 'Rain', text: rain > 0 ? `${r1(rain)} ${p} on ${wetDays} day${wetDays === 1 ? '' : 's'}` : 'None at all' });
  if (snow > 0) facts.push({ id: 'snow', emoji: '❄️', label: 'Snow', text: `${Math.round(snow * 10) / 10} ${s}` });
  if (windy) facts.push({ id: 'wind', emoji: '💨', label: 'Windiest', text: `Gusts to ${Math.round(windy.gust)} ${w} on ${weekday(windy.date)}` });

  let headline;
  if (snow >= (metric ? 5 : 2)) headline = `A snowy week: ${Math.round(snow * 10) / 10} ${s} of snow!`;
  else if (rain >= (metric ? 25 : 1)) headline = `A soggy week: ${r1(rain)} ${p} of rain.`;
  else if (wetDays === 0) headline = 'A dry week: not a drop of rain.';
  else if (hot && cold && hot.high - cold.low >= (metric ? 22 : 40)) headline = `A roller-coaster week, from ${Math.round(cold.low)}${t} to ${Math.round(hot.high)}${t}.`;
  else headline = `A mixed week, with ${wetDays} wet day${wetDays === 1 ? '' : 's'}.`;

  // The week ahead: best day, rainy days and any freeze.
  let ahead = null;
  if (fc?.daily?.length) {
    const nice = niceDays(fc, { days: 7 });
    const rainy = fc.daily.slice(1, 8).filter((d) => (d.precipChance ?? 0) >= 60);
    const freeze = fc.daily.slice(1, 8).find((d) => d.low != null && d.low <= (metric ? 0 : 32));
    const parts = [];
    if (nice.best) parts.push(`${weekday(nice.best.date)} looks best (${nice.best.tier.label.toLowerCase()}, ${nice.best.score}/100)`);
    if (rainy.length) parts.push(`rain likely ${rainy.slice(0, 3).map((d) => weekday(d.time)).join(', ')}`);
    else parts.push('no big rain days');
    if (freeze) parts.push(`a freeze ${weekday(freeze.time)} night (${Math.round(freeze.low)}${t})`);
    ahead = { best: nice.best ? { date: nice.best.date, day: weekday(nice.best.date), score: nice.best.score, tier: nice.best.tier.label } : null, text: `Next week: ${parts.join(', ')}.` };
  }
  return { from: past[0].date, to: past.at(-1).date, headline, facts, ahead, totals: { rain: r1(rain), snow: Math.round(snow * 10) / 10, wetDays } };
}

// The family half: who did what in the app between two times (epoch ms).
export function familyActivity(db, { from, to, fromDay, toDay, science }) {
  const people = new Map();
  const add = (userId, name, field, n = 1) => {
    if (!people.has(userId)) people.set(userId, { name: firstName(name), badges: [], journal: 0, science: 0, reports: 0 });
    const p = people.get(userId);
    if (field === 'badges') p.badges.push(n);
    else p[field] += n;
  };
  const tableExists = (t) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(t);
  if (tableExists('kid_data')) {
    for (const r of db.prepare('SELECT k.user_id, k.data, u.display_name FROM kid_data k JOIN users u ON u.id = k.user_id').all()) {
      let data = {};
      try {
        data = JSON.parse(r.data || '{}');
      } catch {
        data = {};
      }
      for (const [id, day] of Object.entries(data.badges || {})) if (day >= fromDay && day <= toDay) add(r.user_id, r.display_name, 'badges', id);
    }
  }
  if (tableExists('journal_entries')) {
    for (const r of db.prepare('SELECT j.user_id, u.display_name, COUNT(*) AS n FROM journal_entries j JOIN users u ON u.id = j.user_id WHERE j.day >= ? AND j.day <= ? GROUP BY j.user_id').all(fromDay, toDay)) add(r.user_id, r.display_name, 'journal', r.n);
  }
  if (tableExists('crowd_reports')) {
    for (const r of db.prepare('SELECT c.user_id, u.display_name, COUNT(*) AS n FROM crowd_reports c JOIN users u ON u.id = c.user_id WHERE c.created_at >= ? AND c.created_at < ? GROUP BY c.user_id').all(from, to)) add(r.user_id, r.display_name, 'reports', r.n);
  }
  for (const r of science?.between(from, to) || []) add(r.user_id, r.display_name, 'science');
  const list = [...people.values()].filter((p) => p.badges.length || p.journal || p.science || p.reports);
  const totals = list.reduce((t, p) => ({ badges: t.badges + p.badges.length, journal: t.journal + p.journal, science: t.science + p.science, reports: t.reports + p.reports }), { badges: 0, journal: 0, science: 0, reports: 0 });
  return { people: list.sort((a, b) => (b.badges.length + b.journal + b.science) - (a.badges.length + a.journal + a.science)), totals };
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// One line about the family, for the push and the email subject area.
export function familyLine(family) {
  if (!family?.people?.length) return '';
  const t = family.totals;
  const bits = [];
  if (t.badges) bits.push(plural(t.badges, 'badge'));
  if (t.journal) bits.push(plural(t.journal, 'journal page'));
  if (t.science) bits.push(plural(t.science, 'science reading'));
  if (t.reports) bits.push(plural(t.reports, 'weather report'));
  return bits.length ? `The family logged ${bits.join(', ')}.` : '';
}

export function recapPush(recap, place) {
  const w = recap.weather;
  const where = place ? ` for ${place}` : '';
  return {
    title: `📬 Your week in weather${where}`,
    body: [w?.headline, familyLine(recap.family), w?.ahead?.text].filter(Boolean).join(' '),
    tag: 'recap',
    url: '/?recap=1',
    requireInteraction: false,
  };
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function recapEmail(recap, { name = '', place = '', appUrl = '', manage = '' } = {}) {
  const w = recap.weather;
  const f = recap.family;
  const subject = `📬 Your week in weather${place ? ` in ${place}` : ''}`;
  const lines = [
    name ? `Hi ${name},` : 'Hi,',
    '',
    w ? w.headline : 'Here is your week.',
    ...(w?.facts || []).map((x) => `${x.label}: ${x.text}`),
    '',
    ...(f?.people?.length ? ['What the family did:', ...f.people.map((p) => `${p.name}: ${[p.badges.length && plural(p.badges.length, 'badge'), p.journal && plural(p.journal, 'journal page'), p.science && plural(p.science, 'science reading'), p.reports && plural(p.reports, 'weather report')].filter(Boolean).join(', ')}`), ''] : []),
    w?.ahead?.text || '',
    '',
    appUrl ? `Open Weather Scout: ${appUrl}` : '',
    manage ? `Change or stop these emails: ${manage}` : '',
  ];
  const html = `<div style="font-family:system-ui,sans-serif;max-width:560px">
<h2 style="margin:0 0 8px">🦝 ${esc(w ? w.headline : 'Your week in weather')}</h2>
${place ? `<p style="color:#555;margin:0 0 12px">${esc(place)}</p>` : ''}
<table style="border-collapse:collapse">${(w?.facts || []).map((x) => `<tr><td style="padding:4px 12px 4px 0">${x.emoji} <b>${esc(x.label)}</b></td><td>${esc(x.text)}</td></tr>`).join('')}</table>
${f?.people?.length ? `<h3>What the family did</h3><ul>${f.people.map((p) => `<li><b>${esc(p.name)}</b>: ${esc([p.badges.length && plural(p.badges.length, 'badge'), p.journal && plural(p.journal, 'journal page'), p.science && plural(p.science, 'science reading'), p.reports && plural(p.reports, 'weather report')].filter(Boolean).join(', '))}</li>`).join('')}</ul>` : ''}
${w?.ahead ? `<p><b>${esc(w.ahead.text)}</b></p>` : ''}
${appUrl ? `<p><a href="${esc(appUrl)}">Open Weather Scout</a></p>` : ''}
${manage ? `<p style="color:#777;font-size:12px"><a href="${esc(manage)}">Change or stop these emails</a></p>` : ''}
</div>`;
  return { subject, text: lines.filter((l, i, a) => !(l === '' && a[i - 1] === '')).join('\n'), html, manage };
}

// Everything for one place. `week`, `forecast`: cached loaders; `withFamily`: include the family half.
export async function buildRecap({ l, week, forecast, db, science, withFamily = true, now = Date.now() }) {
  const [wk, fc] = await Promise.all([week(l).catch(() => null), forecast(l).catch(() => null)]);
  const weather = weatherRecap(wk, fc, l.units);
  const offset = fc?.utcOffsetSeconds ?? wk?.utcOffsetSeconds ?? 0;
  const today = new Date(now + offset * 1000).toISOString().slice(0, 10);
  const fromDay = new Date(Date.parse(`${today}T00:00:00Z`) - 7 * DAY).toISOString().slice(0, 10);
  const family = withFamily ? familyActivity(db, { from: now - 7 * DAY, to: now + 60_000, fromDay, toDay: today, science }) : null;
  return { weather, family, today, utcOffsetSeconds: offset };
}

export function registerRecap(app, { db, science, week, forecast, latLonSchema, loc }) {
  app.get('/api/recap', { schema: latLonSchema }, async (req) => {
    const l = loc(req.query);
    // The family half is only for people signed in to this server.
    return buildRecap({ l, week, forecast, db, science, withFamily: !!req.user });
  });
}
