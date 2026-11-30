// Pure helpers for the animated wind layer (no Leaflet, so tests run in Node).

// Wind at a lat/lon from the grid (cell centres), or null outside it.
export function sampleWind(g, lat, lon) {
  if (!g || lat > g.north || lat < g.south || lon < g.west || lon > g.east) return null;
  const dLat = (g.north - g.south) / g.rows;
  const dLon = (g.east - g.west) / g.cols;
  const r = Math.min(g.rows - 1, Math.max(0, (g.north - lat) / dLat - 0.5));
  const c = Math.min(g.cols - 1, Math.max(0, (lon - g.west) / dLon - 0.5));
  const r0 = Math.floor(r);
  const c0 = Math.floor(c);
  const r1 = Math.min(g.rows - 1, r0 + 1);
  const c1 = Math.min(g.cols - 1, c0 + 1);
  const fr = r - r0;
  const fc = c - c0;
  const at = (arr, rr, cc) => arr[rr * g.cols + cc];
  const mix = (arr) => (at(arr, r0, c0) * (1 - fc) + at(arr, r0, c1) * fc) * (1 - fr) + (at(arr, r1, c0) * (1 - fc) + at(arr, r1, c1) * fc) * fr;
  return [mix(g.u), mix(g.v)];
}

// Colour by speed (m/s): calm blue, breezy green, windy yellow, strong orange, gale red.
export function windColor(speed) {
  if (speed < 3) return 'rgba(160, 210, 255, 0.8)';
  if (speed < 7) return 'rgba(140, 240, 170, 0.85)';
  if (speed < 12) return 'rgba(255, 235, 120, 0.9)';
  if (speed < 18) return 'rgba(255, 160, 70, 0.95)';
  return 'rgba(255, 80, 80, 1)';
}

export const WIND_LEGEND = [[0, 'calm'], [3, 'breezy'], [7, 'windy'], [12, 'strong'], [18, 'gale']].map(([ms, label]) => ({ ms, label, color: windColor(ms + 0.1) }));

