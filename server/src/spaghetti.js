// Hurricane "spaghetti models": every forecast track for an active storm, from
// the National Hurricane Center's public ATCF a-deck (the same file the
// tropical sites draw from). Free, no key. Each line in an a-deck is one model
// ("aid") at one forecast hour; the newest run of each aid is kept.
import zlib from 'node:zlib';
import { UpstreamError } from './cache.js';

export const ADECK_BASE = 'https://ftp.nhc.noaa.gov/atcf/aid_public';
export const adeckUrl = (stormId) => `${ADECK_BASE}/a${stormId}.dat.gz`;

// The aids worth drawing, with friendly names. Everything else in the a-deck
// (intensity-only aids, statistical baselines, old copies) is skipped.
export const AIDS = {
  OFCL: { name: 'NHC official forecast', group: 'official' },
  AVNI: { name: 'GFS (American)', group: 'global' },
  AVNO: { name: 'GFS (American)', group: 'global', raw: 'AVNI' },
  EMXI: { name: 'ECMWF (European)', group: 'global' },
  EMX: { name: 'ECMWF (European)', group: 'global', raw: 'EMXI' },
  ECMI: { name: 'ECMWF (European)', group: 'global' },
  UKXI: { name: 'UKMET (British)', group: 'global' },
  UKX: { name: 'UKMET (British)', group: 'global', raw: 'UKXI' },
  EGRI: { name: 'UKMET (British)', group: 'global' },
  CMCI: { name: 'GEM (Canadian)', group: 'global' },
  CMC: { name: 'GEM (Canadian)', group: 'global', raw: 'CMCI' },
  NVGI: { name: 'NAVGEM (US Navy)', group: 'global' },
  AIGI: { name: 'AIGFS (NOAA AI)', group: 'global' },
  HFAI: { name: 'HAFS-A (hurricane model)', group: 'hurricane' },
  HAFA: { name: 'HAFS-A (hurricane model)', group: 'hurricane', raw: 'HFAI' },
  HFBI: { name: 'HAFS-B (hurricane model)', group: 'hurricane' },
  HAFB: { name: 'HAFS-B (hurricane model)', group: 'hurricane', raw: 'HFBI' },
  HWFI: { name: 'HWRF (hurricane model)', group: 'hurricane' },
  HMNI: { name: 'HMON (hurricane model)', group: 'hurricane' },
  CTCI: { name: 'COAMPS-TC (Navy hurricane model)', group: 'hurricane' },
  TVCN: { name: 'Consensus (average of the top models)', group: 'consensus' },
  TVCA: { name: 'Consensus (average of the top models)', group: 'consensus', raw: 'TVCN' },
  HCCA: { name: 'HCCA corrected consensus', group: 'consensus' },
  AEMI: { name: 'GEFS ensemble mean', group: 'consensus' },
  AEMN: { name: 'GEFS ensemble mean', group: 'consensus', raw: 'AEMI' },
  EEMN: { name: 'ECMWF ensemble mean', group: 'consensus' },
};
// GEFS members AP01-AP30 and ECMWF members EP01-EP50 (when published) are the thin spaghetti.
const MEMBER = /^(AP|EP|EN|EE)\d\d$/;

export const parseLat = (s) => {
  const m = /^(\d+)([NS])$/.exec(String(s).trim());
  return m ? (Number(m[1]) / 10) * (m[2] === 'S' ? -1 : 1) : null;
};
export const parseLon = (s) => {
  const m = /^(\d+)([EW])$/.exec(String(s).trim());
  if (!m) return null;
  let v = (Number(m[1]) / 10) * (m[2] === 'W' ? -1 : 1);
  if (v < -180) v += 360;
  if (v > 180) v -= 360;
  return v;
};
const cycleMs = (s) => Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8), +s.slice(8, 10));

/**
 * a-deck text -> { cycle, tracks: [{ id, name, group, cycle, points: [{ tau, lat, lon, windKt }] }] }.
 * Only the newest run of each aid, only runs within 18 hours of the newest
 * cycle in the file, and an "I" (interpolated, on-time) aid wins over its raw
 * twin from the same run.
 */
export function parseAdeck(text, { maxHours = 168 } = {}) {
  const runs = new Map(); // tech -> { cycle, points: Map(tau -> point) }
  let newest = 0;
  for (const line of String(text).split('\n')) {
    const f = line.split(',').map((x) => x.trim());
    if (f.length < 8) continue;
    const [, , ymdh, , tech, tauS, latS, lonS, vmaxS] = f;
    if (!/^\d{10}$/.test(ymdh) || !(AIDS[tech] || MEMBER.test(tech))) continue;
    const tau = Number(tauS);
    const lat = parseLat(latS);
    const lon = parseLon(lonS);
    if (!Number.isFinite(tau) || tau > maxHours || lat == null || lon == null || (lat === 0 && lon === 0)) continue;
    const c = cycleMs(ymdh);
    newest = Math.max(newest, c);
    const run = runs.get(tech);
    if (!run || c > run.cycle) runs.set(tech, { cycle: c, points: new Map() });
    const r = runs.get(tech);
    if (c !== r.cycle || r.points.has(tau)) continue; // wind-radii rows repeat the same position
    const wind = Number(vmaxS);
    r.points.set(tau, { tau, lat, lon, windKt: Number.isFinite(wind) && wind > 0 ? wind : null });
  }
  const tracks = [];
  for (const [tech, run] of runs) {
    if (newest - run.cycle > 18 * 3600_000 || run.points.size < 2) continue;
    const aid = AIDS[tech];
    // Skip a raw aid when its interpolated twin has a run at least as new.
    if (aid?.raw && runs.get(aid.raw) && runs.get(aid.raw).cycle >= run.cycle - 6 * 3600_000 && runs.get(aid.raw).points.size >= 2) continue;
    const points = [...run.points.values()].sort((a, b) => a.tau - b.tau);
    tracks.push({
      id: tech,
      name: aid ? aid.name : `Ensemble member ${tech}`,
      group: aid ? aid.group : 'ensemble',
      cycle: new Date(run.cycle).toISOString(),
      points,
    });
  }
  // One track per friendly name (EMXI and ECMI are both "ECMWF"): keep the newest.
  const byName = new Map();
  for (const t of tracks) {
    if (t.group === 'ensemble') continue;
    const prev = byName.get(t.name);
    if (!prev || t.cycle > prev.cycle) byName.set(t.name, t);
  }
  const kept = tracks.filter((t) => t.group === 'ensemble' || byName.get(t.name) === t);
  const order = { official: 0, consensus: 1, global: 2, hurricane: 3, ensemble: 4 };
  kept.sort((a, b) => order[a.group] - order[b.group] || a.id.localeCompare(b.id));
  return { cycle: newest ? new Date(newest).toISOString() : null, tracks: kept };
}

// How spread out the models are at 72 and 120 hours (miles from the average point).
export function spread(tracks, tau) {
  const pts = tracks.filter((t) => t.group !== 'ensemble').map((t) => t.points.find((p) => p.tau === tau)).filter(Boolean);
  if (pts.length < 3) return null;
  const lat = pts.reduce((s, p) => s + p.lat, 0) / pts.length;
  const lon = pts.reduce((s, p) => s + p.lon, 0) / pts.length;
  const miles = pts.map((p) => Math.hypot((p.lat - lat) * 69, (p.lon - lon) * 69 * Math.cos((lat * Math.PI) / 180)));
  return Math.round(miles.reduce((s, m) => s + m, 0) / miles.length);
}

export function agreementText(tracks) {
  const s72 = spread(tracks, 72);
  const s120 = spread(tracks, 120);
  if (s72 == null) return 'Not enough model tracks yet to compare.';
  const word = (m) => (m < 75 ? 'close together' : m < 175 ? 'somewhat spread out' : 'far apart');
  return `In 3 days the models are ${word(s72)} (about ${s72} miles apart on average)${s120 != null ? `, and by day 5 ${word(s120)} (${s120} miles)` : ''}. The tighter the spaghetti, the more sure the track.`;
}

export async function getSpaghetti(stormId, fetchImpl) {
  if (!/^(al|ep|cp)\d{6}$/.test(stormId)) throw Object.assign(new Error('Unknown storm'), { statusCode: 404 });
  const res = await fetchImpl(adeckUrl(stormId), { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new UpstreamError('NHC ATCF', res.status);
  let buf = Buffer.from(await res.arrayBuffer());
  if (buf[0] === 0x1f && buf[1] === 0x8b) buf = zlib.gunzipSync(buf);
  const out = parseAdeck(buf.toString('latin1'));
  return {
    storm: stormId,
    ...out,
    agreement: agreementText(out.tracks),
    note: 'Each line is one computer model’s idea of where the center goes. Follow the NHC official forecast (thick line) and its cone; single models can be far off.',
    source: 'National Hurricane Center ATCF guidance (a-deck)',
  };
}
