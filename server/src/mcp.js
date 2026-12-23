// Weather Scout as an MCP server, so AI assistants (Claude, ChatGPT, Home
// Assistant's Assist, agents) can ask it about the weather. See docs/AI.md.
//
// Streamable HTTP transport, stateless: every POST /mcp carries one JSON-RPC
// message (or a batch) and gets a plain JSON answer. No sessions, no server push.
// Needs an app key with the `ai` scope (Family & settings, Connected apps), as
// "Authorization: Bearer wsk_..." or ?key= for clients that only take a URL.
// Every tool is read-only and weather-only: no family data is reachable here.
import { weatherContext, tropicsContext } from './ai.js';
import { severeContext } from './severectx.js';

export const PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const SERVER_INFO = { name: 'weather-scout', title: 'Weather Scout', version: '0.1.0' };
const INSTRUCTIONS = [
  'Weather Scout is a family weather server. Its tools return live weather for any place:',
  'the forecast blend, National Weather Service alerts, air quality, the Storm Prediction Center severe outlook,',
  'hurricanes, live lightning and road and sky cameras. With no place given, tools use the family\'s home location.',
  'Use find_place first to turn a town name into coordinates. get_kid_summary is written for children',
  '(what to wear, playground safety) and is a good start for questions from or about kids.',
].join(' ');

// JSON-RPC error codes.
const PARSE = -32700;
const INVALID = -32600;
const NO_METHOD = -32601;
const BAD_PARAMS = -32602;

const where = {
  lat: { type: 'number', minimum: -90, maximum: 90, description: 'Latitude. Leave out lat, lon and place for the home location.' },
  lon: { type: 'number', minimum: -180, maximum: 180, description: 'Longitude.' },
  place: { type: 'string', maxLength: 100, description: 'A town or city name, used when lat and lon are not given (for example "Richmond, VA").' },
  units: { type: 'string', enum: ['imperial', 'metric'], description: 'Units for the answer. Defaults to the server setting.' },
};
const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true };
const r0 = (v) => (v == null ? null : Math.round(v));

class ToolError extends Error {}

const STATES = {
  AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware', DC: 'District of Columbia', FL: 'Florida', GA: 'Georgia',
  HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan',
  MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York',
  NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota',
  TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont', VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming',
};

// The geocoder only matches a bare name, so "Richmond, VA" searches "Richmond" and
// puts the Virginia one first. AI assistants nearly always add the state.
export async function searchPlace(geocode, text) {
  const [head, ...rest] = String(text).split(',').map((x) => x.trim()).filter(Boolean);
  if (!head) return [];
  const hits = (await geocode(head)) || [];
  const hint = rest.join(' ').toLowerCase();
  if (!hint) return hits;
  const words = [hint, (STATES[hint.toUpperCase()] || '').toLowerCase()].filter(Boolean);
  const fits = (h) => words.some((w) => h.name.toLowerCase().includes(w) || (h.country || '').toLowerCase() === w);
  return [...hits.filter(fits), ...hits.filter((h) => !fits(h))];
}

export function mcpTools(d) {
  // Resolve lat/lon, a place name, or the home location into { l, name }.
  const placeOf = async (a = {}) => {
    const units = a.units || d.cfg.units;
    if (Number.isFinite(a.lat) && Number.isFinite(a.lon)) return { l: d.loc({ lat: a.lat, lon: a.lon, units }), name: a.place || null };
    if (a.place) {
      const hits = await searchPlace(d.geocode, a.place);
      if (!hits?.length) throw new ToolError(`Could not find a place called "${a.place}". Try find_place with another spelling, or give lat and lon.`);
      return { l: d.loc({ lat: hits[0].lat, lon: hits[0].lon, units }), name: hits[0].name };
    }
    const home = d.cfg.defaultLocation;
    return { l: d.loc({ lat: home.lat, lon: home.lon, units }), name: home.name };
  };
  const placeInput = { type: 'object', properties: where, additionalProperties: false };
  const named = (p) => ({ name: p.name, lat: p.l.lat, lon: p.l.lon });

  return [
    {
      name: 'find_place',
      title: 'Find a place',
      description: 'Look up a town, city or landmark and get its coordinates. Use the lat and lon with the other tools.',
      inputSchema: { type: 'object', required: ['query'], properties: { query: { type: 'string', minLength: 2, maxLength: 100 } }, additionalProperties: false },
      run: async ({ query }) => {
        const hits = await searchPlace(d.geocode, query);
        const places = hits.slice(0, 5).map((h) => ({ name: h.name, lat: h.lat, lon: h.lon }));
        const text = places.length ? places.map((p) => `${p.name}: ${p.lat}, ${p.lon}`).join('\n') : `No place found for "${query}".`;
        return { text, data: { places } };
      },
    },
    {
      name: 'get_weather',
      title: 'Weather now and forecast',
      description: 'Current conditions, rain in the next two hours, the next 12 hours, a 7-day forecast, air quality and active weather alerts for one place.',
      inputSchema: placeInput,
      run: async (a) => {
        const p = await placeOf(a);
        const [fc, al, aq] = await Promise.all([d.forecast(p.l), d.settle(d.alerts(p.l)), d.settle(d.air(p.l))]);
        const alerts = al?.alerts || [];
        const rain = d.nextRainText(fc.minutely);
        const text = `${weatherContext({ place: named(p), forecast: fc, alerts, air: aq })}${rain ? `\nNext two hours: ${rain}` : ''}`;
        const c = fc.current || {};
        const data = {
          place: named(p),
          units: fc.units,
          timezone: fc.timezone,
          current: { time: c.time, label: c.label, temp: c.temp, feelsLike: c.feelsLike, humidity: c.humidity, windSpeed: c.windSpeed, windGust: c.windGust, windDir: c.windDir, uv: c.uv, isDay: c.isDay },
          nextTwoHours: rain || null,
          hourly: (fc.hourly || []).slice(0, 12).map((h) => ({ time: h.time, label: h.label, temp: r0(h.temp), precipChance: h.precipChance, windSpeed: r0(h.windSpeed) })),
          daily: (fc.daily || []).slice(0, 7).map((x) => ({ date: x.time, label: x.label, high: r0(x.high), low: r0(x.low), precipChance: x.precipChance, precipTotal: x.precipTotal, snowTotal: x.snowTotal, gustMax: r0(x.gustMax), uvMax: x.uvMax, sunrise: x.sunrise, sunset: x.sunset })),
          airQuality: aq?.aqi != null ? { aqi: aq.aqi, category: aq.category?.label || null } : null,
          alerts: alerts.map((x) => ({ event: x.event, severity: x.severity, headline: x.headline })),
          source: fc.source,
        };
        return { text, data };
      },
    },
    {
      name: 'get_alerts',
      title: 'Weather alerts',
      description: 'Active weather warnings, watches and advisories for one place (National Weather Service in the US, Environment Canada or MeteoAlarm elsewhere), each with a kid-friendly explanation.',
      inputSchema: placeInput,
      run: async (a) => {
        const p = await placeOf(a);
        const al = await d.alerts(p.l);
        const alerts = (al?.alerts || []).map((x) => ({ event: x.event, severity: x.severity, headline: x.headline, ends: x.ends || x.expires || null, kid: x.kid || null }));
        const text = alerts.length
          ? alerts.map((x) => `${x.event} (${x.severity || 'unknown severity'}): ${x.headline || ''}${x.ends ? ` Ends ${x.ends}.` : ''}${x.kid ? ` For kids: ${x.kid}` : ''}`).join('\n')
          : `No active weather alerts for ${p.name || 'this place'}.`;
        return { text, data: { place: named(p), alerts, source: al?.source || null } };
      },
    },
    {
      name: 'get_kid_summary',
      title: 'Kid-friendly weather',
      description: 'The weather as Weather Scout tells it to kids: what Rocky the raccoon is wearing, a checklist of things to bring, whether the playground is a good idea, rain soon, air quality and alerts in kid words.',
      inputSchema: placeInput,
      run: async (a) => {
        const p = await placeOf(a);
        const s = await d.summary({ lat: p.l.lat, lon: p.l.lon, units: p.l.units });
        const u = s.units || {};
        const lines = [
          `Now: ${s.current.kidLabel || s.current.label}, ${r0(s.current.temp)}${u.temp || ''} (feels like ${r0(s.current.feelsLike)}${u.temp || ''}).`,
          `Today: high ${r0(s.today.high)}, low ${r0(s.today.low)}, ${s.today.precipChance ?? '?'}% chance of rain.`,
          s.nowcast?.text ? `Next two hours: ${s.nowcast.text}` : null,
          s.checklist?.length ? `Bring: ${s.checklist.map((c) => `${c.label} (${c.why})`).join('; ')}.` : 'Nothing special to bring today.',
          s.playground ? `Playground: ${s.playground.label}.${s.playground.reasons?.length ? ` ${s.playground.reasons.join(' ')}` : ''}` : null,
          s.airQuality?.kid ? `Air: ${s.airQuality.kid}` : null,
          ...(s.alerts || []).map((x) => `Alert: ${x.event}. ${x.kid || ''}`),
        ].filter(Boolean);
        return { text: lines.join('\n'), data: { place: named(p), ...s } };
      },
    },
    {
      name: 'get_severe_outlook',
      title: 'Severe storm outlook',
      description: 'The Storm Prediction Center severe thunderstorm outlook for days 1 to 3 at one place in the lower 48 US states: risk level (marginal to high), nearby higher risk areas, and tornado, wind and hail chances.',
      inputSchema: placeInput,
      run: async (a) => {
        const p = await placeOf(a);
        const spc = await d.settle(d.spc(p.l));
        return { text: severeContext({ place: named(p), spc, metric: p.l.units === 'metric' }), data: { place: named(p), outlook: spc } };
      },
    },
    {
      name: 'get_tropical_storms',
      title: 'Hurricanes and tropical storms',
      description: 'Active hurricanes, tropical storms and depressions from the National Hurricane Center (Atlantic and eastern and central Pacific), with how far each one is from a place.',
      inputSchema: placeInput,
      run: async (a) => {
        const p = await placeOf(a);
        const tropics = await d.settle(d.tropics());
        return { text: tropicsContext({ place: named(p), tropics, metric: p.l.units === 'metric' }), data: { place: named(p), storms: tropics?.storms ?? null } };
      },
    },
    {
      name: 'get_lightning_near',
      title: 'Lightning nearby',
      description: 'Live lightning strikes in the last 30 minutes near a place: how many, the nearest one, and when it will be safe to go back outside (the 30-30 rule).',
      inputSchema: { type: 'object', properties: { ...where, miles: { type: 'number', minimum: 1, maximum: 100, description: 'How far to look, in miles. Default 10.' } }, additionalProperties: false },
      run: async (a) => {
        if (!d.lightning?.enabled) throw new ToolError('Live lightning is turned off on this Weather Scout server.');
        const p = await placeOf(a);
        d.lightning.touch?.();
        const n = d.lightning.near({ lat: p.l.lat, lon: p.l.lon }, a.miles || 10);
        const text = n.count
          ? `${n.count} lightning strikes within ${n.miles} miles in the last 30 minutes (${n.last10} in the last 10). Nearest: ${n.nearest.miles} miles ${n.nearest.dir}, ${n.nearest.ageMin} minutes ago. Safe to go back outside in about ${n.minutesToAllClear} minutes if no more strikes come.`
          : `No lightning within ${n.miles} miles of ${p.name || 'this place'} in the last 30 minutes.`;
        return { text, data: { place: named(p), ...n } };
      },
    },
    {
      name: 'get_cameras_near',
      title: 'Live cameras nearby',
      description: 'Live road and sky cameras near a place, with links to a current snapshot image. Useful to see real conditions (snow on roads, fog, storms).',
      inputSchema: { type: 'object', properties: { ...where, miles: { type: 'number', minimum: 1, maximum: 60, description: 'How far to look, in miles. Default 15.' } }, additionalProperties: false },
      run: async (a, { baseUrl }) => {
        const p = await placeOf(a);
        const miles = a.miles || 15;
        const dLat = miles / 69;
        const dLon = miles / (69 * Math.max(Math.cos((p.l.lat * Math.PI) / 180), 0.1));
        const { cameras } = await d.cameras.inBounds({ south: p.l.lat - dLat, north: p.l.lat + dLat, west: p.l.lon - dLon, east: p.l.lon + dLon });
        const dist = (c) => Math.hypot((c.lat - p.l.lat) * 69, (c.lon - p.l.lon) * 69 * Math.cos((p.l.lat * Math.PI) / 180));
        const list = cameras.map((c) => ({ c, mi: dist(c) })).filter((x) => x.mi <= miles).sort((x, y) => x.mi - y.mi).slice(0, 10)
          .map(({ c, mi }) => ({
            name: c.name, lat: c.lat, lon: c.lon, miles: Math.round(mi * 10) / 10,
            image: c.hasImage ? `${baseUrl}/api/cameras/image/${encodeURIComponent(c.id)}` : null,
            video: c.video || null,
          }));
        const text = list.length
          ? list.map((c) => `${c.name} (${c.miles} miles away)${c.image ? `: ${c.image}` : ''}`).join('\n')
          : `No cameras within ${miles} miles of ${p.name || 'this place'}.`;
        return { text, data: { place: named(p), cameras: list } };
      },
    },
  ];
}

// Handle one JSON-RPC message. Returns the response object, or null for a notification.
export async function handleRpc(msg, tools, ctx) {
  const reply = (result) => ({ jsonrpc: '2.0', id: msg.id, result });
  const fail = (code, message) => ({ jsonrpc: '2.0', id: msg?.id ?? null, error: { code, message } });
  if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return fail(INVALID, 'Not a JSON-RPC 2.0 request.');
  const isNote = msg.id === undefined;
  if (isNote) return null; // notifications/initialized, cancelled… nothing to do statelessly

  switch (msg.method) {
    case 'initialize': {
      const asked = msg.params?.protocolVersion;
      return reply({
        protocolVersion: PROTOCOL_VERSIONS.includes(asked) ? asked : PROTOCOL_VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER_INFO,
        instructions: INSTRUCTIONS,
      });
    }
    case 'ping':
      return reply({});
    case 'tools/list':
      return reply({ tools: tools.map(({ run, ...t }) => ({ ...t, annotations: READ_ONLY })) });
    case 'tools/call': {
      const tool = tools.find((t) => t.name === msg.params?.name);
      if (!tool) return fail(BAD_PARAMS, `No tool called "${msg.params?.name}".`);
      const args = msg.params?.arguments ?? {};
      const bad = checkArgs(tool.inputSchema, args);
      if (bad) return fail(BAD_PARAMS, bad);
      try {
        const { text, data } = await tool.run(args, ctx);
        return reply({ content: [{ type: 'text', text }], ...(data ? { structuredContent: data } : {}), isError: false });
      } catch (err) {
        // Tool failures go back to the model as a result it can read and work around.
        if (!(err instanceof ToolError)) ctx.log?.warn({ err: err.message, tool: tool.name }, 'MCP tool failed');
        const message = err instanceof ToolError ? err.message : 'That weather source could not be reached right now. Try again in a minute.';
        return reply({ content: [{ type: 'text', text: message }], isError: true });
      }
    }
    default:
      return fail(NO_METHOD, `Unknown method "${msg.method}".`);
  }
}

// A small check of tool arguments against the tool's own (flat) input schema.
export function checkArgs(schema, args) {
  if (!args || typeof args !== 'object' || Array.isArray(args)) return 'Arguments must be an object.';
  const props = schema.properties || {};
  for (const k of schema.required || []) if (args[k] === undefined) return `Missing "${k}".`;
  for (const [k, v] of Object.entries(args)) {
    const p = props[k];
    if (!p) return `Unknown argument "${k}".`;
    if (p.type === 'number' && (typeof v !== 'number' || !Number.isFinite(v))) return `"${k}" must be a number.`;
    if (p.type === 'string' && typeof v !== 'string') return `"${k}" must be text.`;
    if (p.minimum != null && v < p.minimum) return `"${k}" must be at least ${p.minimum}.`;
    if (p.maximum != null && v > p.maximum) return `"${k}" must be at most ${p.maximum}.`;
    if (p.minLength != null && v.length < p.minLength) return `"${k}" is too short.`;
    if (p.maxLength != null && v.length > p.maxLength) return `"${k}" is too long.`;
    if (p.enum && !p.enum.includes(v)) return `"${k}" must be one of ${p.enum.join(', ')}.`;
  }
  if ((args.lat === undefined) !== (args.lon === undefined)) return 'Give both lat and lon, or neither.';
  return null;
}

export function registerMcp(app, { appKeys, ...deps }) {
  const tools = mcpTools(deps);
  const keyOf = (req) => req.headers.authorization || (req.query?.key ? `Bearer ${req.query.key}` : '');

  app.post('/mcp', {
    bodyLimit: 256 * 1024,
    schema: { querystring: { type: 'object', properties: { key: { type: 'string', maxLength: 100 } } } },
  }, async (req, reply) => {
    if (!appKeys.check(keyOf(req), 'ai')) {
      return reply.code(401).header('www-authenticate', 'Bearer realm="weather-scout"')
        .send({ jsonrpc: '2.0', id: null, error: { code: INVALID, message: 'An app key with AI assistant access is needed (Family & settings, Connected apps).' } });
    }
    const body = req.body;
    if (body == null || typeof body !== 'object') return reply.code(400).send({ jsonrpc: '2.0', id: null, error: { code: PARSE, message: 'Send a JSON-RPC message as JSON.' } });
    const ctx = { baseUrl: `${req.protocol}://${req.host}`, log: req.log };
    if (Array.isArray(body)) {
      if (!body.length || body.length > 20) return reply.code(400).send({ jsonrpc: '2.0', id: null, error: { code: INVALID, message: 'Send 1 to 20 messages.' } });
      const out = (await Promise.all(body.map((m) => handleRpc(m, tools, ctx)))).filter(Boolean);
      return out.length ? out : reply.code(202).send();
    }
    const out = await handleRpc(body, tools, ctx);
    return out || reply.code(202).send();
  });
  // No server-to-client stream and no sessions in this stateless server.
  const noStream = async (req, reply) => reply.code(405).header('allow', 'POST').send({ error: 'Weather Scout\'s MCP server only takes POST.' });
  app.get('/mcp', noStream);
  app.delete('/mcp', noStream);
  return { tools };
}
