// Steadier storm motion: a small Kalman filter per storm, so the storm-track
// arrows and "here in 25 min" times stop jumping from one radar scan to the
// next.
//
// Each radar's storm tracker (SCIT) reports a storm's position and its own
// motion estimate every scan, and both wobble: the centroid hops as the storm
// changes shape, and the motion is worked out from only the last few scans.
// The filter keeps a running estimate of each storm's position and velocity
// and blends every new scan into it, trusting each reading by how noisy it
// usually is. Pins stay where the radar saw the storm; only the motion (and
// so the track dots and arrival times) is smoothed.
//
// Adapted from the storm-cell Kalman tracker in EdgeWARN-Core
// (https://github.com/ewsofficial/edgewarn-core, src/EdgeWARN/process/detect/kalman),
// reduced to a constant-velocity filter on a local flat grid and to SCIT
// cells instead of EdgeWARN's own detections. The greedy matching and gating
// radius follow EdgeWARN's (config/kalman.yaml); the process noise is tuned for
// SCIT's 5-minute scans.
//
//   MIT License
//
//   Copyright (c) 2025 ewsofficial
//
//   Permission is hereby granted, free of charge, to any person obtaining a copy
//   of this software and associated documentation files (the "Software"), to deal
//   in the Software without restriction, including without limitation the rights
//   to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
//   copies of the Software, and to permit persons to whom the Software is
//   furnished to do so, subject to the following conditions:
//
//   The above copyright notice and this permission notice shall be included in all
//   copies or substantial portions of the Software.
//
//   THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
//   IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
//   FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
//   AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
//   LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
//   OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
//   SOFTWARE.
import { movePoint, TRACK_MINUTES } from '../../shared/stormcells.js';

const KM_PER_DEG = 111.32;
const MPH_KM_MIN = 1.609344 / 60;

// Units are km and minutes.
export const TRACK_CONFIG = {
  // How fast a storm's real motion can change: about 4 mph per 5-minute scan.
  // EdgeWARN uses 0.1 m/s² for its own 2-minute detections; SCIT's motion is
  // far noisier, so this trusts the running estimate more.
  accel: 0.02, // km/min²
  posSigma: 1.5, // SCIT centroid wobble, km
  velSigma: 0.4, // SCIT motion wobble, km/min (about 15 mph)
  initVelSigma: 0.6, // before a storm has history, km/min
  gateKm: 16, // EdgeWARN's prefilter radius: farther than this is a different storm
  matchKm: 8, // a storm whose id changed (a new radar took over) still matches this close
  maxAgeMin: 20, // forget storms not seen for this long
  maxTracks: 5000,
};

// A 2-state [position, velocity] filter for one axis. The two axes are
// independent with diagonal noise, so this equals the full 4-state filter.
function axisPredict(a, dt, q) {
  const [p, v] = a.x;
  const [[p00, p01], [, p11]] = a.P;
  a.x = [p + v * dt, v];
  const d2 = dt * dt;
  const n00 = p00 + 2 * dt * p01 + d2 * p11 + (q * d2 * d2) / 4;
  const n01 = p01 + dt * p11 + (q * d2 * dt) / 2;
  const n11 = p11 + q * d2;
  a.P = [[n00, n01], [n01, n11]];
}
// One scalar measurement z of state component k (0 position, 1 velocity) with variance r.
function axisUpdate(a, k, z, r) {
  const S = a.P[k][k] + r;
  const K = [a.P[0][k] / S, a.P[1][k] / S];
  const y = z - a.x[k];
  a.x = [a.x[0] + K[0] * y, a.x[1] + K[1] * y];
  const Pk = [a.P[k][0], a.P[k][1]];
  const P = a.P.map((row, i) => row.map((val, j) => val - K[i] * Pk[j]));
  a.P = [[P[0][0], (P[0][1] + P[1][0]) / 2], [(P[0][1] + P[1][0]) / 2, P[1][1]]];
}

// Cell motion (heading toward, mph) -> east and north velocity in km/min.
const toVel = (c) => {
  if (c.heading == null || c.mph == null) return null;
  const s = c.mph * MPH_KM_MIN;
  const h = (c.heading * Math.PI) / 180;
  return { ve: s * Math.sin(h), vn: s * Math.cos(h) };
};

export class StormTracker {
  constructor(cfg = {}) {
    this.cfg = { ...TRACK_CONFIG, ...cfg };
    this.tracks = new Map(); // id -> track
    this.nextId = 1;
  }

  // Flat-grid km between a lat/lon and the track's reference point.
  static toKm(ref, { lat, lon }) {
    return { e: (lon - ref.lon) * KM_PER_DEG * Math.cos((ref.lat * Math.PI) / 180), n: (lat - ref.lat) * KM_PER_DEG };
  }

  predicted(t, at) {
    const dt = (at - t.t) / 60_000;
    return { e: t.E.x[0] + t.E.x[1] * dt, n: t.N.x[0] + t.N.x[1] * dt };
  }

  newTrack(c, now) {
    const ref = { lat: c.lat, lon: c.lon };
    const v = toVel(c) || { ve: 0, vn: 0 };
    const { posSigma: ps, initVelSigma: vs } = this.cfg;
    const axis = (x0, v0) => ({ x: [x0, v0], P: [[ps * ps, 0], [0, vs * vs]] });
    return { key: `T${this.nextId++}`, ref, E: axis(0, v.ve), N: axis(0, v.vn), t: c.t ?? now, n: 1, seen: now, ids: new Set([c.id]) };
  }

  update(t, c) {
    const at = c.t ?? t.t;
    const dt = (at - t.t) / 60_000;
    if (dt <= 0.2) return false; // the same scan again (the feed refreshes faster than radars scan)
    const { accel, posSigma, velSigma } = this.cfg;
    const q = accel * accel;
    axisPredict(t.E, dt, q);
    axisPredict(t.N, dt, q);
    const z = StormTracker.toKm(t.ref, c);
    axisUpdate(t.E, 0, z.e, posSigma * posSigma);
    axisUpdate(t.N, 0, z.n, posSigma * posSigma);
    const v = toVel(c);
    if (v) {
      axisUpdate(t.E, 1, v.ve, velSigma * velSigma);
      axisUpdate(t.N, 1, v.vn, velSigma * velSigma);
    }
    t.t = at;
    t.n++;
    return true;
  }

  /**
   * Feeds one fresh list of cells (from parseCells) through the filters and
   * returns the same cells with smoothed heading, mph and track. Each cell
   * gets `trackKey` (stable while the storm lasts, even when another radar
   * takes over) and `scans` (how many scans the filter has seen).
   */
  step(cells, now = Date.now()) {
    const { gateKm, matchKm, maxAgeMin, maxTracks } = this.cfg;
    for (const [k, t] of this.tracks) if (now - t.seen > maxAgeMin * 60_000) this.tracks.delete(k);
    const byId = new Map();
    for (const t of this.tracks.values()) for (const id of t.ids) byId.set(id, t);

    // Pairs of (cell, track) within the gate, closest first: greedy assignment, as EdgeWARN does.
    const pairs = [];
    cells.forEach((c, i) => {
      for (const t of this.tracks.values()) {
        if (Math.abs(t.ref.lat - c.lat) > 1 || Math.abs(t.ref.lon - c.lon) > 1.5) continue; // far apart: skip the maths
        const p = this.predicted(t, c.t ?? now);
        const z = StormTracker.toKm(t.ref, c);
        const d = Math.hypot(z.e - p.e, z.n - p.n);
        const sameId = byId.get(c.id) === t;
        if (d <= (sameId ? gateKm : matchKm)) pairs.push({ i, t, d: sameId ? d * 0.5 : d });
      }
    });
    pairs.sort((a, b) => a.d - b.d);
    const cellTrack = new Array(cells.length).fill(null);
    const used = new Set();
    for (const { i, t } of pairs) {
      if (cellTrack[i] || used.has(t)) continue;
      cellTrack[i] = t;
      used.add(t);
    }

    return cells.map((c, i) => {
      let t = cellTrack[i];
      if (t) {
        this.update(t, c);
        t.ids.add(c.id);
        if (t.ids.size > 6) t.ids = new Set([...t.ids].slice(-6));
      } else {
        if (this.tracks.size >= maxTracks) return { ...c, scans: 1 };
        t = this.newTrack(c, now);
        this.tracks.set(t.key, t);
      }
      t.seen = now;
      if (t.n < 2) return { ...c, trackKey: t.key, scans: t.n };
      const ve = t.E.x[1];
      const vn = t.N.x[1];
      const kmMin = Math.hypot(ve, vn);
      const mph = Math.round(kmMin / MPH_KM_MIN);
      if (mph < 2) return { ...c, trackKey: t.key, scans: t.n, heading: null, mph: 0, track: [], scitHeading: c.heading, scitMph: c.mph };
      const heading = Math.round(((Math.atan2(ve, vn) * 180) / Math.PI + 360) % 360);
      return {
        ...c,
        trackKey: t.key,
        scans: t.n,
        scitHeading: c.heading,
        scitMph: c.mph,
        heading,
        mph,
        track: TRACK_MINUTES.map((m) => ({ min: m, ...movePoint(c, heading, (mph * m) / 60) })),
      };
    });
  }
}

