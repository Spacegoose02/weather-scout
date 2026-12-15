// Which marker groups and overlays the Radar & Cams map shows. The choice is
// saved in preferences (your account when signed in, this device for guests).
// Until someone picks their own, the map starts from the admin's "Layers on by
// default" (App settings, Windy maps & webcams), or DEFAULT_LAYERS when unset.
import { MAP_LAYER_IDS } from '../../../../shared/maplayers.js';

export const LAYER_GROUPS = [
  {
    title: 'Weather',
    layers: [
      { id: 'radar', icon: '🌧️', label: 'Radar' },
      { id: 'satellite', icon: '🛰️', label: 'Satellite clouds' },
      { id: 'wind', icon: '〰️', label: 'Wind flow', note: 'Animated wind right now: the brighter and faster the streaks, the stronger the wind' },
      { id: 'lightning', icon: '⚡', label: 'Lightning', note: 'Strikes from the last 30 minutes' },
      { id: 'cells', icon: '⛈️', label: 'Storm tracks', note: 'Where each storm on the radar is heading in the next hour' },
      { id: 'ptype', icon: '🌨️', label: 'Rain, snow & ice', note: 'Radar colored by what is falling: rain in greens, snow in blues. Mix and freezing rain from the model' },
      { id: 'storms', icon: '🌀', label: 'Hurricanes & tropical storms' },
      { id: 'spaghetti', icon: '🍝', label: 'Hurricane spaghetti models', note: 'Every computer model\'s track for each active storm. The tighter the lines, the surer the track' },
    ],
  },
  {
    title: 'Storm radar (NOAA MRMS)',
    layers: [
      { id: 'hail', icon: '🧊', label: 'Hail swaths', note: 'The biggest hail the radars saw in the last 24 hours (NOAA MRMS)' },
      { id: 'rotation', icon: '🌪️', label: 'Rotation tracks', note: 'Where storms spun in the last 24 hours. Not proof of a tornado (NOAA MRMS)' },
      { id: 'hailNow', icon: '🥶', label: 'Hail size now', note: 'The hail each storm is making right now, from radar (NOAA MRMS)' },
      { id: 'tops', icon: '🏔️', label: 'Storm-top height', note: 'How high the storm clouds reach. Taller tops mean stronger storms (NOAA MRMS)' },
      { id: 'rain1h', icon: '🪣', label: 'Rain in the last hour', note: 'How much rain (or melted snow) the radars measured in the past hour (NOAA MRMS)' },
    ],
  },
  {
    title: 'Warnings & alerts',
    layers: [
      { id: 'warnings', icon: '🟥', label: 'Warnings', note: 'Act now: tornado, flood, severe storm' },
      { id: 'watches', icon: '🟧', label: 'Watches', note: 'Be ready: storms could form' },
      { id: 'advisories', icon: '🟨', label: 'Advisories & statements' },
    ],
  },
  {
    title: 'Hazards & reports',
    layers: [
      { id: 'reports', icon: '📣', label: 'Weather reports', note: 'Family reports and NWS storm reports, last 24 hours' },
      { id: 'fires', icon: '🔥', label: 'Wildfires', note: 'Active wildfires (NIFC); zoom in for the burned area' },
      { id: 'gauges', icon: '📏', label: 'River gauges', note: 'Colored by flood stage. Zoom in to see them' },
      { id: 'smoke', icon: '🌫️', label: 'Smoke & haze', note: 'Fine particles (PM2.5) from the air-quality model, as AQI' },
      { id: 'sensors', icon: '😷', label: 'Air sensors', note: 'EPA monitors and PurpleAir sensors. Zoom in to see them' },
    ],
  },
  {
    title: 'Ocean',
    layers: [
      { id: 'buoys', icon: '🛟', label: 'NOAA buoys', note: 'Waves and water temperature' },
      { id: 'tides', icon: '🌊', label: 'Tide stations', note: 'Zoom in to see them' },
    ],
  },
  {
    title: 'Radar sites',
    layers: [{ id: 'radarSites', icon: '📡', label: 'Radar site pins', note: 'Shown when the map is set to one radar' }],
  },
];

export const DEFAULT_LAYERS = {
  // On to start: radar, lightning, warnings, watches, advisories, radar site pins
  // and cameras. Everything else waits in 🗂️ Layers.
  radar: true,
  satellite: false,
  wind: false,
  lightning: true,
  cells: false,
  ptype: false,
  storms: false,
  spaghetti: false,
  hail: false,
  rotation: false,
  hailNow: false,
  tops: false,
  rain1h: false,
  warnings: true,
  watches: true,
  advisories: true,
  buoys: false,
  reports: false,
  fires: false,
  gauges: false,
  smoke: false,
  sensors: false,
  tides: false,
  radarSites: true,
  cams: true,
  webcams: true, // Windy webcams; only shown when the server has a Webcams key
  camsOff: [], // camera feed ids (one per state, mostly) that are switched off
};

const BOOL_KEYS = Object.keys(DEFAULT_LAYERS).filter((k) => typeof DEFAULT_LAYERS[k] === 'boolean');
export { BOOL_KEYS as LAYER_KEYS };

// The admin's default ['radar', 'cams', ...] as a full layers object. null or
// not a list = the built-in defaults.
export function layerDefaults(onIds) {
  if (!Array.isArray(onIds)) return DEFAULT_LAYERS;
  const on = new Set(onIds);
  return { ...Object.fromEntries(BOOL_KEYS.map((k) => [k, on.has(k)])), camsOff: [] };
}

// Saved preferences may be missing, from an older version, or hand-edited.
// base: where anything not saved starts (the admin default, see layerDefaults).
export function normalizeLayers(saved, base = DEFAULT_LAYERS) {
  const out = { ...DEFAULT_LAYERS, ...base, camsOff: [] };
  if (!saved || typeof saved !== 'object') return out;
  for (const k of BOOL_KEYS) if (typeof saved[k] === 'boolean') out[k] = saved[k];
  if (Array.isArray(saved.camsOff)) out.camsOff = [...new Set(saved.camsOff.filter((x) => typeof x === 'string' && x))].slice(0, 100);
  return out;
}

export const isDefault = (layers, base = DEFAULT_LAYERS) => JSON.stringify(normalizeLayers(layers, base)) === JSON.stringify(normalizeLayers(base));

// The shared id list (used by the server to check the admin setting) must match.
export const layerIdsMatch = () => JSON.stringify([...BOOL_KEYS].sort()) === JSON.stringify([...MAP_LAYER_IDS].sort());

// Same split the server uses for its warning / watch / advisory counts.
export function alertKind(event = '') {
  if (/warning|emergency/i.test(event)) return 'warnings';
  if (/watch/i.test(event)) return 'watches';
  return 'advisories';
}

export const alertVisible = (layers, event) => !!layers[alertKind(event)];
export const anyAlerts = (layers) => layers.warnings || layers.watches || layers.advisories;

// Camera feeds sorted for the panel, labeled by state code when the feed has one.
export function cameraFeedRows(feeds = [], camsOff = []) {
  const off = new Set(camsOff);
  return feeds
    .map((f) => ({ id: f.id, label: f.region || f.name || f.id, name: f.name || f.id, count: f.count || 0, ok: f.ok !== false, on: !off.has(f.id) }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

export const toggleFeed = (camsOff, id, on) => (on ? camsOff.filter((x) => x !== id) : [...new Set([...camsOff, id])]);

// How many groups are on, for the button badge. Cameras count once. Layers this
// server can't show (Windy webcams without a key) don't count.
export function layerCount(layers, { webcams = false } = {}) {
  return BOOL_KEYS.filter((k) => layers[k] && (k !== 'webcams' || webcams)).length;
}

// Distance for the near-me list, in the family's units.
export function distanceText(km, units = 'imperial') {
  if (km == null) return '';
  if (units === 'metric') return km < 1 ? 'under 1 km' : `${Math.round(km)} km`;
  const mi = km / 1.609344;
  return mi < 1 ? 'under 1 mile' : `${Math.round(mi)} mile${Math.round(mi) === 1 ? '' : 's'}`;
}
