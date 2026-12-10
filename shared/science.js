// Kid citizen science: what a young weather scientist can measure, how each
// reading compares with the weather model, and which real science program
// takes that kind of report. Pure functions, shared by the server and the app.

export const SCIENCE_KINDS = {
  rain: { emoji: '🧪', name: 'Rain gauge', kidName: 'My rain gauge', program: 'cocorahs' },
  snow: { emoji: '📏', name: 'New snow', kidName: 'Snow ruler', program: 'cocorahs' },
  sky: { emoji: '☁️', name: 'Sky cover', kidName: 'Sky check', program: 'globe' },
  falling: { emoji: '🌨️', name: 'What is falling', kidName: "What's falling?", program: 'mping' },
};

// GLOBE's sky cover classes (share of the sky covered by cloud).
export const SKY_COVER = [
  { id: 'clear', emoji: '☀️', label: 'Clear', kid: 'Almost no clouds', min: 0, max: 10 },
  { id: 'isolated', emoji: '🌤️', label: 'Isolated', kid: 'A few clouds', min: 10, max: 25 },
  { id: 'scattered', emoji: '⛅', label: 'Scattered', kid: 'Some clouds', min: 25, max: 50 },
  { id: 'broken', emoji: '🌥️', label: 'Broken', kid: 'Lots of clouds', min: 50, max: 90 },
  { id: 'overcast', emoji: '☁️', label: 'Overcast', kid: 'All clouds', min: 90, max: 101 },
];
export const coverOf = (pct) => (pct == null ? null : SKY_COVER.find((c) => pct >= c.min && pct < c.max) || SKY_COVER.at(-1));

// What can be falling, the way mPING asks it.
export const FALLING = [
  { id: 'none', emoji: '🙅', label: 'Nothing' },
  { id: 'drizzle', emoji: '🌦️', label: 'Drizzle' },
  { id: 'rain', emoji: '🌧️', label: 'Rain' },
  { id: 'freezing', emoji: '🧊', label: 'Freezing rain' },
  { id: 'sleet', emoji: '🌨️', label: 'Sleet (ice pellets)' },
  { id: 'mix', emoji: '🌨️', label: 'Rain and snow' },
  { id: 'snow', emoji: '❄️', label: 'Snow' },
  { id: 'hail', emoji: '🧊', label: 'Hail' },
];
export const FALLING_IDS = FALLING.map((f) => f.id);

// Cloud types a kid can tick (same ids as the Learn cloud spotter).
export const CLOUD_IDS = ['cumulus', 'stratus', 'cirrus', 'cumulonimbus', 'nimbostratus', 'altocumulus', 'altostratus', 'cirrostratus', 'cirrocumulus', 'stratocumulus', 'contrail'];

export const PROGRAMS = {
  cocorahs: {
    name: 'CoCoRaHS',
    url: 'https://www.cocorahs.org',
    what: 'Volunteers of every age measure rain, hail and snow each morning, and the National Weather Service uses their reports. A grown-up signs the family up, and reports use the standard 4-inch rain gauge.',
  },
  mping: {
    name: 'mPING',
    url: 'https://mping.ou.edu',
    what: "A free app from NOAA's National Severe Storms Laboratory. Tap what is falling and it goes to scientists who study rain, snow and ice.",
  },
  globe: {
    name: 'NASA GLOBE Observer',
    url: 'https://observer.globe.gov',
    what: "NASA's free app. Report the clouds you see and NASA matches it with satellite pictures taken over you at the same time.",
  },
};

// The weather model's view of the same thing, from WMO weather codes.
export function fallingFromCode(code) {
  if (code == null) return null;
  if ([56, 57].includes(code)) return 'freezing';
  if ([66, 67].includes(code)) return 'freezing';
  if (code >= 51 && code <= 55) return 'drizzle';
  if ((code >= 61 && code <= 65) || (code >= 80 && code <= 82)) return 'rain';
  if (code === 77) return 'sleet';
  if ((code >= 71 && code <= 75) || code === 85 || code === 86) return 'snow';
  if ([96, 99].includes(code)) return 'hail';
  if (code === 95) return 'rain';
  return 'none';
}

const fmt = (n, unit) => `${Number(n).toFixed(unit === 'mm' || unit === 'cm' ? 1 : 2).replace(/\.?0+$/, '') || '0'} ${unit}`;
const near = (a, b, tol) => Math.abs(a - b) <= tol;

// Compare one reading with the model. `model` = { precip24, snow24, cloud, code }
// (in the reading's units). Returns { text, match: true | false | null, model }.
export function compareReading(kind, reading, model, units = 'imperial') {
  const metric = units === 'metric';
  if (kind === 'rain') {
    const unit = metric ? 'mm' : 'in';
    const m = model?.precip24;
    if (m == null) return { text: 'The weather model has no rain total to compare with right now.', match: null, model: null };
    const tol = Math.max(metric ? 1.5 : 0.06, m * 0.25);
    const you = reading.value;
    if (you === 0 && m < (metric ? 0.3 : 0.01)) return { text: 'Your gauge and the weather model both say it stayed dry. Nice checking!', match: true, model: m };
    if (near(you, m, tol)) return { text: `Your gauge caught ${fmt(you, unit)}. The weather model figured ${fmt(m, unit)} for the last 24 hours. That's a match!`, match: true, model: m };
    const more = you > m;
    return {
      text: `Your gauge caught ${fmt(you, unit)}, ${more ? 'more' : 'less'} than the ${fmt(m, unit)} the weather model figured. Rain can be patchy, so real gauges like yours help scientists see what the model missed.`,
      match: false, model: m,
    };
  }
  if (kind === 'snow') {
    const unit = metric ? 'cm' : 'in';
    const m = model?.snow24;
    if (m == null) return { text: 'The weather model has no snow total to compare with right now.', match: null, model: null };
    const tol = Math.max(metric ? 2 : 0.75, m * 0.3);
    const you = reading.value;
    if (you === 0 && m < (metric ? 0.5 : 0.2)) return { text: 'No new snow, and the weather model agrees.', match: true, model: m };
    if (near(you, m, tol)) return { text: `You measured ${fmt(you, unit)} of new snow. The weather model figured ${fmt(m, unit)}. Close match!`, match: true, model: m };
    return { text: `You measured ${fmt(you, unit)} of new snow; the weather model figured ${fmt(m, unit)}. Snow drifts and melts, so measuring in a few spots and taking the middle helps.`, match: false, model: m };
  }
  if (kind === 'sky') {
    const you = SKY_COVER.find((c) => c.id === reading.cover);
    const m = coverOf(model?.cloud);
    if (!you || !m) return { text: 'The weather model has no cloud cover to compare with right now.', match: null, model: null };
    const gap = Math.abs(SKY_COVER.indexOf(you) - SKY_COVER.indexOf(m));
    if (gap === 0) return { text: `You saw ${you.label.toLowerCase()} sky, and the weather model says ${Math.round(model.cloud)}% cloud cover (${m.label.toLowerCase()}). Same answer!`, match: true, model: model.cloud };
    if (gap === 1) return { text: `You saw ${you.label.toLowerCase()} sky; the weather model says ${Math.round(model.cloud)}% (${m.label.toLowerCase()}). Very close!`, match: true, model: model.cloud };
    return { text: `You saw ${you.label.toLowerCase()} sky, but the weather model thinks ${Math.round(model.cloud)}% (${m.label.toLowerCase()}). Your eyes win: this is exactly why NASA asks people to look up!`, match: false, model: model.cloud };
  }
  if (kind === 'falling') {
    const m = fallingFromCode(model?.code);
    const you = FALLING.find((f) => f.id === reading.type);
    if (!you || !m) return { text: 'The weather model has no report for right now.', match: null, model: null };
    const mLabel = FALLING.find((f) => f.id === m).label.toLowerCase();
    const same = m === you.id || (you.id === 'mix' && ['rain', 'snow'].includes(m)) || (m === 'drizzle' && you.id === 'rain') || (m === 'rain' && you.id === 'drizzle');
    if (same) return { text: `You reported ${you.label.toLowerCase()}, and the forecast says ${mLabel} right now. You agree!`, match: true, model: m };
    return { text: `You reported ${you.label.toLowerCase()}, but the forecast says ${mLabel}. Reports like yours are how scientists catch the moment rain turns to snow or ice.`, match: false, model: m };
  }
  return { text: '', match: null, model: null };
}

// The line to copy into the program's own form.
export function reportLine(kind, reading, { units = 'imperial', when = '' } = {}) {
  const metric = units === 'metric';
  if (kind === 'rain') return `Rain: ${fmt(reading.value, metric ? 'mm' : 'in')} in my gauge${when ? `, read ${when}` : ''}`;
  if (kind === 'snow') return `New snow: ${fmt(reading.value, metric ? 'cm' : 'in')}${when ? `, measured ${when}` : ''}`;
  if (kind === 'sky') return `Sky: ${SKY_COVER.find((c) => c.id === reading.cover)?.label || reading.cover}${reading.clouds?.length ? `; clouds: ${reading.clouds.join(', ')}` : ''}${when ? `, ${when}` : ''}`;
  if (kind === 'falling') return `Falling: ${FALLING.find((f) => f.id === reading.type)?.label || reading.type}${when ? `, ${when}` : ''}`;
  return '';
}

// Days in a row with at least one reading, ending today (or yesterday, before today's first one).
export function scienceStreak(days, today) {
  const set = new Set(days);
  const back = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);
  let d = set.has(today) ? today : back(today, 1);
  let n = 0;
  while (set.has(d)) {
    n++;
    d = back(d, 1);
  }
  return n;
}
