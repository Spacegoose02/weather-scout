// Storm replay: play back archived national radar (the NEXRAD mosaic the Iowa
// Environmental Mesonet has kept every 5 minutes since 1995) for a famous
// storm, the biggest rain near you this past week, or any day you pick, with
// Rocky's narration on top. The browser loads the archived tiles straight
// from IEM, so this server only builds the frame list and the story.
import { sumHours } from './week.js';

const IEM = 'https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0';
const MIN = 60_000;
const HOUR = 60 * MIN;
export const MAX_FRAMES = 36;
export const MAX_HOURS = 36;
export const ARCHIVE_START = Date.parse('1995-01-01T00:00:00Z');
const N0Q_START = Date.parse('2010-11-13T16:30:00Z'); // 8-bit mosaic from here on; 4-bit N0R before
// The mosaic covers the lower 48.
const CONUS = { south: 20, north: 52, west: -130, east: -60 };
export const inMosaic = (lat, lon) => lat >= CONUS.south && lat <= CONUS.north && lon >= CONUS.west && lon <= CONUS.east;

const stamp = (ms) => new Date(ms).toISOString().replace(/[^0-9]/g, '').slice(0, 12); // 202008101700
export const frameUrl = (ms) => `${IEM}/ridge::USCOMP-${ms >= N0Q_START ? 'N0Q' : 'N0R'}-${stamp(ms)}/{z}/{x}/{y}.png`;

// Evenly spaced frames on 5-minute marks, at most MAX_FRAMES.
export function framesBetween(startMs, endMs) {
  const five = 5 * MIN;
  const start = Math.ceil(startMs / five) * five;
  const end = Math.floor(endMs / five) * five;
  if (!(end > start)) return [];
  const span = end - start;
  const step = Math.max(five, Math.ceil(span / (MAX_FRAMES - 1) / five) * five);
  const out = [];
  for (let t = start; t <= end && out.length < MAX_FRAMES; t += step) out.push({ time: new Date(t).toISOString(), url: frameUrl(t) });
  return out;
}

// Famous storms. Times are UTC. `kid` narration is science only; storms where
// many people were hurt are kept to the grown-up list (kidSafe: false).
export const FAMOUS = [
  {
    id: 'derecho-2020', emoji: '💨', kind: 'Derecho', title: 'The Iowa derecho', date: 'August 10, 2020', kidSafe: true,
    start: '2020-08-10T12:00:00Z', end: '2020-08-11T00:00:00Z', center: [41.8, -91.0], zoom: 6,
    blurb: 'A line of storms that raced about 770 miles in 14 hours with hurricane-strength winds.',
    steps: [
      { at: '2020-08-10T12:00:00Z', kid: 'Morning: storms are forming in eastern South Dakota and Nebraska. Keep your eye on them!', adult: 'Morning: a cluster of storms over eastern South Dakota and Nebraska begins to organize.' },
      { at: '2020-08-10T15:00:00Z', kid: 'See the line bend into a bow, like a bow and arrow? Strong wind is pushing the middle forward. Scientists call it a bow echo.', adult: 'The line bows out over central Iowa: a classic bow echo, with a rear-inflow jet driving damaging straight-line winds at its apex.' },
      { at: '2020-08-10T17:00:00Z', kid: 'Around noon, the strongest winds reach Cedar Rapids, Iowa. They were as strong as a big hurricane!', adult: 'Around noon CDT the apex crosses Cedar Rapids; the NWS estimated peak gusts near 140 mph.' },
      { at: '2020-08-10T20:00:00Z', kid: 'The bow zooms into Illinois, about as fast as a car on the highway.', adult: 'Moving at highway speed, the system crosses Illinois and the Chicago area.' },
      { at: '2020-08-10T23:00:00Z', kid: 'By evening it reaches Indiana and Ohio. A storm that travels this far with strong winds has a special name: a derecho!', adult: 'It weakens over Indiana and Ohio after about 770 miles in roughly 14 hours, one of the costliest thunderstorm events in US history.' },
    ],
  },
  {
    id: 'derecho-2012', emoji: '💨', kind: 'Derecho', title: 'The June 2012 derecho', date: 'June 29, 2012', kidSafe: true,
    start: '2012-06-29T16:00:00Z', end: '2012-06-30T05:00:00Z', center: [39.6, -81.5], zoom: 5,
    blurb: 'On a record-hot day, storms near Chicago grew into a bow that crossed the mountains and hit Washington, DC.',
    steps: [
      { at: '2012-06-29T16:00:00Z', kid: 'It is a super hot day. Storms pop up near Chicago, fed by all that hot, sticky air.', adult: 'Storms form in northern Illinois and Indiana in extreme heat and instability.' },
      { at: '2012-06-29T20:00:00Z', kid: 'The storms join up into a big bow over Ohio. Bows mean strong winds!', adult: 'The complex bows out across Ohio, producing widespread wind damage.' },
      { at: '2012-06-30T00:00:00Z', kid: 'Mountains usually break storms apart. Watch this one climb right over the Appalachians!', adult: 'Unusually, the derecho maintains itself across the Appalachians into West Virginia and Virginia.' },
      { at: '2012-06-30T02:30:00Z', kid: 'Around 10 PM it reaches Washington, DC, with gusts around 70 mph.', adult: 'Around 10 PM EDT it reaches the DC area with gusts near 70 mph; millions lost power.' },
      { at: '2012-06-30T04:30:00Z', kid: 'It finally reaches the Atlantic Ocean, about 700 miles from where it started!', adult: 'It moves off the Mid-Atlantic coast after roughly 700 miles in about 12 hours.' },
    ],
  },
  {
    id: 'blizzard-2016', emoji: '❄️', kind: 'Blizzard', title: 'The January 2016 blizzard', date: 'January 22–23, 2016', kidSafe: true,
    start: '2016-01-22T12:00:00Z', end: '2016-01-24T00:00:00Z', center: [39.2, -76.5], zoom: 6,
    blurb: 'A huge snowstorm that buried the Mid-Atlantic and New York City.',
    steps: [
      { at: '2016-01-22T12:00:00Z', kid: 'A storm from the Gulf of Mexico is spreading snow toward Virginia and Washington, DC.', adult: 'A Gulf low spreads snow into the Tennessee Valley, Virginia and the DC area.' },
      { at: '2016-01-22T20:00:00Z', kid: 'Snow is falling fast now. Snow looks softer and blurrier on radar than rain does.', adult: 'Heavy snow across the Mid-Atlantic; snow shows lower, smoother reflectivity than rain at the same rate.' },
      { at: '2016-01-23T06:00:00Z', kid: 'The storm moves out over the ocean and pulls ocean air back over land. More snow!', adult: 'The low deepens off the coast, wrapping Atlantic moisture inland in heavy bands.' },
      { at: '2016-01-23T15:00:00Z', kid: 'New York City is getting buried: Central Park ended up with about 27 inches!', adult: 'Bands pivot over New York; Central Park finished near 27.5 inches.' },
      { at: '2016-01-23T23:00:00Z', kid: 'The snow finally stops. Some mountain towns in West Virginia got more than 40 inches!', adult: 'Snow ends; totals topped 40 inches in the West Virginia highlands.' },
    ],
  },
  {
    id: 'lake-effect-2022', emoji: '🌨️', kind: 'Lake-effect snow', title: 'Buffalo lake-effect snow', date: 'November 18, 2022', kidSafe: true,
    start: '2022-11-18T00:00:00Z', end: '2022-11-19T00:00:00Z', center: [42.8, -78.9], zoom: 7,
    blurb: 'A narrow band of snow off Lake Erie that dropped about 6 feet south of Buffalo.',
    steps: [
      { at: '2022-11-18T00:00:00Z', kid: 'Freezing wind blows across Lake Erie, which is still warm from summer. The lake gives the air lots of moisture.', adult: 'Arctic air flows over a still-warm Lake Erie, a large lake-to-air temperature difference.' },
      { at: '2022-11-18T06:00:00Z', kid: 'See the skinny stripe of snow coming off the lake? That is a lake-effect snow band.', adult: 'A single intense band sets up, aligned with the wind along the lake.' },
      { at: '2022-11-18T14:00:00Z', kid: 'The band hardly moves, so the same towns get snow hour after hour, while places a few miles away barely get any.', adult: 'The band stalls over the southern Buffalo suburbs; snowfall rates reach several inches an hour while nearby areas stay clear.' },
      { at: '2022-11-18T22:00:00Z', kid: 'Orchard Park, New York, got about 6 feet of snow by the end of the storm!', adult: 'Storm totals near Orchard Park reached about 77 inches.' },
    ],
  },
  {
    id: 'harvey-2017', emoji: '🌀', kind: 'Hurricane', title: 'Hurricane Harvey comes ashore', date: 'August 25, 2017', kidSafe: true,
    start: '2017-08-25T18:00:00Z', end: '2017-08-26T10:00:00Z', center: [28.0, -97.0], zoom: 7,
    blurb: 'A Category 4 hurricane with a clear eye on radar, landing near Rockport, Texas.',
    steps: [
      { at: '2017-08-25T18:00:00Z', kid: 'Hurricane Harvey is a Category 4 storm close to Texas. See the round hole in the middle? That is the eye, where it is calm.', adult: 'Harvey, a Category 4, approaches the middle Texas coast with a well-defined eye on the Corpus Christi radar.' },
      { at: '2017-08-26T00:00:00Z', kid: 'The rain bands spin counterclockwise around the eye, like water going down a drain.', adult: 'Spiral bands rotate counterclockwise around the eyewall, the strongest winds in the ring around the eye.' },
      { at: '2017-08-26T03:00:00Z', kid: 'Around 10 PM the eye comes ashore near Rockport, Texas, with winds of 130 mph.', adult: 'Landfall near Rockport around 10 PM CDT at about 130 mph.' },
      { at: '2017-08-26T08:00:00Z', kid: 'Over land Harvey slows down and almost stops. A slow storm keeps raining on the same places, which is why it rained for days.', adult: 'Steering currents collapse and Harvey stalls, setting up days of extreme rain over southeast Texas.' },
    ],
  },
  {
    id: 'ian-2022', emoji: '🌀', kind: 'Hurricane', title: 'Hurricane Ian reaches Florida', date: 'September 28, 2022', kidSafe: true,
    start: '2022-09-28T12:00:00Z', end: '2022-09-29T04:00:00Z', center: [26.9, -82.0], zoom: 7,
    blurb: 'A powerful Category 4 hurricane landing on Florida’s southwest coast.',
    steps: [
      { at: '2022-09-28T12:00:00Z', kid: 'Hurricane Ian is just off Florida with winds around 155 mph. Find the eye!', adult: 'Ian peaks near 155 mph just off southwest Florida, the eye clear on radar.' },
      { at: '2022-09-28T19:05:00Z', kid: 'At 3:05 PM the eye comes ashore at Cayo Costa, Florida, with 150 mph winds.', adult: 'Landfall on Cayo Costa at 3:05 PM EDT, at 150 mph (Category 4).' },
      { at: '2022-09-29T00:00:00Z', kid: 'Over land the eye fills in and the storm slowly weakens, but the rain bands keep spinning across Florida.', adult: 'Inland, the eye fills and Ian weakens, while heavy rain bands spread across central Florida.' },
    ],
  },
  {
    id: 'moore-2013', emoji: '🌪️', kind: 'Tornado', title: 'The Moore, Oklahoma tornado', date: 'May 20, 2013', kidSafe: false,
    start: '2013-05-20T19:00:00Z', end: '2013-05-20T21:00:00Z', center: [35.33, -97.49], zoom: 9,
    blurb: 'An EF5 tornado through Moore, with a textbook hook echo next to the Oklahoma City radar.',
    steps: [
      { at: '2013-05-20T19:00:00Z', adult: 'A supercell develops southwest of Oklahoma City.' },
      { at: '2013-05-20T19:56:00Z', adult: 'At 2:56 PM CDT the tornado touches down near Newcastle.' },
      { at: '2013-05-20T20:15:00Z', adult: 'Look for the hook echo curling around the storm’s southwest side as it moves through Moore.' },
      { at: '2013-05-20T20:35:00Z', adult: 'The tornado lifts after about 39 minutes and 14 miles. It was rated EF5.' },
    ],
  },
  {
    id: 'el-reno-2013', emoji: '🌪️', kind: 'Tornado', title: 'The El Reno tornado', date: 'May 31, 2013', kidSafe: false,
    start: '2013-05-31T22:30:00Z', end: '2013-06-01T00:30:00Z', center: [35.5, -97.95], zoom: 9,
    blurb: 'The widest tornado on record, 2.6 miles across.',
    steps: [
      { at: '2013-05-31T22:30:00Z', adult: 'A supercell moves southeast toward El Reno, west of Oklahoma City.' },
      { at: '2013-05-31T23:03:00Z', adult: 'At 6:03 PM CDT the tornado forms and grows quickly.' },
      { at: '2013-05-31T23:20:00Z', adult: 'It turns northeast and widens to 2.6 miles, the widest tornado on record.' },
      { at: '2013-05-31T23:43:00Z', adult: 'It lifts after about 40 minutes. Its fast changes in size and direction caught experienced chasers.' },
    ],
  },
  {
    id: 'outbreak-2011', emoji: '🌪️', kind: 'Tornado outbreak', title: 'The April 2011 Super Outbreak', date: 'April 27, 2011', kidSafe: false,
    start: '2011-04-27T17:00:00Z', end: '2011-04-28T05:00:00Z', center: [33.6, -87.5], zoom: 6,
    blurb: 'Rows of supercells across the South during the largest tornado outbreak on record.',
    steps: [
      { at: '2011-04-27T17:00:00Z', adult: 'Discrete supercells line up across Mississippi and Alabama, each its own storm.' },
      { at: '2011-04-27T22:10:00Z', adult: 'Around 5:10 PM CDT a long-track EF4 tornado moves through Tuscaloosa toward Birmingham.' },
      { at: '2011-04-28T02:00:00Z', adult: 'Supercells continue into Georgia and Tennessee overnight. April 25 to 28 brought more than 350 tornadoes.' },
    ],
  },
  {
    id: 'quad-state-2021', emoji: '🌪️', kind: 'Tornado', title: 'The December 2021 tornado outbreak', date: 'December 10, 2021', kidSafe: false,
    start: '2021-12-11T00:00:00Z', end: '2021-12-11T06:00:00Z', center: [36.6, -88.5], zoom: 7,
    blurb: 'A rare December supercell that tracked from Arkansas through western Kentucky.',
    steps: [
      { at: '2021-12-11T00:00:00Z', adult: 'A long-lived supercell crosses northeast Arkansas toward the Missouri Bootheel, very rare for December.' },
      { at: '2021-12-11T03:30:00Z', adult: 'Around 9:30 PM CST the tornado moves through Mayfield, Kentucky.' },
      { at: '2021-12-11T05:00:00Z', adult: 'The Mayfield tornado stayed on the ground about 165 miles and was rated EF4.' },
    ],
  },
];

// The biggest rain near a place in the last week (from the hourly week data),
// as a replay window with an automatic story.
export function recentStorm(week, { units = 'imperial', now = Date.now() } = {}) {
  const metric = units === 'metric';
  const hours = (week?.hours || []).filter((h) => h.epoch <= now && h.epoch >= now - 7 * 24 * HOUR && h.precip != null);
  if (!hours.length) return null;
  const peak = hours.reduce((a, h) => (h.precip > a.precip ? h : a));
  if (peak.precip < (metric ? 1.5 : 0.06)) return null;
  const wet = metric ? 0.3 : 0.01;
  const i = hours.indexOf(peak);
  let s = i;
  while (s > 0 && hours[s - 1].precip >= wet && peak.epoch - hours[s - 1].epoch < 12 * HOUR) s--;
  let e = i;
  while (e < hours.length - 1 && hours[e + 1].precip >= wet && hours[e + 1].epoch - peak.epoch < 12 * HOUR) e++;
  const start = hours[s].epoch - 2 * HOUR;
  const end = Math.min(hours[e].epoch + 2 * HOUR, now - 10 * MIN);
  const total = sumHours(hours, 'precip', hours[s].epoch, hours[e].epoch + 1);
  const snow = sumHours(hours, 'snow', hours[s].epoch, hours[e].epoch + 1) || 0;
  const unit = metric ? 'mm' : 'in';
  const fmt = (v) => `${metric ? Math.round(v) : Math.round(v * 100) / 100} ${unit}`;
  const clock = (t) => t.slice(11, 13) === '00' ? 'midnight' : `${Number(t.slice(11, 13)) % 12 || 12} ${Number(t.slice(11, 13)) < 12 ? 'AM' : 'PM'}`;
  const day = new Date(`${peak.time.slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC' });
  const isSnow = snow >= (metric ? 1 : 0.5);
  const what = isSnow ? 'snow' : 'rain';
  return {
    id: 'recent', emoji: isSnow ? '❄️' : '🌧️', kind: 'Near you', title: `${isSnow ? 'Snow' : 'Rain'} near you on ${day}`, date: day, kidSafe: true,
    start: new Date(start).toISOString(), end: new Date(end).toISOString(), center: null, zoom: 8,
    blurb: `The wettest stretch at your place this week: about ${fmt(total)} of precipitation.`,
    steps: [
      { at: new Date(hours[s].epoch).toISOString(), kid: `The ${what} reached your place around ${clock(hours[s].time)}. Watch it slide in on the radar!`, adult: `Precipitation began at your place around ${clock(hours[s].time)}.` },
      { at: new Date(peak.epoch).toISOString(), kid: `The heaviest part came around ${clock(peak.time)}: ${fmt(peak.precip)} in just one hour!`, adult: `Heaviest hour around ${clock(peak.time)}: ${fmt(peak.precip)}.` },
      { at: new Date(hours[e].epoch).toISOString(), kid: `It tapered off around ${clock(hours[e].time)}. In all, about ${fmt(total)} fell. Did your rain gauge catch it?`, adult: `It ended around ${clock(hours[e].time)}, about ${fmt(total)} in all (model estimate).` },
    ],
  };
}

const bad = (msg, code = 400) => Object.assign(new Error(msg), { statusCode: code });

export function registerReplay(app, { weekFor, latLonSchema, loc }) {
  const withFrames = (s) => ({ ...s, frames: framesBetween(Date.parse(s.start), Date.parse(s.end)) });
  app.get('/api/replay/storms', {
    schema: { querystring: { type: 'object', properties: { kid: { type: 'string', enum: ['0', '1', 'true', 'false'] } } } },
  }, async (req, reply) => {
    reply.header('cache-control', 'public, max-age=86400');
    const kid = req.query.kid === '1' || req.query.kid === 'true';
    return { storms: FAMOUS.filter((s) => !kid || s.kidSafe).map(withFrames) };
  });
  app.get('/api/replay/recent', { schema: latLonSchema }, async (req) => {
    const l = loc(req.query);
    if (!inMosaic(l.lat, l.lon)) return { storm: null, outside: true };
    const wk = await weekFor(l).catch(() => null);
    const s = recentStorm(wk, { units: l.units });
    return { storm: s ? { ...withFrames(s), center: [l.lat, l.lon] } : null };
  });
  // Any stretch of up to 36 hours since 1995.
  app.get('/api/replay/frames', {
    schema: { querystring: { type: 'object', required: ['start'], properties: { start: { type: 'string', maxLength: 30 }, hours: { type: 'number', minimum: 1, maximum: MAX_HOURS } } } },
  }, async (req) => {
    const start = Date.parse(req.query.start);
    if (!Number.isFinite(start)) throw bad('Pick a date and time.');
    if (start < ARCHIVE_START) throw bad('The radar archive starts on January 1, 1995.');
    const end = Math.min(start + (req.query.hours || 6) * HOUR, Date.now() - 10 * MIN);
    if (end <= start) throw bad('Pick a time in the past.');
    return { start: new Date(start).toISOString(), end: new Date(end).toISOString(), frames: framesBetween(start, end) };
  });
}
