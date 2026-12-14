// Tiles for the Procyon home dashboard ("Widget JSON", version 1; see
// procyon's docs/WIDGETS.md). Two views from one route: `now` is a stat grid
// of current conditions, `week` is a forecast strip. Links and icons are
// relative, so Procyon resolves them against whatever URL the family pasted.

const COMPASS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
const compass = (deg) => (deg == null ? '' : COMPASS[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16]);
const round = (v) => (v == null ? null : Math.round(v));
const deg = (v) => (v == null ? '--' : `${Math.round(v)}°`);

// Small weather pictures for the tiles: emoji in an SVG, so no image files.
export const ICONS = {
  clear: '☀️', 'clear-night': '🌙', 'partly-cloudy': '⛅', 'partly-cloudy-night': '☁️', cloudy: '☁️',
  fog: '🌫️', drizzle: '🌦️', rain: '🌧️', sleet: '🧊', snow: '🌨️', thunder: '⛈️',
};
export const iconSvg = (name) => (ICONS[name]
  ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><text x="32" y="50" font-size="46" text-anchor="middle">${ICONS[name]}</text></svg>`
  : null);
const iconPath = (icon, isDay = true) => {
  const name = !isDay && ICONS[`${icon}-night`] ? `${icon}-night` : icon;
  return ICONS[name] ? `/api/connect/icon/${name}.svg` : undefined;
};

const ALERT_STATUS = { Extreme: 'error', Severe: 'error', Moderate: 'warn', Minor: 'warn' };
// US AQI bands: good, moderate, then unhealthy for some and worse.
const aqiStatus = (aqi) => (aqi <= 50 ? 'ok' : aqi <= 100 ? 'warn' : 'error');

/** Current conditions as a Procyon `stat` tile. `s` is the app's summary, `fc` the forecast. */
export function nowTile(s, fc) {
  const c = fc.current || {};
  const u = fc.units || {};
  const items = s.alerts.slice(0, 3).map((a) => ({
    // NWS headlines start with the event name, which is already the big value.
    label: 'Alert', value: a.event, sub: (a.headline?.startsWith(a.event) ? a.headline.slice(a.event.length).trim() : a.headline) || undefined, status: ALERT_STATUS[a.severity] || 'info', link: '/',
  }));
  items.push(
    { label: 'Now', value: `${deg(s.current.temp)}${(u.temp || '').replace('°', '')}`, sub: s.current.label || '', icon: iconPath(s.current.icon, s.current.isDay) },
    { label: 'Feels like', value: deg(s.current.feelsLike), sub: `High ${deg(s.today.high)} · Low ${deg(s.today.low)}` },
    { label: 'Wind', value: s.current.windSpeed == null ? '--' : `${round(s.current.windSpeed)} ${u.wind || ''}`.trim(), sub: [compass(c.windDir), c.windGust != null ? `gusts ${round(c.windGust)}` : ''].filter(Boolean).join(', ') },
    { label: 'Humidity', value: c.humidity == null ? '--' : `${round(c.humidity)}%` },
    { label: 'Rain today', value: s.today.precipChance == null ? '--' : `${s.today.precipChance}%`, sub: s.nowcast.short || '' },
  );
  if (s.airQuality) items.push({ label: 'Air quality', value: s.airQuality.aqi, sub: s.airQuality.label || '', status: aqiStatus(s.airQuality.aqi) });
  return {
    version: 1,
    type: 'stat',
    title: s.location.name || 'Weather',
    link: '/',
    refresh: 300,
    updated: s.updatedAt.replace(/\.\d+Z$/, 'Z'),
    items: items.map((it) => Object.fromEntries(Object.entries(it).filter(([, v]) => v !== undefined && v !== ''))),
  };
}

/** The next 7 days as a Procyon `forecast` tile. */
export function weekTile(s, fc) {
  const days = (fc.daily || []).slice(0, 7).map((d, i) => ({
    label: i === 0 ? 'Today' : new Date(`${d.time}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' }),
    icon: iconPath(d.icon),
    value: deg(d.high),
    sub: d.precipChance >= 30 ? `${deg(d.low)} · ${d.precipChance}%` : deg(d.low),
  }));
  return {
    version: 1,
    type: 'forecast',
    title: s.location.name ? `${s.location.name} this week` : 'This week',
    link: '/',
    refresh: 1800,
    updated: s.updatedAt.replace(/\.\d+Z$/, 'Z'),
    items: days.map((it) => (it.icon ? it : { label: it.label, value: it.value, sub: it.sub })),
  };
}
