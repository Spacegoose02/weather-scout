// Weather warnings outside the United States, in the same shape as NWS alerts,
// so the alerts card, map, push and email all work the same:
//  - Canada: Environment and Climate Change Canada's alerts from the MSC GeoMet
//    OGC API (polygons, so we know exactly which alerts cover the place).
//  - Europe: MeteoAlarm, the national weather services' shared feed. Its areas
//    are region names, so the place's region and county (from OpenStreetMap
//    Nominatim) are matched against them.
// Free, no keys.
import { fetchJson } from './cache.js';
import { kidSummary } from './providers/nws.js';

export const GEOMET_ALERTS = 'https://api.weather.gc.ca/collections/weather-alerts/items';
export const METEOALARM = 'https://feeds.meteoalarm.org/api/v1/warnings/feeds-';
export const NOMINATIM = 'https://nominatim.openstreetmap.org/reverse';

// ISO country -> MeteoAlarm feed name.
export const METEOALARM_FEEDS = {
  at: 'austria', ba: 'bosnia-herzegovina', be: 'belgium', bg: 'bulgaria', ch: 'switzerland', cy: 'cyprus',
  cz: 'czechia', de: 'germany', dk: 'denmark', ee: 'estonia', es: 'spain', fi: 'finland', fr: 'france',
  gb: 'united-kingdom', gr: 'greece', hr: 'croatia', hu: 'hungary', ie: 'ireland', il: 'israel', is: 'iceland',
  it: 'italy', lt: 'lithuania', lu: 'luxembourg', lv: 'latvia', md: 'moldova', me: 'montenegro',
  mk: 'republic-of-north-macedonia', mt: 'malta', nl: 'netherlands', no: 'norway', pl: 'poland', pt: 'portugal',
  ro: 'romania', rs: 'serbia', se: 'sweden', si: 'slovenia', sk: 'slovakia', ua: 'ukraine',
};

const SEVERITY_RANK = { Extreme: 4, Severe: 3, Moderate: 2, Minor: 1, Unknown: 0 };
const byRank = (a, b) => (SEVERITY_RANK[b.severity] ?? 0) - (SEVERITY_RANK[a.severity] ?? 0);

// Ray casting on one ring of [lon, lat] points.
function inRing(ring, lon, lat) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
export function pointInGeometry(geom, lon, lat) {
  if (!geom) return false;
  const polys = geom.type === 'Polygon' ? [geom.coordinates] : geom.type === 'MultiPolygon' ? geom.coordinates : [];
  return polys.some((rings) => rings.length && inRing(rings[0], lon, lat) && !rings.slice(1).some((h) => inRing(h, lon, lat)));
}

// ---- Canada ----------------------------------------------------------------

const CA_SEVERITY = { warning: 'Severe', watch: 'Moderate', advisory: 'Moderate', statement: 'Minor' };
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);

export function normalizeCanada(raw, { lat, lon }) {
  const out = new Map();
  for (const f of raw?.features || []) {
    if (!pointInGeometry(f.geometry, lon, lat)) continue;
    const p = f.properties || {};
    if (p.status_en && /cancel|ended/i.test(p.status_en)) continue;
    const type = String(p.alert_type || '').toLowerCase();
    const name = cap(p.alert_name_en || p.alert_short_name_en || 'Weather alert');
    const event = /warning|watch|advisory|statement/i.test(name) ? name : `${name} ${type}`.trim();
    const id = `eccc:${p.identifier || p.id || f.id || name}`;
    if (out.has(id)) continue;
    out.set(id, {
      id,
      event,
      headline: `${event} for ${p.feature_name_en || 'this area'}`,
      severity: p.risk_colour_en === 'red' ? 'Extreme' : CA_SEVERITY[type] || 'Moderate',
      urgency: null,
      certainty: null,
      description: p.alert_text_en || '',
      instruction: '',
      areaDesc: p.feature_name_en || '',
      sender: 'Environment and Climate Change Canada',
      onset: p.publication_datetime || p.validity_datetime || null,
      ends: p.event_end_datetime || p.expiration_datetime || null,
      geometry: f.geometry || null,
      level: type === 'warning' ? 'warning' : type === 'watch' ? 'watch' : 'advisory',
      kid: kidSummary(event),
    });
  }
  return [...out.values()].sort(byRank);
}

// ---- Europe (MeteoAlarm) ------------------------------------------------------

const AWARENESS = {
  red: { severity: 'Extreme', level: 'warning', word: 'Red' },
  orange: { severity: 'Severe', level: 'warning', word: 'Orange' },
  yellow: { severity: 'Moderate', level: 'advisory', word: 'Yellow' },
};
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

// Region names for a place, most local first (from Nominatim's address).
export function placeNames(address) {
  if (!address) return [];
  const keys = ['city', 'town', 'village', 'municipality', 'city_district', 'county', 'state_district', 'state', 'region', 'province'];
  return [...new Set(keys.map((k) => norm(address[k])).filter((n) => n.length >= 3))];
}

export function areaMatches(areaDesc, names) {
  const a = norm(areaDesc);
  if (!a) return false;
  return names.some((n) => a === n || ` ${a} `.includes(` ${n} `) || ` ${n} `.includes(` ${a} `));
}

export function normalizeMeteoAlarm(raw, names, now = Date.now()) {
  const out = new Map();
  for (const w of raw?.warnings || []) {
    const alert = w.alert || {};
    const infos = alert.info || [];
    // English when the service publishes it, else the first language.
    const info = infos.find((i) => /^en/i.test(i.language || '')) || infos[0];
    if (!info) continue;
    if (info.expires && Date.parse(info.expires) < now) continue;
    const areas = (info.area || []).filter((a) => areaMatches(a.areaDesc, names));
    if (!areas.length) continue;
    const param = (name) => (info.parameter || []).find((p) => p.valueName === name)?.value || '';
    const colour = (param('awareness_level').split(';')[1] || '').trim().toLowerCase();
    if (colour === 'green') continue;
    const aw = AWARENESS[colour] || { severity: info.severity || 'Moderate', level: 'advisory', word: '' };
    const kind = (param('awareness_type').split(';')[1] || '').trim();
    const base = info.event || (kind ? `${kind} warning` : 'Weather warning');
    const lowerFirst = base.charAt(0).toLowerCase() + base.slice(1);
    const event = aw.word && !base.toLowerCase().includes(aw.word.toLowerCase()) ? `${aw.word} ${lowerFirst}` : base;
    const id = `meteoalarm:${alert.identifier || w.uuid || `${event}:${info.onset}`}`;
    if (out.has(id)) continue;
    out.set(id, {
      id,
      event,
      headline: info.headline || `${event} for ${areas.map((a) => a.areaDesc).join(', ')}`,
      severity: aw.severity,
      urgency: info.urgency || null,
      certainty: info.certainty || null,
      description: info.description || '',
      instruction: info.instruction || '',
      areaDesc: areas.map((a) => a.areaDesc).join('; '),
      sender: info.senderName || 'MeteoAlarm',
      onset: info.onset || info.effective || null,
      ends: info.expires || null,
      geometry: null,
      level: aw.level,
      kid: kidSummary(`${kind} ${event}`),
    });
  }
  return [...out.values()].sort(byRank);
}

// ---------------------------------------------------------------------------

export const nearCanada = ({ lat, lon }) => lat > 41.5 && lat < 84 && lon > -141.1 && lon < -52;

export class IntlAlerts {
  constructor({ fetchImpl, cache, userAgent, log = console }) {
    Object.assign(this, { fetchImpl, cache, userAgent, log });
  }

  // OpenStreetMap address for a place (country and region names), kept 30 days.
  async address(l) {
    const k = `nominatim:${l.lat.toFixed(1)},${l.lon.toFixed(1)}`;
    return this.cache.wrap(k, 30 * 24 * 60 * 60_000, async () => {
      const url = `${NOMINATIM}?format=jsonv2&zoom=10&addressdetails=1&lat=${l.lat.toFixed(4)}&lon=${l.lon.toFixed(4)}`;
      const raw = await fetchJson(url, { source: 'OpenStreetMap Nominatim', fetchImpl: this.fetchImpl, headers: { 'User-Agent': this.userAgent, 'Accept-Language': 'en' } });
      return raw?.address || null;
    });
  }

  async canada(l) {
    const d = 0.05;
    const url = `${GEOMET_ALERTS}?f=json&lang=en&limit=500&bbox=${(l.lon - d).toFixed(3)},${(l.lat - d).toFixed(3)},${(l.lon + d).toFixed(3)},${(l.lat + d).toFixed(3)}`;
    const raw = await fetchJson(url, { source: 'Environment Canada', fetchImpl: this.fetchImpl, timeoutMs: 15000 });
    return normalizeCanada(raw, l);
  }

  async meteoAlarm(l, address) {
    const feed = METEOALARM_FEEDS[String(address?.country_code || '').toLowerCase()];
    if (!feed) return null;
    const raw = await this.cache.wrap(`meteoalarm:${feed}`, 5 * 60_000, () => fetchJson(`${METEOALARM}${feed}`, { source: 'MeteoAlarm', fetchImpl: this.fetchImpl, timeoutMs: 20000 }));
    return normalizeMeteoAlarm(raw, placeNames(address));
  }

  /** Alerts for a place outside the US, or { alerts: [], covered: false } where there is no source. */
  async getAlerts(l) {
    if (nearCanada(l)) {
      const alerts = await this.canada(l);
      // A point near the border may be in the US; the caller only asks here when NWS said it isn't.
      return { alerts, source: 'Environment and Climate Change Canada', covered: true };
    }
    let address = null;
    try {
      address = await this.address(l);
    } catch (err) {
      this.log.warn?.({ err: err.message }, 'Nominatim lookup failed');
    }
    const eu = address ? await this.meteoAlarm(l, address) : null;
    if (eu) return { alerts: eu, source: 'MeteoAlarm (European national weather services)', covered: true };
    return { alerts: [], source: null, covered: false };
  }
}
