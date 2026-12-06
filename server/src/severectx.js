// The Storm Prediction Center picture for one place, for Ask Rocky:
// - the Day 1-3 categorical outlook (the 1-5 risk level) here, and the highest anywhere
// - the nearest higher-risk area when the place sits just outside one
// - Day 1-2 tornado, hail and wind chances (and Day 3 "any severe") here
// - active mesoscale discussions that cover the place
// All public NOAA data, from the same cached SPC layers the map, cards and Chase Day use.
import { fetchJson } from './cache.js';
import * as severe from './providers/severe.js';
import { SPC_PROB, probSummary, miles, direction } from './chaser.js';
import { CAT_ORDER, CAT_NAME, catLevel, outlookSummary } from '../../shared/outlook.js';

const MIN = 60_000;
const PROB_KINDS = { 1: ['torn', 'hail', 'wind'], 2: ['torn', 'hail', 'wind'], 3: ['prob'] };
// Mesoscale discussions that contain a point (IEM keeps every SPC MCD with its polygon).
export const MCD_AT = (l) => `https://mesonet.agron.iastate.edu/json/spcmcd.py?lat=${l.lat.toFixed(3)}&lon=${l.lon.toFixed(3)}`;

const LEVEL_TEXT = (label) => {
  const n = catLevel(label);
  if (!label || label === 'NONE') return 'no severe risk (not even general thunder)';
  if (label === 'TSTM') return 'general thunderstorms only (below level 1; no severe risk outlined)';
  return `${CAT_NAME[label]} risk, level ${n} of 5`;
};

// "202612061200" or ISO -> "Dec 6 12:00 UTC", or "Sun Dec 6, 7 AM" in the place's time zone.
export function spcTime(v, timeZone) {
  if (!v) return null;
  const s = String(v);
  const m = s.match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})$/);
  const d = new Date(m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:00Z` : s);
  if (Number.isNaN(d.getTime())) return null;
  if (timeZone) {
    try {
      return d.toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone }).replace(':00', '');
    } catch { /* unknown zone: fall back to UTC */ }
  }
  return `${d.toLocaleString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })} ${d.toISOString().slice(11, 16)} UTC`;
}

// How far to the edge of the nearest area at `label` or higher, as { miles, dir }.
// A flat-earth projection around the place is plenty for a few hundred miles.
export function nearestArea(outlook, home, label) {
  const k = 69.17;
  const cos = Math.cos((home.lat * Math.PI) / 180);
  const xy = ([lon, lat]) => [(lon - home.lon) * cos * k, (lat - home.lat) * k];
  let best = null;
  for (const f of outlook?.features || []) {
    if (CAT_ORDER.indexOf(f.properties?.label) < CAT_ORDER.indexOf(label) || !f.geometry) continue;
    const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates : [];
    for (const rings of polys) {
      const ring = (rings[0] || []).map(xy);
      for (let i = 1; i < ring.length; i += 1) {
        const [ax, ay] = ring[i - 1];
        const [bx, by] = ring[i];
        const dx = bx - ax;
        const dy = by - ay;
        const len = dx * dx + dy * dy;
        const t = len ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len)) : 0;
        const px = ax + t * dx;
        const py = ay + t * dy;
        const d = Math.hypot(px, py);
        if (!best || d < best.d) best = { d, px, py };
      }
    }
  }
  if (!best) return null;
  return { miles: Math.round(best.d), dir: direction(home, { lat: home.lat + best.py / k, lon: home.lon + best.px / (cos * k) }) };
}

// Keep the discussions that are still in effect.
export function activeMcds(raw, now = Date.now()) {
  return (raw?.mcds || [])
    .filter((m) => m && Date.parse(m.utc_expire) > now && Date.parse(m.utc_issue) <= now + 5 * MIN)
    .map((m) => ({
      num: m.product_num, concerning: m.concerning || null, issued: m.utc_issue, expires: m.utc_expire,
      watchChance: m.watch_confidence ?? null, tornado: m.most_prob_tornado || null, hail: m.most_prob_hail || null, gust: m.most_prob_gust || null,
      url: m.spcurl || null,
    }));
}

// Gather everything for one place. Each piece fails soft (null) on its own.
export async function severeFor(l, { cache, fetchImpl, settle }) {
  const json = (url) => fetchJson(url, { source: 'Storm Prediction Center', fetchImpl, timeoutMs: 15000 });
  const cats = await Promise.all([1, 2, 3].map((d) => settle(cache.wrap(`spc:${d}`, 15 * MIN, () => severe.getOutlook(d, fetchImpl)))));
  const probs = await Promise.all([1, 2, 3].map(async (d) => {
    const layers = await Promise.all(PROB_KINDS[d].map((k) => settle(cache.wrap(`spc-prob:${d}:${k}`, 15 * MIN, () => json(SPC_PROB(k, d))))));
    return Object.fromEntries(PROB_KINDS[d].map((k, i) => [k, layers[i] ? probSummary(layers[i], l) : null]));
  }));
  const mcdRaw = await settle(cache.wrap(`spc-mcd:${l.lat.toFixed(2)},${l.lon.toFixed(2)}`, 5 * MIN, () => fetchJson(MCD_AT(l), { source: 'IEM', fetchImpl, timeoutMs: 10000 })));
  return {
    days: cats.map((o, i) => {
      if (!o) return null;
      const s = outlookSummary(o, l);
      const above = CAT_ORDER.slice(Math.max(CAT_ORDER.indexOf('MRGL'), CAT_ORDER.indexOf(s.here) + 1));
      const nearby = above.map((label) => ({ label, ...nearestArea(o, l, label) })).filter((x) => x.miles != null && x.miles <= 300);
      const f = o.features[0]?.properties;
      return { day: i + 1, here: s.here, top: s.top, nearby, valid: f?.valid || null, expires: f?.expires || null, probs: probs[i] };
    }),
    mcds: mcdRaw ? activeMcds(mcdRaw) : null,
  };
}

const KIND_WORD = { torn: 'tornado', hail: 'large hail (1 inch+)', wind: 'damaging wind (58 mph+)', prob: 'any severe weather' };
const SIG_WORD = { torn: 'EF2+ tornadoes', hail: 'very large hail (2 inches+)', wind: 'very strong gusts (75 mph+)', prob: 'significant severe weather' };

// The text Ask Rocky gets. `spc` is null when nothing could be loaded.
export function severeContext({ place, spc, metric = false, timeZone = null }) {
  const where = place?.name || 'the selected place';
  const head = 'Storm Prediction Center (SPC) severe thunderstorm outlooks (live; each SPC day runs 7 AM to 7 AM Eastern (12Z to 12Z), so use the valid times to tell which calendar day is meant; categories: general thunder, then 1 Marginal, 2 Slight, 3 Enhanced, 4 Moderate, 5 High)';
  if (spc?.outsideUs) return 'Storm Prediction Center severe outlooks: they only cover the lower 48 US states, so there is no SPC risk level for this place. Point people to their national weather service for severe storm risk.';
  if (!spc || !spc.days?.some(Boolean)) return `${head}: could not be loaded right now, so you cannot say what the risk level is. Suggest spc.noaa.gov for now.`;
  const dist = (mi) => (metric ? `${Math.round(mi * 1.609344)} km` : `${mi} miles`);
  const lines = [`${head}:`];
  for (const d of spc.days) {
    if (!d) continue;
    const name = `Day ${d.day}`;
    const valid = spcTime(d.valid) && spcTime(d.expires) ? ` [valid ${spcTime(d.valid, timeZone)} to ${spcTime(d.expires, timeZone)}${timeZone ? ' local time' : ''}]` : '';
    const bits = [`${name}${valid}: ${where} is in ${LEVEL_TEXT(d.here)}`];
    if (catLevel(d.top) > catLevel(d.here)) bits.push(`highest anywhere in the US: ${LEVEL_TEXT(d.top)}`);
    else if (catLevel(d.top) >= 1) bits.push('that is the highest risk anywhere that day');
    if (catLevel(d.top) < 1) bits.push('no severe risk is outlined anywhere in the US that day');
    for (const n of d.nearby) bits.push(`nearest ${CAT_NAME[n.label]} (level ${catLevel(n.label)}) area is about ${dist(n.miles)} ${n.dir}`);
    const p = d.probs || {};
    const chances = Object.entries(p).filter(([, v]) => v).map(([k, v]) => `${KIND_WORD[k]} ${v.atHome ? `${v.atHome}%` : `under ${k === 'torn' ? 2 : 5}%`}${v.homeSig ? ` (hatched: ${SIG_WORD[k]} possible)` : ''}`);
    if (chances.length) bits.push(`chance within 25 miles here: ${chances.join(', ')}`);
    lines.push(`- ${bits.join('; ')}.`);
  }
  if (spc.mcds === null) lines.push('Mesoscale discussions: could not be loaded right now.');
  else if (!spc.mcds.length) lines.push(`Mesoscale discussions: none active over ${where}.`);
  else {
    for (const m of spc.mcds.slice(0, 3)) {
      const bits = [`SPC Mesoscale Discussion ${m.num} covers ${where}`];
      if (m.concerning) bits.push(`concerning: ${m.concerning.toLowerCase()}`);
      if (m.watchChance != null) bits.push(`chance a watch is issued: ${Math.round(m.watchChance)}%`);
      const tops = [m.tornado && `tornado ${m.tornado.toLowerCase()}`, m.hail && `hail ${m.hail.toLowerCase()}`, m.gust && `gusts ${m.gust.toLowerCase()}`].filter(Boolean);
      if (tops.length) bits.push(`most probable: ${tops.join(', ')}`);
      if (spcTime(m.expires)) bits.push(`until ${spcTime(m.expires, timeZone)}`);
      if (m.url) bits.push(m.url);
      lines.push(`- ${bits.join('; ')}.`);
    }
  }
  lines.push('Tornado and severe thunderstorm watches and warnings for this place are in the National Weather Service alerts above.');
  return lines.join('\n');
}
