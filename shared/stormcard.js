// Storm report cards: one storm cell's stats in one place, the way a storm
// chaser reads them. The radar's storm tracking (SCIT) gives height, core
// strength, motion and its own hail and rotation flags; MRMS adds the biggest
// hail and strongest spin near the storm in the last hour and what is falling;
// the lightning feed adds how often it flashes and whether that is climbing.
//
// Each stat gets a grade from 0 (nothing to see) to 4 (extreme), and the
// storm's power stars (1 to 5) come from its strongest stat, so a kid can see
// at a glance why one storm matters more than another.
import { CELL_LEVELS, cellLevel } from './stormcells.js';
import { compassWord } from './lightning.js';

export const CARD_LIGHTNING_MILES = 10; // NWS: lightning reaches about 10 miles from a storm
export const CARD_LIGHTNING_MIN = 10; // flashes are counted over the last 10 minutes
export const CARD_RADAR_MILES = 6; // hail and spin within this far of the storm's centre
const EVEREST_FT = 29_032;

export const GRADE_WORDS = ['none', 'low', 'moderate', 'high', 'extreme'];
export const GRADE_COLORS = ['#8a94a6', '#5aa9e6', '#f2c12e', '#f08a24', '#e0322b'];

const step = (v, cuts) => {
  let g = 0;
  for (const c of cuts) if (v >= c) g++;
  return g;
};

// Flashes in the last 10 minutes and the 10 before -> grade, rate and trend.
// A "lightning jump" (the rate at least doubling to 10 or more) often comes
// before a storm turns severe: forecasters watch for it.
export function lightningStat(l) {
  if (!l) return null;
  if (l.unavailable) return { key: 'lightning', icon: '⚡', label: 'Lightning', value: 'Feed warming up', grade: 0, missing: true, kid: 'Rocky is still listening for lightning. Check again in a minute.' };
  const now = l.last10 || 0;
  const before = l.prev10 || 0;
  const perMin = Math.round((now / CARD_LIGHTNING_MIN) * 10) / 10;
  const trend = now >= 10 && now >= before * 2 ? 'jump' : now > before * 1.25 && now - before >= 3 ? 'rising' : before > now * 1.25 && before - now >= 3 ? 'falling' : 'steady';
  const grade = step(now, [1, 10, 50, 150]);
  const trendWord = { jump: 'jumping fast', rising: 'climbing', falling: 'slowing down', steady: 'steady' }[trend];
  return {
    key: 'lightning', icon: '⚡', label: 'Lightning', grade, trend,
    count: now, perMin,
    value: now ? `${now} flash${now === 1 ? '' : 'es'} in ${CARD_LIGHTNING_MIN} min` : 'None in 10 min',
    detail: now ? `About ${perMin} a minute, ${trendWord}` : before ? 'It flashed earlier and has quieted down' : 'No flashes within 10 miles',
    kid: now >= 50 ? 'This storm is flashing like a camera! Stay inside.' : now ? `Rocky counted ${now} flash${now === 1 ? '' : 'es'}. When thunder roars, go indoors!` : 'No lightning right now.',
  };
}

// Biggest hail from the storm tracker's estimate or MRMS in the last hour (inches).
export function hailStat(cell, radar = {}) {
  const tracker = cell.hailIn || 0;
  const mrms = radar.hail?.inches || 0;
  const inches = Math.max(tracker, mrms);
  const posh = cell.posh ?? null;
  if (!(inches >= 0.25) && !(posh > 0)) {
    return { key: 'hail', icon: '🧊', label: 'Hail', grade: 0, value: 'None seen', detail: radar.hail ? 'No hail on the radar in the last hour' : 'No hail flagged', kid: 'No hail. Phew!' };
  }
  const word = radar.hail?.word && mrms >= tracker ? radar.hail.word : null;
  const grade = inches >= 0.25 ? step(inches, [0.25, 0.75, 1, 2]) : posh >= 50 ? 2 : 1;
  const size = inches >= 0.25 ? `Up to ${Number(inches.toFixed(inches < 1 ? 2 : 1))} in` : `${posh}% chance of big hail`;
  return {
    key: 'hail', icon: '🧊', label: 'Hail', grade, inches: inches || null,
    value: word ? `${size} (${word})` : size,
    detail: posh > 0 ? `${posh}% chance of severe hail` : 'From radar, last hour',
    kid: inches >= 1 ? `Hail as big as a ${word || 'quarter'}! That can dent cars.` : inches >= 0.25 ? `Little hail${word ? `, about ${word} size` : ''}.` : 'It might make some hail.',
  };
}

// Spin: the tracker's tornado vortex signature or mesocyclone flag, or the
// MRMS low-level rotation (azimuthal shear, s⁻¹) near the storm in the last hour.
export function rotationStat(cell, radar = {}) {
  const shear = radar.rotation || 0;
  // Radar shear alone tops out at "strong": only the tracker's tornado vortex
  // signature earns extreme, since shear fields can be noisy.
  const fromShear = Math.min(3, step(shear, [0.005, 0.008, 0.011, 0.014]));
  const grade = Math.max(cell.tvs ? 4 : cell.meso ? 3 : 0, fromShear);
  const value = cell.tvs ? 'Tornado vortex signature' : cell.meso ? 'Rotating (mesocyclone)' : ['None', 'Weak spin', 'Some spin', 'Strong spin'][fromShear];
  return {
    key: 'rotation', icon: '🌪️', label: 'Spin', grade, value,
    detail: grade ? 'Spin is not proof of a tornado. Watch for warnings.' : 'No rotation tracked',
    kid: grade >= 3 ? 'This storm is spinning! Grown-ups will watch for a tornado warning.' : grade ? 'A little bit of spin, like a slow top.' : 'No spinning.',
  };
}

// Echo top in thousands of feet -> how tall the storm is.
export function heightStat(cell) {
  if (cell.top == null) return null;
  const ft = cell.top * 1000;
  const everests = Math.round((ft / EVEREST_FT) * 10) / 10;
  return {
    key: 'height', icon: '🏔️', label: 'Height', grade: step(cell.top, [20, 35, 45, 55]),
    value: `${ft.toLocaleString('en-US')} ft`,
    detail: `About ${Math.round((ft / 5280) * 10) / 10} miles up`,
    kid: everests >= 1 ? `Taller than ${everests >= 1.5 ? `${everests} Mount Everests` : 'Mount Everest'}!` : 'Shorter than Mount Everest.',
  };
}

// Strongest reflectivity: how hard it rains (or hails) in the core.
export function coreStat(cell) {
  if (cell.dbz == null) return null;
  const grade = step(cell.dbz, [40, 50, 55, 60]);
  return {
    key: 'core', icon: '🌧️', label: 'Rain core', grade,
    value: `${cell.dbz} dBZ`,
    detail: ['Light to moderate rain', 'Heavy rain', 'Very heavy rain', 'Torrential rain, maybe hail', 'Extreme: likely hail'][grade],
    kid: grade >= 3 ? 'Buckets of rain and maybe hail!' : grade >= 1 ? 'Heavy rain.' : 'Some rain.',
  };
}

export function motionStat(cell) {
  if (cell.heading == null || !cell.mph) return { key: 'motion', icon: '🧭', label: 'Moving', grade: 0, value: 'Barely moving', detail: 'Slow storms can flood', kid: 'This storm is standing still.' };
  const dir = compassWord(cell.heading);
  return {
    key: 'motion', icon: '🧭', label: 'Moving', grade: 0,
    value: `${dir} at ${cell.mph} mph`,
    detail: cell.mph >= 50 ? 'Fast mover: less time to get ready' : 'Track dots every 15 minutes on the map',
    kid: cell.mph >= 40 ? `Zooming ${dir} as fast as a car on the highway!` : `Heading ${dir} at ${cell.mph} mph.`,
  };
}

/**
 * Builds a report card for one cell.
 * @param cell     a cell from parseCells / cellsNear
 * @param radar    { hail: { inches, word }, rotation, falling } from MRMS, parts optional
 * @param lightning { last10, prev10 } flash counts, { unavailable: true }, or null when lightning is off
 */
export function stormReportCard(cell, { radar = {}, lightning = null } = {}) {
  const stats = [coreStat(cell), heightStat(cell), lightningStat(lightning), hailStat(cell, radar), rotationStat(cell, radar), motionStat(cell)].filter(Boolean);
  const top = Math.max(0, ...stats.map((s) => s.grade || 0));
  const power = Math.min(5, 1 + top);
  // MRMS hail can lift the storm's level above the tracker's own call. Spin
  // only comes from the tracker's flags: shear on its own is too noisy.
  const hail = stats.find((s) => s.key === 'hail');
  const level = cellLevel({ ...cell, hailIn: Math.max(cell.hailIn || 0, hail?.inches || 0) });
  const lvl = CELL_LEVELS[level];
  const flash = stats.find((s) => s.key === 'lightning');
  const notes = [];
  if (flash?.trend === 'jump') notes.push({ text: 'Lightning jump: the flash rate at least doubled in 10 minutes. Storms that do this often turn severe soon.', kid: 'Rocky\'s storm alarm: the lightning just got way busier!' });
  if (radar.falling === 'snow' && flash?.count > 0) notes.push({ text: 'Thundersnow: lightning in a snowstorm. Rare and loud!', kid: 'Thundersnow! Lightning while it snows. That is super rare!' });
  if (radar.falling === 'hail') notes.push({ text: 'The radars see rain mixed with hail falling now.', kid: 'The radar sees hail falling right now.' });
  const best = stats.filter((s) => s.grade).sort((a, b) => b.grade - a.grade)[0];
  return {
    id: cell.id,
    radar: cell.radar,
    t: cell.t,
    lat: cell.lat,
    lon: cell.lon,
    level,
    label: lvl.label,
    color: lvl.color,
    power,
    powerWhy: best ? `Strongest stat: ${best.label.toLowerCase()} (${GRADE_WORDS[best.grade]})` : 'Nothing strong yet',
    falling: radar.falling || null,
    stats,
    notes,
    kid: power >= 4 ? 'This is a big, strong storm. Stay inside and listen to grown-ups.' : power >= 3 ? 'A strong storm. Watch it from a window, not outside.' : 'A small storm. Rain and maybe thunder.',
  };
}

export const powerStars = (n) => '★'.repeat(n) + '☆'.repeat(5 - n);
