// The channel's maps: which part of the world each map page shows, how big it
// is on screen, and which towns get a label. The server draws the map pictures
// for these views (server/src/channel.js); the pages draw the weather on top.
import { PLACES } from './places.js';

// The page area under the header.
export const MAP_AREA = { x: 40, y: 122, w: 1200, h: 506 };
// The lower 48, for the national maps.
export const NATION_BOX = { west: -125.5, east: -66.5, north: 49.8, south: 23.8 };

const cosLat = (lat) => Math.cos((lat * Math.PI) / 180);

/** Pixel size that fits `box` in maxW x maxH with square miles. */
export function mapSize(box, maxW, maxH) {
  const midLat = (box.north + box.south) / 2;
  const aspect = ((box.east - box.west) * cosLat(midLat)) / (box.north - box.south);
  let w = maxW;
  let h = Math.round(w / aspect);
  if (h > maxH) {
    h = maxH;
    w = Math.round(h * aspect);
  }
  return { width: w, height: h };
}

/** The region around home for the regional maps: about 400 by 950 miles. */
export function regionBox({ lat, lon }) {
  const halfLat = 3;
  const halfLon = (halfLat * (MAP_AREA.w / MAP_AREA.h)) / cosLat(lat);
  return { west: lon - halfLon, east: lon + halfLon, north: lat + halfLat, south: lat - halfLat };
}

/** Is a place in the lower 48 (where the drawn US maps and the US feeds work)? */
export const inLower48 = ({ lat, lon } = {}) => lat > 24 && lat < 49.6 && lon > -125 && lon < -66.8;

/**
 * One map view: { key, view, style, box, width, height } or null.
 *   view: 'radar' (the close-up radar beside its side panel), 'radar-wide'
 *         (the full-width retro radar), 'region' or 'nation'
 *   style: 'street' (the web street map), 'classic' or 'dark' (drawn maps)
 */
export function mapView(data, view, style) {
  let box;
  let size;
  if (view === 'radar' || view === 'radar-wide') {
    const r = data?.radar;
    if (!r?.box) return null;
    if (view === 'radar-wide') {
      box = r.box;
      size = mapSize(box, MAP_AREA.w, MAP_AREA.h);
    } else {
      const lat = (r.box.north + r.box.south) / 2;
      const lon = (r.box.west + r.box.east) / 2;
      const halfLon = Math.min((r.box.east - r.box.west) / 2, Math.min(2.2, 1.3 / cosLat(lat)));
      box = { west: lon - halfLon, east: lon + halfLon, north: r.box.north, south: r.box.south };
      size = mapSize(box, 720, 500);
    }
  } else if (view === 'region') {
    if (!data?.location || !inLower48(data.location)) return null;
    box = regionBox(data.location);
    size = mapSize(box, MAP_AREA.w, MAP_AREA.h);
  } else if (view === 'nation') {
    box = NATION_BOX;
    size = mapSize(box, 840, MAP_AREA.h);
  } else return null;
  const round = (v) => Math.round(v * 1000) / 1000;
  const b = { west: round(box.west), east: round(box.east), north: round(box.north), south: round(box.south) };
  return { key: `${view}:${style}:${b.west},${b.north},${b.east},${b.south}:${size.width}x${size.height}`, view, style, box: b, ...size };
}

/** lon/lat to pixels inside a view drawn at (ox, oy). */
export function projector(v, ox = 0, oy = 0) {
  const { west, east, north, south } = v.box;
  return {
    x: (lon) => ox + ((lon - west) / (east - west)) * v.width,
    y: (lat) => oy + ((north - lat) / (north - south)) * v.height,
  };
}

/**
 * Towns to label on a view, biggest airports first, at least `gap` pixels
 * apart. Each is { code, station, city, state, lat, lon, rank }.
 */
export function placesIn(v, { gap = 80, max = 30, margin = 30, minRank = 1, home = null } = {}) {
  const p = projector(v);
  const picked = [];
  const near = (x, y) => picked.some((q) => Math.abs(q.x - x) < gap && Math.abs(q.y - y) < gap * 0.55);
  if (home) {
    // Keep the label room around home free for the home marker.
    picked.push({ x: p.x(home.lon), y: p.y(home.lat), home: true });
  }
  for (const [code, station, city, state, lat, lon, rank] of byImportance()) {
    if (rank < minRank) continue;
    const x = p.x(lon);
    const y = p.y(lat);
    if (x < margin || x > v.width - margin || y < margin || y > v.height - margin) continue;
    if (near(x, y)) continue;
    picked.push({ code, station, city: placeName(code, city), state, lat, lon, rank, x, y });
    if (picked.filter((q) => !q.home).length >= max) break;
  }
  return picked.filter((q) => !q.home);
}

// Big metros first, so a map labels Washington before its suburbs.
const METROS = ['ATL', 'BOS', 'ORD', 'DFW', 'DEN', 'DTW', 'IAH', 'LAS', 'LAX', 'MIA', 'MSP', 'JFK', 'MCO', 'PHL', 'PHX', 'SLC', 'SFO', 'SEA', 'STL', 'DCA', 'CLT', 'BNA',
  'PIT', 'CLE', 'CVG', 'IND', 'MCI', 'MSY', 'TPA', 'SAN', 'PDX', 'AUS', 'SAT', 'OKC', 'MEM', 'RDU', 'RIC', 'ORF', 'BUF', 'ALB', 'JAX', 'BHM', 'OMA', 'ABQ', 'TUS',
  'BOI', 'SDF', 'CMH', 'MKE', 'LIT', 'JAN', 'SAV', 'CHS', 'GSP', 'TYS', 'ROA', 'BDL', 'PVD', 'PWM', 'BTV', 'SYR', 'ROC', 'GRR', 'DSM', 'ICT', 'TUL', 'ELP', 'RNO',
  'GEG', 'BIL', 'FAR', 'FSD', 'RAP', 'CYS', 'SHV', 'MOB', 'PNS', 'TLH', 'MSN', 'LEX', 'HSV', 'CHA', 'GSO', 'CRW', 'HTS', 'ABE', 'AVL', 'SMF', 'FAT', 'MFR', 'EUG']
  .map((c, i) => [c, i]);
let ordered = null;
function byImportance() {
  if (ordered) return ordered;
  const metro = new Map(METROS);
  ordered = [...PLACES].sort((a, b) => (metro.get(a[0]) ?? 999) - (metro.get(b[0]) ?? 999) || b[6] - a[6]);
  return ordered;
}

// Friendlier names where the airport's town isn't the city people know.
const NAMES = { JFK: 'New York', LGA: 'New York', DCA: 'Washington', IAD: 'Dulles', ORD: 'Chicago', MDW: 'Chicago', DFW: 'Dallas', IAH: 'Houston', DTW: 'Detroit', TYS: 'Knoxville', TRI: 'Tri-Cities', CVG: 'Cincinnati', MSP: 'Minneapolis', SEA: 'Seattle', MCI: 'Kansas City', BWI: 'Baltimore', EWR: 'Newark', SNA: 'Santa Ana', AVP: 'Scranton', MDT: 'Harrisburg', MLI: 'Moline', CID: 'Cedar Rapids', PIE: 'St Petersburg', ADW: 'Andrews' };
export const placeName = (code, city) => NAMES[code] || city;

/** The airports nearest a place, closest first (for the latest observations). */
export function nearestPlaces({ lat, lon }, { count = 8, maxMiles = 150 } = {}) {
  const k = cosLat(lat);
  return PLACES.map(([code, station, city, state, plat, plon, rank]) => ({
    code, station, city: placeName(code, city), state, lat: plat, lon: plon, rank,
    miles: Math.round(69.05 * Math.hypot(plat - lat, (plon - lon) * k)),
  }))
    .filter((q) => q.station && q.miles <= maxMiles)
    .sort((a, b) => a.miles - b.miles)
    .slice(0, count);
}

// Big cities across the country, for the travel forecast.
export const TRAVEL_CITIES = ['ATL', 'BOS', 'ORD', 'DFW', 'DEN', 'DTW', 'IAH', 'LAS', 'LAX', 'MIA', 'MSP', 'JFK', 'MCO', 'PHL', 'PHX', 'SLC', 'SFO', 'SEA', 'STL', 'DCA', 'CLT', 'BNA'];
export function travelCities() {
  const byCode = new Map(PLACES.map((q) => [q[0], q]));
  return TRAVEL_CITIES.map((c) => byCode.get(c)).filter(Boolean).map(([code, station, city, state, lat, lon]) => ({
    code, station, city: placeName(code, city), state, lat, lon,
  }));
}
