// Garden & frost helper: frost tonight, what the soil is warm enough for,
// whether to water this week, and where the season stands against the place's
// usual last spring and first fall freeze. Pure functions (server and tests).
// Soil temperatures are common extension-service rules of thumb for seeds.

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAY = 86_400_000;

export const CROPS = [
  { id: 'cool', emoji: '🥬', name: 'Peas, spinach, lettuce, radishes', soilF: 40, frostOk: true },
  { id: 'roots', emoji: '🥕', name: 'Carrots, beets, onions, potatoes', soilF: 45, frostOk: true },
  { id: 'warm', emoji: '🌽', name: 'Beans, corn, cucumbers', soilF: 60, frostOk: false },
  { id: 'heat', emoji: '🍅', name: 'Tomatoes, peppers, squash, melons', soilF: 65, frostOk: false, nightF: 50 },
];

const toF = (v, metric) => (v == null ? null : metric ? v * 9 / 5 + 32 : v);
const fromF = (f, metric) => (metric ? Math.round(((f - 32) * 5) / 9 * 10) / 10 : f);

// Frost words for one night's low.
export function frostLevel(low, metric = false) {
  const f = toF(low, metric);
  if (f == null) return null;
  if (f <= 28) return 'hard';
  if (f <= 32) return 'freeze';
  if (f <= 36) return 'frost';
  return null;
}
export const FROST_WORDS = {
  hard: { emoji: '🥶', label: 'Hard freeze', tip: 'Bring potted plants inside and cover everything tender. Even tough plants can be hurt.' },
  freeze: { emoji: '🧊', label: 'Freeze', tip: 'Cover tender plants with a sheet or bucket (not plastic touching the leaves), and water the soil in the afternoon so it holds heat.' },
  frost: { emoji: '❄️', label: 'Frost possible', tip: 'Frost can form on plants even above freezing on clear, calm nights. Cover tender plants to be safe.' },
};

// "April 12" -> "04-12"
export function mdFromWords(words) {
  const m = /^([A-Z][a-z]+) (\d{1,2})$/.exec(words || '');
  if (!m) return null;
  const i = MONTHS.indexOf(m[1]);
  return i < 0 ? null : `${String(i + 1).padStart(2, '0')}-${m[2].padStart(2, '0')}`;
}
const nextDate = (md, today) => {
  const y = Number(today.slice(0, 4));
  const d = `${y}-${md}`;
  return d >= today ? d : `${y + 1}-${md}`;
};
const daysUntil = (date, today) => Math.round((Date.parse(`${date}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / DAY);
const words = (date) => `${MONTHS[Number(date.slice(5, 7)) - 1]} ${Number(date.slice(8, 10))}`;
const shift = (date, days) => new Date(Date.parse(`${date}T12:00:00Z`) + days * DAY).toISOString().slice(0, 10);

// Where the growing season stands. `odds` is the season-odds card (north of the equator).
export function seasonPhase(odds, today) {
  const last = mdFromWords(odds?.lastFreeze?.typical);
  const lastLate = mdFromWords(odds?.lastFreeze?.latest);
  const first = mdFromWords(odds?.firstFreeze?.typical);
  const firstEarly = mdFromWords(odds?.firstFreeze?.earliest);
  if (!last || !first) {
    if (odds?.firstFreeze && odds.firstFreeze.happens != null && odds.firstFreeze.happens < 50) {
      return { phase: 'mild', text: 'Freezes are rare here, so you can garden all year. Plant cool crops in the cooler months and heat lovers when it warms up.' };
    }
    return null;
  }
  const md = today.slice(5);
  const growing = md > last && md < first;
  const lastNext = nextDate(last, today);
  const seasonDays = daysUntil(`2001-${first}`, '2001-01-01') - daysUntil(`2001-${last}`, '2001-01-01');
  if (growing) {
    const firstDate = nextDate(first, today);
    return {
      phase: 'growing',
      lastFreeze: odds.lastFreeze.typical,
      firstFreeze: odds.firstFreeze.typical,
      firstFreezeEarly: odds.firstFreeze.earliest,
      seasonDays,
      daysLeft: daysUntil(firstDate, today),
      text: `Growing season: the first fall freeze usually comes around ${odds.firstFreeze.typical}${firstEarly ? ` (as early as ${odds.firstFreeze.earliest})` : ''}, about ${daysUntil(firstDate, today)} days from now.`,
    };
  }
  const seedStart = shift(lastNext, -49); // about 7 weeks before the last freeze
  const safe = lastLate ? nextDate(lastLate, today) : lastNext;
  const toLast = daysUntil(lastNext, today);
  const seedText = daysUntil(seedStart, today) > 0
    ? `Start tomato and pepper seeds indoors around ${words(seedStart)}, about 7 weeks before.`
    : 'It is time to start tomato and pepper seeds indoors if you have not yet.';
  return {
    phase: 'planning',
    lastFreeze: odds.lastFreeze.typical,
    lastFreezeLate: odds.lastFreeze.latest,
    firstFreeze: odds.firstFreeze.typical,
    seasonDays,
    daysToLastFreeze: toLast,
    seedStart: words(seedStart),
    safeDate: words(safe),
    text: `Planning time: the last spring freeze is usually around ${odds.lastFreeze.typical} (${toLast} days away)${lastLate ? `, and has come as late as ${odds.lastFreeze.latest}` : ''}. ${seedText}`,
  };
}

// The whole card. week: normalized week data; daily: forecast daily rows (low, precipTotal, precipChance);
// odds: season odds (or null); units: 'imperial' | 'metric'.
export function gardenReport({ week, daily, odds, units = 'imperial', today, now = Date.now() }) {
  const metric = units === 'metric';
  // Tonight and the next two nights: the lowest hourly temperature from 6 PM to
  // 10 AM (local), or the next morning's daily low when hours are missing.
  const startDay = today || daily?.[0]?.time;
  const nights = [0, 1, 2].map((n) => {
    const date = startDay ? shift(startDay, n) : daily?.[n]?.time;
    const from = `${date}T18:00`;
    const to = `${shift(date, 1)}T10:00`;
    const temps = (week?.hours || []).filter((h) => h.time >= from && h.time <= to && h.temp != null).map((h) => h.temp);
    const low = temps.length >= 6 ? Math.min(...temps) : (daily || []).find((d) => d.time === shift(date, 1))?.low ?? null;
    return { date, low, level: frostLevel(low, metric) };
  }).filter((n) => n.date);
  const worst = nights.find((n) => n.level === 'hard') || nights.find((n) => n.level === 'freeze') || nights.find((n) => n.level === 'frost') || null;
  const freezeWeek = (daily || []).slice(0, 7).some((d) => frostLevel(d.low, metric) && frostLevel(d.low, metric) !== 'frost');

  // Soil at 6 cm: the latest reading, and how it changed over 3 days.
  const soilHours = (week?.hours || []).filter((h) => h.soil != null && h.epoch <= now);
  const soilNow = soilHours.at(-1)?.soil ?? null;
  const soil3 = soilHours.find((h) => h.epoch >= now - 3 * DAY)?.soil ?? null;
  // Average over the last day evens out the afternoon peak.
  const lastDay = soilHours.filter((h) => h.epoch >= now - DAY);
  const soilAvg = lastDay.length ? lastDay.reduce((s, h) => s + h.soil, 0) / lastDay.length : soilNow;
  const nextNightsF = (daily || []).slice(0, 7).map((d) => toF(d.low, metric)).filter((v) => v != null);
  const crops = CROPS.map((c) => {
    const soilF = toF(soilAvg, metric);
    const warmEnough = soilF != null && soilF >= c.soilF;
    const frostSafe = c.frostOk || !freezeWeek;
    const nightsOk = !c.nightF || (nextNightsF.length && Math.min(...nextNightsF) >= c.nightF);
    let why = '';
    if (soilF == null) why = 'No soil reading right now';
    else if (!warmEnough) why = `Soil needs ${Math.round(fromF(c.soilF, metric))}${metric ? '°C' : '°F'}`;
    else if (!frostSafe) why = 'A freeze is in the forecast';
    else if (!nightsOk) why = `Nights need to stay above ${Math.round(fromF(c.nightF, metric))}${metric ? '°C' : '°F'}`;
    return { ...c, soil: Math.round(fromF(c.soilF, metric) * 10) / 10, ready: warmEnough && frostSafe && !!nightsOk, why };
  });

  // Water: about an inch (25 mm) a week while plants are growing.
  const need = metric ? 25 : 1;
  const past7 = (week?.past || []).reduce((s, d) => s + (d.precip || 0), 0);
  const next3 = (daily || []).slice(0, 3).reduce((s, d) => s + (d.precipTotal || 0) * ((d.precipChance ?? 100) >= 50 ? 1 : 0.5), 0);
  const dormant = toF(soilAvg, metric) != null && toF(soilAvg, metric) < 40;
  let water;
  const amt = (v) => `${metric ? Math.round(v) : Math.round(v * 10) / 10} ${metric ? 'mm' : 'in'}`;
  if (dormant) water = { status: 'dormant', text: `Plants are resting in the cold soil, so they need little water. ${amt(past7)} of rain fell this week.` };
  else if (past7 >= need) water = { status: 'plenty', text: `${amt(past7)} of rain this week. Plenty, so skip watering.` };
  else if (past7 + next3 >= need) water = { status: 'wait', text: `${amt(past7)} of rain this week, and about ${amt(next3)} more is on the way. Wait for it.` };
  else water = { status: 'water', text: `Only ${amt(past7)} of rain this week. Give the garden about ${amt(need - past7 - next3)} of water, early in the morning.` };

  const season = seasonPhase(odds, today);
  let tip;
  if (worst) tip = `${FROST_WORDS[worst.level].emoji} ${worst.level === 'frost' ? 'Frost could form' : 'It will freeze'} ${worst.date === nights[0]?.date ? 'tonight' : `on ${new Date(`${worst.date}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' })} night`}. ${FROST_WORDS[worst.level].tip}`;
  else if (crops.some((c) => c.ready)) tip = `🌱 The soil is warm enough to plant ${crops.filter((c) => c.ready).at(-1).name.toLowerCase()}.`;
  else if (season?.phase === 'planning') tip = '📋 A good time to plan beds, order seeds and clean tools.';
  else tip = '🌱 Keep an eye on the soil: it warms up a little every sunny day.';

  return {
    units: { temp: metric ? '°C' : '°F', precip: metric ? 'mm' : 'in' },
    nights,
    frost: worst ? { ...worst, ...FROST_WORDS[worst.level] } : null,
    soil: soilNow == null ? null : { now: Math.round(soilNow * 10) / 10, avg: Math.round(soilAvg * 10) / 10, change3d: soil3 == null ? null : Math.round((soilNow - soil3) * 10) / 10 },
    crops,
    water: { ...water, past7: Math.round(past7 * 100) / 100, next3: Math.round(next3 * 100) / 100, need },
    season,
    tip,
  };
}
