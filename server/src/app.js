import fs from 'node:fs';
import path from 'node:path';
import Fastify from 'fastify';
import fastifyCookie from '@fastify/cookie';
import fastifyStatic from '@fastify/static';
import { registerKidZone } from './kidzone.js';
import { registerStormPhoto } from './stormphoto.js';
import { registerDashboard } from './dashboard.js';
import { registerSafetyPlan } from './safetyplan.js';
import { registerHistory, historyToday } from './history.js';
import { registerChaser } from './chaser.js';
import { severeFor } from './severectx.js';
import { loadConfig, loadOrCreateSecret } from './config.js';
import { TtlCache, UpstreamError, fetchJson } from './cache.js';
import { openDb, publicUser } from './db.js';
import { nowTile, weekTile, iconSvg } from './procyon.js';
import { AuthService, AuthError, SESSION_COOKIE } from './auth.js';
import { OidcService, registerOidc } from './oidc.js';
import { CameraService } from './providers/cameras/index.js';
import * as openMeteo from './providers/openmeteo.js';
import { withHomeCoords } from '../../shared/homeplace.js';
import * as nws from './providers/nws.js';
import { radarFrames, SITE_CODES, siteProductCodes, siteScans, worldRadarFrames, withWorldRadar } from './providers/radar.js';
import * as severe from './providers/severe.js';
import * as tropics from './providers/tropics.js';
import * as ocean from './providers/ocean.js';
import * as discoveries from './providers/discoveries.js';
import * as models from './providers/models.js';
import { getGooglePollen } from './providers/pollen.js';
import * as modelMaps from './providers/modelmaps.js';
import { MAP_AREAS, MAP_MODELS, MAP_RANGES, defaultArea, gridFor } from '../../shared/modelmap.js';
import { registerLongRange } from './longrange.js';
import { kidReport } from './kid.js';
import { AppKeys, KEY_SCOPES } from './appkeys.js';
import { registerMcp } from './mcp.js';
import { healthReport } from './health.js';
import { allergyReport } from './allergy.js';
import { moonPhase, moonPhases } from './sky.js';
import { MediaService } from './media.js';
import { ChaserService } from './chasers.js';
import { getOfficeProducts } from './providers/news.js';
import { PushService, LEVELS } from './push.js';
import { AiService, registerAi, FIRE_CONTEXT_MILES } from './ai.js';
import { registerTts } from './tts.js';
import { testConnection, previewVoice } from './aisettings.js';
import { Settings, SettingsError } from './settings.js';
import { testIntegration } from './integrationtests.js';
import { registerBriefing, buildBriefing } from './briefing.js';
import { registerWindy } from './windy.js';
import { registerWebcams, testWebcamsKey } from './webcams.js';
import { StationService, registerStations } from './stations.js';
import { HomeAssistantService } from './homeassistant.js';
import { LightningService, registerLightning } from './lightning.js';
import { AuroraService } from './aurora.js';
import { HazardService, registerHazards } from './hazards.js';
import { StormCellService, registerStormCells } from './stormcells.js';
import { TripService, registerTrip } from './trip.js';
import { AirSensorService, registerAirSensors } from './airsensors.js';
import { BackyardTuning, registerTuning } from './tuning.js';
import { registerOdds } from './odds.js';
import { RadarNowcast, registerRadarNowcast } from './radarcast.js';
import { Mrms, registerMrms } from './mrms.js';
import { getSpaghetti } from './spaghetti.js';
import { registerWindGrid } from './windgrid.js';
import { IntlAlerts } from './intlalerts.js';
import { WebhookService, registerWebhooks } from './webhooks.js';
import { FeedHealth, registerFeedHealth } from './feedhealth.js';
import { LiveHub, registerLive } from './live.js';
import { MarineService, registerMarine } from './marine.js';
import { HurricaneImpacts, registerHurricane } from './hurricane.js';
import { ClimateService, registerClimate } from './climate.js';
import { registerClassroom } from './classroom.js';
import { dayAt } from './homeday.js';
import { nextRain, nextRainText, nextRainShort } from '../../shared/glance.js';
import { getScorecard } from './scorecard.js';
import { ForecastService } from './forecastblend.js';
import { registerNational } from './national.js';
import { SpaceWeatherService, registerSpaceWeather } from './spaceweather.js';
import { registerSeasonOdds } from './seasonodds.js';
import { getWeek } from './week.js';
import { ScienceService, registerScience } from './science.js';
import { registerRecap, buildRecap } from './recap.js';
import { gardenReport } from '../../shared/garden.js';
import { registerReplay } from './replay.js';
import { EmailAlertService, registerEmailAlerts } from './email.js';
import { SchoolService, registerSchool, schoolPushPayload } from './school.js';
import { cleanOutfit, rockySvg } from '../../shared/rocky-outfit.js';
import { registerChannel, channelPayload } from './channel.js';
import { BackupService, registerBackup } from './backup.js';
import { radarLoop, radarFor } from './channel/radar.js';
import { inCoverage as inRadarCoverage } from './radarcast.js';
import { latestObservations, multiForecast, outlookAreas } from './channel/feeds.js';
import { nearestPlaces, placesIn, travelCities, mapView, inLower48 } from '../../shared/channel/maps.js';
import { outlookSummary, CAT_NAME } from '../../shared/outlook.js';
import { inBox as inLatLonBox } from '../../shared/lightning.js';

const MIN = 60_000;

/** Path of Rocky's picture in this outfit and mood (see /api/connect/rocky.svg). */
function rockyPath({ items, mood }) {
  const o = cleanOutfit(items, mood);
  const q = new URLSearchParams({ items: o.items.join(','), mood: o.mood });
  return `/api/connect/rocky.svg?${q}`;
}

// Built files under /assets have the content hash in their name, so browsers can
// keep them for a year. The page and the service worker must be checked every
// time, or a new version would never reach anyone.
export function staticCache(file) {
  const f = file.replaceAll('\\', '/').replace(/\.(br|gz)$/, '');
  if (/\/assets\/[^/]+-[\w-]{8,}\.\w+$/.test(f)) return 'public, max-age=31536000, immutable';
  if (/\.(html|js|webmanifest)$/.test(f)) return 'no-cache';
  return 'public, max-age=86400';
}

export async function buildApp({ config, fetchImpl: rawFetch = fetch, logger = true, pushSend, mqttConnect, WebSocketImpl, mailTransport, channelSpawn } = {}) {
  const cfg = config || loadConfig();
  // Request logs hide ?key= (an app key, used by the Procyon tile).
  const hideKey = (url) => String(url || '').replace(/([?&]key=)[^&]*/g, '$1…');
  const app = Fastify({
    logger: logger === true ? { serializers: { req: (r) => ({ method: r.method, url: hideKey(r.url), host: r.host, remoteAddress: r.ip }) } } : logger,
    trustProxy: cfg.trustProxy,
  });
  const cache = new TtlCache();
  // Every upstream call is noted for the 📶 Data feeds page.
  const feedHealth = new FeedHealth();
  const fetchImpl = feedHealth.wrap(rawFetch);
  // Rocky's base art as a data: URL for /api/connect/rocky.svg (an SVG shown as an
  // image can't load other files). From the built web app, or web/public in dev.
  let rockyBaseHref;
  const rockyBase = () => {
    if (rockyBaseHref) return rockyBaseHref;
    const file = [path.join(cfg.webDist, 'rocky/rocky.webp'), new URL('../../web/public/rocky/rocky.webp', import.meta.url).pathname]
      .find((f) => fs.existsSync(f));
    if (file) rockyBaseHref = `data:image/webp;base64,${fs.readFileSync(file).toString('base64')}`;
    return rockyBaseHref ?? null;
  };
  const db = openDb(cfg.dataDir);
  // Settings saved in Family & settings win over the env vars; apply them before any service reads cfg.
  const settings = new Settings(db, cfg);
  settings.apply();
  const auth = new AuthService(db, cfg);
  const oidc = new OidcService(db, cfg, { fetchImpl, auth });
  const cameras = new CameraService(cfg, cache, fetchImpl, { retry: { baseDelayMs: Number(cfg.env.CAMERA_RETRY_DELAY_MS) || 1500 } });
  const appKeys = new AppKeys(db);
  const media = new MediaService(db, cache, fetchImpl);
  const chasers = new ChaserService(cfg, cache, fetchImpl);
  const makePush = () => new PushService(db, cfg, { send: pushSend, log: app.log });
  let push = cfg.push.enabled ? makePush() : null;
  const ai = new AiService(cfg, { fetchImpl, log: app.log, db });
  const stations = new StationService(cfg, { fetchImpl, log: app.log });
  const lightning = new LightningService(cfg, { fetchImpl, log: app.log, WebSocketImpl });
  // Lightning alerts keep the feeds running even when nobody has the map open.
  const webhooks = new WebhookService(db, { fetchImpl, log: app.log, units: cfg.units });
  lightning.alertsWanted = () => (push ? push.lightningCount() > 0 : false) || webhooks.lightningCount() > 0;
  await auth.bootstrapAdmin();

  await app.register(fastifyCookie, { secret: loadOrCreateSecret(cfg) });

  // Safe defaults on every response. No frame blocking: people put Weather
  // Scout in Home Assistant dashboards and other iframes on purpose.
  app.addHook('onSend', async (req, reply) => {
    if (!reply.hasHeader('x-content-type-options')) reply.header('x-content-type-options', 'nosniff');
    if (!reply.hasHeader('referrer-policy')) reply.header('referrer-policy', 'strict-origin-when-cross-origin');
  });

  // ---- who is this? -------------------------------------------------------
  app.decorateRequest('user', null);
  app.addHook('onRequest', async (req) => {
    let user = await auth.userFromProxyHeaders(req.headers);
    if (!user) {
      const raw = req.cookies[SESSION_COOKIE];
      const unsigned = raw ? req.unsignCookie(raw) : null;
      if (unsigned?.valid) user = auth.userFromSession(unsigned.value);
    }
    req.user = user || null;
  });

  const OPEN = new Set(['/api/health', '/api/status', '/api/config', '/api/auth/login', '/api/auth/logout', '/api/auth/me', '/api/auth/setup']);
  app.addHook('preHandler', async (req, reply) => {
    if (!cfg.auth.required || !req.url.startsWith('/api/')) return;
    if (OPEN.has(req.url.split('?')[0]) || req.user || req.url.startsWith('/api/connect/') || req.url.startsWith('/api/auth/oidc/') || req.url.startsWith('/api/stations/push') || req.url.startsWith('/api/email-alerts/manage/')) return;
    reply.code(401).send({ error: 'Please sign in.' });
  });

  const requireUser = async (req, reply) => {
    if (!req.user) reply.code(401).send({ error: 'Please sign in.' });
  };
  const requireAdmin = async (req, reply) => {
    if (!req.user) return reply.code(401).send({ error: 'Please sign in.' });
    if (!req.user.is_admin) return reply.code(403).send({ error: 'Admins only.' });
  };

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof AuthError) return reply.code(err.statusCode).send({ error: err.message });
    if (err instanceof UpstreamError || err.name === 'TimeoutError' || err.cause?.code) {
      req.log.warn({ err }, 'upstream failure');
      return reply.code(502).send({ error: `Could not reach ${err.source || 'a weather service'} right now. Try again in a minute.` });
    }
    if (err.validation) return reply.code(400).send({ error: err.message });
    req.log.error(err);
    return reply.code(err.statusCode && err.statusCode < 500 ? err.statusCode : 500).send({ error: err.statusCode < 500 ? err.message : 'Something went wrong.' });
  });

  // ---- helpers ------------------------------------------------------------
  const latLonSchema = {
    querystring: {
      type: 'object',
      required: ['lat', 'lon'],
      properties: {
        lat: { type: 'number', minimum: -90, maximum: 90 },
        lon: { type: 'number', minimum: -180, maximum: 180 },
        units: { type: 'string', enum: ['imperial', 'metric'] },
      },
    },
  };
  // Round to ~1 km so nearby requests share a cache entry.
  const loc = (q) => ({ lat: Math.round(q.lat * 100) / 100, lon: Math.round(q.lon * 100) / 100, units: q.units || cfg.units });
  const key = (prefix, l) => `${prefix}:${l.lat},${l.lon},${l.units}`;

  // The scorecard weights the forecast blend. Never wait for it: use it once it's cached.
  const scorecardFor = (l) => cache.wrap(key('scorecard', l), 3 * 60 * MIN, () => getScorecard(l, { fetchImpl, userAgent: cfg.nwsUserAgent }));
  const cachedScorecard = (l) => {
    const hit = cache.get(key('scorecard', l));
    if (hit === undefined) scorecardFor(l).catch(() => {});
    return hit ?? null;
  };
  const forecastService = new ForecastService({
    fetchImpl,
    userAgent: cfg.nwsUserAgent,
    blend: cfg.forecastBlend,
    log: app.log,
    bestMatch: (l) => openMeteo.getForecast(l, fetchImpl),
    point: (l) => cache.wrap(`rgeo:${l.lat},${l.lon}`, 24 * 60 * MIN, () => nws.reverseGeocode(l, { userAgent: cfg.nwsUserAgent, fetchImpl })),
    scorecard: cachedScorecard,
  });
  // Fresh for 10 minutes; after that the saved forecast is served right away (up
  // to an hour) while a new one is fetched in the background, so the app's
  // 10-minute refresh never waits on Open-Meteo, the NWS and the blend.
  const forecast = (l) => cache.wrapStale(key('fc', l), 10 * MIN, 60 * MIN, () => forecastService.get(l));
  // US places: NWS. Elsewhere (the NWS points lookup says 404): Environment Canada or MeteoAlarm.
  const intlAlerts = new IntlAlerts({ fetchImpl, cache, userAgent: cfg.nwsUserAgent, log: app.log });
  const outsideUs = async (l) => {
    try {
      await cache.wrap(`rgeo:${l.lat},${l.lon}`, 24 * 60 * MIN, () => nws.reverseGeocode(l, { userAgent: cfg.nwsUserAgent, fetchImpl }));
      return false;
    } catch (err) {
      return err.status === 404 || err.status === 400;
    }
  };
  const alerts = (l) => cache.wrap(key('al', { ...l, units: '' }), 2 * MIN, async () => (
    (await outsideUs(l)) ? intlAlerts.getAlerts(l) : nws.getAlerts(l, { userAgent: cfg.nwsUserAgent, fetchImpl })
  ));
  // Pollen outside Europe comes from Google (needs GOOGLE_POLLEN_API_KEY). It's a daily
  // forecast, so a 3-hour cache keeps one home server far inside the free allowance.
  const pollenKey = () => cfg.env.GOOGLE_POLLEN_API_KEY || '';
  const googlePollen = (l) => cache.wrap(key('pollen', { ...l, units: '' }) + `:${pollenKey().slice(-4)}`, 180 * MIN, () => getGooglePollen(l, pollenKey(), fetchImpl));
  const air = (l) => cache.wrap(key('aq', { ...l, units: '' }) + `:${pollenKey() ? 'p' : ''}`, 30 * MIN, async () => {
    const aq = await openMeteo.getAirQuality(l, fetchImpl);
    if (aq.pollen) return aq;
    if (!pollenKey()) return { ...aq, pollenMissing: 'needs-key' };
    try {
      const pollen = await googlePollen(l);
      return pollen ? { ...aq, pollen } : { ...aq, pollenMissing: 'no-data' };
    } catch (err) {
      app.log.warn({ err: err.message }, 'Google pollen failed');
      return { ...aq, pollenMissing: 'failed' };
    }
  });
  const settle = async (p) => {
    try {
      return await p;
    } catch (err) {
      app.log.warn({ err: err.message }, 'optional data source failed');
      return null;
    }
  };
  // Today's date at the home location (DEFAULT_LAT/LON), for anything stamped with a day.
  const homeToday = async () => dayAt((await settle(forecast(loc(cfg.defaultLocation))))?.utcOffsetSeconds);

  // The compact, kid-safe summary shared by connected apps and the Windows widget.
  // Location defaults to the server's home location.
  const summary = async (q = {}) => {
    const home = cfg.defaultLocation;
    const l = loc({ lat: q.lat ?? home.lat, lon: q.lon ?? home.lon, units: q.units });
    const [fc, al, aq] = await Promise.all([forecast(l), settle(alerts(l)), settle(air(l))]);
    const alertList = al?.alerts || [];
    const kid = kidReport(fc, { alerts: alertList, air: aq });
    const c = fc.current;
    const today = fc.daily[0] || {};
    return {
      location: { name: q.lat == null ? home.name : null, lat: l.lat, lon: l.lon },
      units: fc.units,
      current: { temp: c.temp, feelsLike: c.feelsLike, icon: c.icon, label: c.label, kidLabel: c.kidLabel, isDay: c.isDay, windSpeed: c.windSpeed, uv: c.uv },
      today: { high: today.high ?? null, low: today.low ?? null, precipChance: today.precipChance ?? null, icon: today.icon ?? null, kidLabel: today.kidLabel ?? null },
      // The next 2 hours in 15-minute steps: "Rain starting in about 15 minutes."
      nowcast: { ...(nextRain(fc.minutely) || { state: null, minutes: null, word: 'rain' }), text: nextRainText(fc.minutely), short: nextRainShort(fc.minutely) },
      // Paths are relative to this server, so connected apps can show the same Rocky.
      // `dressed` is Rocky in today's outfit and mood, one picture ready for an <img>.
      raccoon: { ...kid.raccoon, art: { full: '/rocky/rocky.png', face: '/rocky/rocky-face.png', icon: '/icon-192.png', dressed: rockyPath(kid.raccoon) } },
      checklist: kid.checklist,
      playground: kid.playground,
      sky: kid.sky,
      airQuality: aq?.aqi != null ? { aqi: aq.aqi, label: aq.category?.label, color: aq.category?.color, kid: aq.category?.kid } : null,
      alerts: alertList.map((a) => ({ id: a.id, event: a.event, severity: a.severity, headline: a.headline, kid: a.kid, ends: a.ends })),
      alertsAvailable: !!al,
      // The family's own weather station, when one is reporting (see docs/HOME-ASSISTANT.md).
      station: stations.primary(l.units),
      updatedAt: new Date().toISOString(),
    };
  };

  // ---- public ---------------------------------------------------------------
  app.get('/api/health', async () => ({ ok: true }));

  app.get('/api/config', async (req) => ({
    defaultLocation: cfg.defaultLocation,
    units: cfg.units,
    auth: {
      required: cfg.auth.required,
      sso: cfg.auth.trustProxyHeaders,
      ssoLogoutUrl: cfg.auth.ssoLogoutUrl || null,
      needsSetup: auth.userCount() === 0 && !cfg.auth.trustProxyHeaders,
      oidc: oidc.buttons(),
      oidcLinking: oidc.list().length > 0, // any provider, even ones without a button
    },
    user: publicUser(req.user),
    ai: ai.status(),
    tts: { enabled: !!cfg.tts.url, voice: cfg.tts.url ? cfg.tts.voice : null, fallback: cfg.tts.fallback },
    lightning: { enabled: lightning.enabled, sources: lightning.status().map((x) => x.id) },
    map: { defaultLayers: cfg.mapDefaults.layers },
  }));

  // ---- live lightning (NOAA GOES GLM, optional Blitzortung.org) -------------
  registerLightning(app, lightning);
  app.decorate('lightning', lightning);
  app.addHook('onClose', async () => lightning.stop());

  // ---- weather --------------------------------------------------------------
  app.get('/api/weather', { schema: latLonSchema }, async (req) => {
    const l = loc(req.query);
    const [fc, al, aq] = await Promise.all([forecast(l), settle(alerts(l)), settle(air(l))]);
    const alertList = al?.alerts || [];
    return {
      location: l,
      forecast: fc,
      alerts: alertList,
      alertsAvailable: !!al,
      alertsSource: al ? al.source || null : null,
      alertsCovered: al ? al.covered !== false : true,
      air: aq,
      kid: kidReport(fc, { alerts: alertList, air: aq }),
      health: healthReport(fc),
      allergy: allergyReport(aq, fc),
      moon: moonPhase(),
      fetchedAt: new Date().toISOString(),
    };
  });

  app.get('/api/forecast', { schema: latLonSchema }, async (req) => forecast(loc(req.query)));
  // The forecaster-written day/night text (weather.gov's "Detailed Forecast").
  app.get('/api/forecast/text', { schema: latLonSchema }, async (req) => {
    const l = loc(req.query);
    const point = await settle(cache.wrap(`rgeo:${l.lat},${l.lon}`, 24 * 60 * MIN, () => nws.reverseGeocode(l, { userAgent: cfg.nwsUserAgent, fetchImpl })));
    return cache.wrap(key('fctext', l), 30 * MIN, () => nws.getTextForecast(l, { userAgent: cfg.nwsUserAgent, fetchImpl, point }));
  });
  app.get('/api/alerts', { schema: latLonSchema }, async (req) => alerts(loc(req.query)));
  app.get('/api/air', { schema: latLonSchema }, async (req) => air(loc(req.query)));
  // US radar plus Canada/Mexico fill; if RainViewer can't be reached the US loop still shows.
  // Fetch the radar list once at start, so the first radar map after a restart
  // isn't left without it (and the Canada blend with it) by the 2-second wait below.
  if (cfg.worldRadar) cache.wrap('nexrad-sites', 10 * MIN, () => severe.getNexradSites(fetchImpl)).catch(() => {});
  app.get('/api/radar', async () => {
    const radar = radarFrames();
    if (!cfg.worldRadar) return radar;
    const [fill, sites] = await Promise.all([
      cache.wrap('world-radar', 5 * MIN, () => worldRadarFrames(fetchImpl)).catch(() => []),
      // The radar list helps the blend but isn't worth holding the map for.
      Promise.race([
        cache.wrap('nexrad-sites', 10 * MIN, () => severe.getNexradSites(fetchImpl)),
        new Promise((r) => { setTimeout(() => r([]), 2000).unref?.(); }),
      ]).catch(() => []),
    ]);
    return withWorldRadar(radar, fill, sites);
  });
  // One radar's loop of one single-site product (reflectivity, velocity, dual-pol),
  // plus which of those products this radar is sending right now.
  app.get('/api/radar/scans', {
    schema: { querystring: { type: 'object', required: ['site', 'product'], properties: {
      site: { type: 'string', pattern: '^[A-Za-z0-9]{3,4}$' },
      product: { type: 'string', enum: Object.keys(SITE_CODES) },
    } } },
  }, async (req) => {
    const site = req.query.site.toUpperCase();
    const { product } = req.query;
    const codes = await cache.wrap(`radar-codes:${site}`, 10 * MIN, () => siteProductCodes(site, fetchImpl));
    const code = codes[product] || null;
    const frames = code ? await cache.wrap(`radar-scans:${site}:${code}`, 2 * MIN, () => siteScans(site, code, fetchImpl)) : [];
    return { site, product, code, available: Object.keys(codes), frames };
  });
  app.get('/api/radar/sites', async () => ({ sites: await cache.wrap('nexrad-sites', 10 * MIN, () => severe.getNexradSites(fetchImpl)) }));
  app.get('/api/alerts/national', async () => cache.wrap('alerts-national', 2 * MIN, () => severe.getNationalAlerts({ userAgent: cfg.nwsUserAgent, fetchImpl })));
  app.get('/api/outlook', {
    schema: { querystring: { type: 'object', properties: { day: { type: 'integer', minimum: 1, maximum: 3 } } } },
  }, async (req) => {
    const day = req.query.day || 1;
    return cache.wrap(`spc:${day}`, 15 * MIN, () => severe.getOutlook(day, fetchImpl));
  });

  // ---- tropics & ocean ---------------------------------------------------------
  const boxSchema = {
    querystring: {
      type: 'object',
      required: ['south', 'west', 'north', 'east'],
      properties: {
        south: { type: 'number', minimum: -90, maximum: 90 }, north: { type: 'number', minimum: -90, maximum: 90 },
        west: { type: 'number', minimum: -540, maximum: 540 }, east: { type: 'number', minimum: -540, maximum: 540 },
        units: { type: 'string', enum: ['imperial', 'metric'] },
      },
    },
  };
  const wrapLon = (x) => ((((x + 180) % 360) + 360) % 360) - 180;
  const activeStorms = () => cache.wrap('tropics', 15 * MIN, () => tropics.getStorms(fetchImpl, { log: app.log }));
  const hurricaneImpacts = new HurricaneImpacts(cache, fetchImpl, { storms: activeStorms, log: app.log });
  app.get('/api/tropics', async () => activeStorms());
  // Spaghetti models: every forecast track for one active storm (NHC ATCF a-deck).
  app.get('/api/tropics/:id/models', async (req) => {
    const id = String(req.params.id || '').toLowerCase();
    return cache.wrap(`spaghetti:${id}`, 20 * MIN, () => getSpaghetti(id, fetchImpl));
  });
  app.get('/api/buoys', { schema: boxSchema }, async (req) => {
    const q = req.query;
    const units = q.units || cfg.units;
    const all = await cache.wrap(`buoys:${units}`, 15 * MIN, () => ocean.getBuoys(units, fetchImpl));
    const wide = q.east - q.west >= 360;
    const box = { south: q.south, north: q.north, west: wide ? -180 : wrapLon(q.west), east: wide ? 180 : wrapLon(q.east) };
    const r = ocean.inBox(all, box);
    return { buoys: r.items, total: r.total, truncated: r.truncated, units, source: 'NOAA National Data Buoy Center' };
  });
  // Tide stations in the map view, for the radar map's tide layer.
  app.get('/api/tides/stations', { schema: boxSchema }, async (req) => {
    const q = req.query;
    const all = await cache.wrap('tide-stations', 24 * 60 * MIN, () => ocean.getTideStations(fetchImpl));
    const wide = q.east - q.west >= 360;
    const box = { south: q.south, north: q.north, west: wide ? -180 : wrapLon(q.west), east: wide ? 180 : wrapLon(q.east) };
    const r = ocean.inBox(all, box);
    return { stations: r.items, total: r.total, truncated: r.truncated, source: 'NOAA Tides & Currents' };
  });
  app.get('/api/tides', { schema: latLonSchema }, async (req) => {
    const l = loc(req.query);
    const stations = await cache.wrap('tide-stations', 24 * 60 * MIN, () => ocean.getTideStations(fetchImpl));
    const near = ocean.nearestStation(stations, l);
    if (!near) return { station: null };
    const fc = await settle(forecast(l));
    const nowLocal = new Date(Date.now() + (fc?.utcOffsetSeconds || 0) * 1000).toISOString().slice(0, 16);
    const { events, ...t } = await cache.wrap(`tide:${near.id}:${l.units}`, 60 * MIN, () => ocean.getTides(l, stations, fetchImpl));
    return { ...t, station: near, ...ocean.upcomingTides(events, nowLocal), source: 'NOAA Tides & Currents' };
  });

  // ---- ocean section -------------------------------------------------------------
  // kid=1 drops stories that mention grim things (see kidSafeText in providers/news.js).
  const oceanFeeds = discoveries.feedsFromEnv(cfg.oceanFeeds);
  app.get('/api/ocean/discoveries', {
    schema: { querystring: { type: 'object', properties: { kid: { type: 'string', enum: ['0', '1', 'true', 'false'] } } } },
  }, async (req) => {
    const kid = req.query.kid === '1' || req.query.kid === 'true';
    const all = await cache.wrap('ocean-discoveries', 60 * MIN, () => discoveries.getDiscoveries(oceanFeeds, { fetchImpl }));
    return { ...all, items: kid ? all.items.filter((i) => i.kidSafe) : all.items };
  });
  // The closest ocean buoys (waves and water temperature) to a place, even far inland.
  app.get('/api/ocean/buoys', { schema: latLonSchema }, async (req) => {
    const l = loc(req.query);
    const all = await cache.wrap(`buoys:${l.units}`, 15 * MIN, () => ocean.getBuoys(l.units, fetchImpl));
    return { buoys: discoveries.nearestBuoys(all, l, tropics.milesBetween), units: l.units, source: 'NOAA National Data Buoy Center' };
  });

  // ---- model comparison & ensemble confidence ---------------------------------
  // Which model was right at this place over the last week (Open-Meteo Previous Runs + NWS station).
  app.get('/api/models/scorecard', { schema: latLonSchema }, async (req) => {
    const l = loc(req.query);
    return scorecardFor(l);
  });

  app.get('/api/models', { schema: latLonSchema }, async (req) => {
    const l = loc(req.query);
    return cache.wrap(key('models', l), 30 * MIN, () => models.getModels(l, fetchImpl));
  });
  app.get('/api/ensemble', {
    schema: { querystring: { ...latLonSchema.querystring, properties: { ...latLonSchema.querystring.properties, model: { type: 'string', enum: models.ENSEMBLES.map((e) => e.id) } } } },
  }, async (req) => {
    const l = loc(req.query);
    const id = req.query.model || models.ENSEMBLES[0].id;
    return cache.wrap(key(`ens:${id}`, l), 60 * MIN, () => models.getEnsemble(l, id, fetchImpl));
  });

  // Forecast model maps: a grid of points every 3 hours for one model (Models tab),
  // or every 6 hours out to two weeks (`range=long`).
  // Models run every 6 hours, so a copy up to 6 hours old is still worth showing
  // at once; after an hour the server fetches a new one in the background.
  // Rocky's two-week outlook reads the same cached ECMWF map.
  const modelMap = ({ model, area, range = 'short', ...l }) => {
    const g = gridFor(l.lat, l.lon, area, range);
    return cache.wrapStale(`mmap:${model}:${range}:${area}:${g.center.lat},${g.center.lon},${l.units}`, 60 * MIN, 6 * 60 * MIN,
      () => modelMaps.getModelMap({ ...l, model, area, range }, fetchImpl));
  };
  app.get('/api/modelmap', {
    schema: {
      querystring: {
        ...latLonSchema.querystring,
        properties: {
          ...latLonSchema.querystring.properties,
          model: { type: 'string', enum: MAP_MODELS.map((m) => m.id) },
          area: { type: 'string', enum: MAP_AREAS.map((a) => a.id) },
          range: { type: 'string', enum: MAP_RANGES.map((r) => r.id) },
        },
      },
    },
  }, async (req, reply) => {
    const l = loc(req.query);
    const model = req.query.model || MAP_MODELS[0].id;
    const area = req.query.area || defaultArea(l.lat, l.lon);
    reply.header('cache-control', 'private, max-age=600');
    try {
      return await modelMap({ ...l, model, area, range: req.query.range || 'short' });
    } catch (err) {
      if (!(err instanceof modelMaps.BusyError)) throw err;
      reply.header('retry-after', String(err.retryAfter));
      return reply.code(503).send({ error: err.message, retryAfter: err.retryAfter });
    }
  });
  registerLongRange(app, { cache, fetchImpl, ai, latLonSchema, loc, settle, modelMap });

  // ---- kid zone (saved progress, seasons photos, forecaster, field trips) ----
  registerKidZone(app, { db, cameras, cache, fetchImpl, requireUser, latLonSchema, loc, homeToday });
  registerStormPhoto(app, { db, cache, fetchImpl, requireAdmin, homeToday });
  registerDashboard(app, { db, requireUser, requireAdmin, cache, latLonSchema, loc });
  // Crowd reports, rivers and flash floods, wildfires (v0.7).
  const hazards = new HazardService(db, cache, fetchImpl, { log: app.log });
  // Air near a fire: the air-quality model only (no pollen lookup, which can cost a key's allowance).
  const fireAir = (l) => cache.wrap(key('aqfire', { ...l, units: '' }), 30 * MIN, () => openMeteo.getAirQuality(l, fetchImpl));
  registerHazards(app, { hazards, requireUser, latLonSchema, loc, boxSchema, forecast, settle, air: fireAir });
  // Across the US, and the storm week ahead (SPC days 1-8).
  registerNational(app, { cache, fetchImpl, hazards, nwsUserAgent: cfg.nwsUserAgent, latLonSchema, loc, settle });
  // Hail swaths, rotation tracks and rain/snow on radar (NOAA MRMS). Storm report cards read them too.
  const mrms = new Mrms({ fetchImpl, cache, log: app.log });
  const nationalAlerts = () => cache.wrap('alerts-national', 2 * MIN, () => severe.getNationalAlerts({ userAgent: cfg.nwsUserAgent, fetchImpl }));
  const stormCells = new StormCellService(cache, fetchImpl, { log: app.log, lightning, mrms, warnings: nationalAlerts });
  registerStormCells(app, { cells: stormCells, latLonSchema, loc, boxSchema });
  if (push) push.cellsFor = (place) => stormCells.approaching(place);
  registerTrip(app, { trips: new TripService(cache, fetchImpl, { userAgent: cfg.nwsUserAgent }), defaultUnits: cfg.units });
  // v0.9: live air sensors and smoke, a forecast tuned to the backyard, forecast odds, radar rain timing.
  const airSensors = new AirSensorService(cache, fetchImpl, { log: app.log, keys: () => ({ airnow: cfg.env.AIRNOW_API_KEY || '', purpleair: cfg.env.PURPLEAIR_API_KEY || '' }) });
  registerAirSensors(app, { sensors: airSensors, latLonSchema, loc, boxSchema });
  // Animated wind layer on the map.
  registerWindGrid(app, { cache, fetchImpl, boxSchema });
  const tuning = new BackyardTuning(db, { stations, forecast: (p) => forecast(loc(p)), home: () => cfg.defaultLocation, log: app.log });
  registerTuning(app, { tuning, latLonSchema, loc });
  app.decorate('tuning', tuning);
  app.addHook('onClose', async () => tuning.stop());
  registerOdds(app, { cache, fetchImpl, latLonSchema, loc });
  registerMarine(app, { marine: new MarineService(cache, fetchImpl, { userAgent: cfg.nwsUserAgent, log: app.log }), alerts, settle, latLonSchema, loc });
  registerHurricane(app, { impacts: hurricaneImpacts, latLonSchema, loc });
  registerClassroom(app, { db, requireUser, homeToday });
  registerClimate(app, { climate: new ClimateService(cache, fetchImpl, { log: app.log }), latLonSchema, loc });
  const liveHub = new LiveHub({ alerts, storm: (p) => stormCells.approaching(p), log: app.log });
  registerLive(app, { hub: liveHub, latLonSchema, loc });
  app.decorate('liveHub', liveHub);
  app.addHook('preClose', async () => liveHub.closeAll());
  registerFeedHealth(app, { health: feedHealth, extra: () => ({ keys: { airnow: !!cfg.env.AIRNOW_API_KEY, purpleair: !!cfg.env.PURPLEAIR_API_KEY, pollen: !!cfg.env.GOOGLE_POLLEN_API_KEY } }) });
  const nowcast = new RadarNowcast(cache, fetchImpl, { log: app.log });
  registerRadarNowcast(app, { nowcast, latLonSchema, loc });
  registerMrms(app, { mrms, latLonSchema, loc });
  // Northern lights tonight (NOAA SWPC Kp forecast and OVATION), with tonight's clouds.
  const aurora = new AuroraService(cache, fetchImpl);
  const auroraFor = (l, fc) => aurora.outlook(l, fc);
  app.get('/api/sky/aurora', { schema: latLonSchema }, async (req) => {
    const l = loc(req.query);
    const fc = await settle(forecast(l));
    return auroraFor(l, fc);
  });
  // Space weather: NOAA scales, flares, the solar wind and Kp.
  registerSpaceWeather(app, { space: new SpaceWeatherService(cache, fetchImpl, { aurora, log: app.log }) });
  const safety = registerSafetyPlan(app, { db, requireUser, requireAdmin, homeToday });
  if (push) push.shelterFor = safety.shelterFor;
  const shelterFor = safety.shelterFor;
  registerHistory(app, { cache, fetchImpl, latLonSchema, loc, forecast, settle });
  const { seasonFor } = registerSeasonOdds(app, { cache, fetchImpl, latLonSchema, loc, forecast, settle });

  // ---- last week and next week, kid citizen science, garden helper, weekly recap, storm replay ----
  const weekFor = (l) => cache.wrap(key('week', l), 30 * MIN, () => getWeek(l, fetchImpl));
  const science = new ScienceService(db, { week: weekFor, forecast: (l) => forecast(loc(l)), log: app.log });
  registerScience(app, { science, requireUser, forecast, loc, homeToday });
  app.get('/api/garden', { schema: latLonSchema }, async (req) => {
    const l = loc(req.query);
    const [wk, fc, odds] = await Promise.all([settle(weekFor(l)), forecast(l), l.lat >= 0 ? settle(seasonFor(l)) : null]);
    return gardenReport({ week: wk, daily: fc.daily, odds, units: l.units, today: (fc.current?.time || '').slice(0, 10) || new Date().toISOString().slice(0, 10) });
  });
  const recapFor = (place, opts = {}) => buildRecap({ l: loc(place), week: weekFor, forecast, db, science, ...opts });
  registerRecap(app, { db, science, week: weekFor, forecast, latLonSchema, loc });
  if (push) push.recapFor = recapFor;
  registerReplay(app, { weekFor, latLonSchema, loc });
  registerChaser(app, { cache, fetchImpl, latLonSchema, loc, chasers, nwsUserAgent: cfg.nwsUserAgent });

  // ---- AI weather expert, cloud photos, web search ---------------------------
  // The local NWS office's discussion, outlook and statements for a place (News page and Ask Rocky).
  const officeFor = async (l, { kid = false } = {}) => {
    const place = await cache.wrap(`rgeo:${l.lat},${l.lon}`, 24 * 60 * MIN, () => nws.reverseGeocode(l, { userAgent: cfg.nwsUserAgent, fetchImpl }));
    if (!place?.office) return null;
    const products = await cache.wrap(`nws-products:${place.office}`, 15 * MIN, () => getOfficeProducts(place.office, { userAgent: cfg.nwsUserAgent, fetchImpl }));
    return { id: place.office, place: place.name, link: `https://www.weather.gov/${place.office.toLowerCase()}`, products: kid ? products.filter((p) => p.kidSafe) : products };
  };
  registerAi(app, {
    ai, homeToday, forecast, alerts, air, settle, loc, tropics: activeStorms, impacts: hurricaneImpacts,
    fires: async (l) => hazards.firesNearPlace(l, { miles: FIRE_CONTEXT_MILES, windFrom: (await settle(forecast(l)))?.current?.windDir ?? null }),
    spc: async (l) => (inLower48(l) ? severeFor(l, { cache, fetchImpl, settle }) : { outsideUs: true }),
    // The News page's office card and story feed, for Ask Rocky to talk about.
    news: async (l, { kid }) => {
      const [office, stories] = await Promise.all([l ? settle(officeFor(l, { kid })) : undefined, settle(media.items('rss', 40, { kid }))]);
      return { office, stories: stories ? stories.items : null };
    },
  });
  const tts = registerTts(app, { cfg, fetchImpl });
  registerBriefing(app, { ai, forecast, alerts, air, settle, loc });
  registerWindy(app, { cfg });
  registerWebcams(app, { cfg, cache, fetchImpl });

  // ---- live storm chaser streams (Storm Center) -------------------------------
  app.get('/api/chasers/live', {
    schema: { querystring: { type: 'object', properties: { kid: { type: 'string', enum: ['0', '1', 'true', 'false'] } } } },
  }, async (req, reply) => {
    reply.header('cache-control', 'private, max-age=60');
    return chasers.live({ kid: req.query.kid === '1' || req.query.kid === 'true' });
  });

  // ---- personal weather stations & Home Assistant ----------------------------
  registerStations(app, { stations, cfg, requireAdmin });
  const homeAssistant = new HomeAssistantService(cfg, {
    stations,
    fetchImpl,
    log: app.log,
    ...(mqttConnect ? { connect: mqttConnect } : {}),
    snapshot: async () => {
      const home = cfg.defaultLocation;
      const l = loc({ lat: home.lat, lon: home.lon });
      const [fc, al, aq] = await Promise.all([forecast(l), settle(alerts(l)), settle(air(l))]);
      const alertList = al?.alerts || [];
      return { forecast: fc, alerts: alertList, air: aq, kid: kidReport(fc, { alerts: alertList, air: aq }) };
    },
  });
  app.get('/api/admin/integrations', { preHandler: requireAdmin }, async () => ({ homeAssistant: homeAssistant.status(), stations: stations.status(cfg.units) }));
  // Started from index.js (like push), so tests stay quiet.
  app.decorate('stations', stations);
  app.decorate('homeAssistant', homeAssistant);
  app.addHook('onClose', async () => {
    stations.stop();
    await homeAssistant.stop();
  });

  // ---- severe weather push notifications ------------------------------------
  const subSchema = { type: 'object', required: ['endpoint'], properties: { endpoint: { type: 'string', maxLength: 2000 } } };
  const pushOff = (reply) => reply.code(404).send({ error: 'Push notifications are turned off on this server.' });
  app.get('/api/push/key', async (req, reply) => (push ? { publicKey: push.publicKey, levels: LEVELS } : pushOff(reply)));
  app.post('/api/push/status', { schema: { body: subSchema } }, async (req, reply) => (push ? push.status(req.body.endpoint) : pushOff(reply)));
  app.post('/api/push/subscribe', {
    schema: { body: { type: 'object', required: ['subscription', 'place'], properties: { subscription: { type: 'object' }, place: { type: 'object' }, levels: { type: 'array', items: { type: 'string' }, maxItems: 3 }, briefingTime: { type: ['string', 'null'], maxLength: 5 }, lightningMiles: { type: ['integer', 'null'], minimum: 0, maximum: 100 }, rules: { type: ['object', 'null'] }, units: { type: 'string', enum: ['imperial', 'metric'] }, alsoPlaces: { type: 'array', maxItems: 10, items: { type: 'object' } }, follow: { type: 'boolean' }, here: { type: ['object', 'null'] } } } },
  }, async (req, reply) => (push ? reply.code(201).send(push.subscribe({ ...req.body, here: req.body.here ? await nameHere(req.body.here) : null }, req.user?.id ?? null)) : pushOff(reply)));
  // Follow me: the app (web or Android) reports where the device is when it opens.
  // Body: { endpoint, lat, lon }. Named from the NWS (US) when it can be.
  const nameHere = async (p) => {
    if (p.name) return p;
    const l = loc({ lat: Number(p.lat), lon: Number(p.lon) });
    const g = await settle(cache.wrap(`rgeo:${l.lat},${l.lon}`, 24 * 60 * MIN, () => nws.reverseGeocode(l, { userAgent: cfg.nwsUserAgent, fetchImpl })));
    return { ...p, name: g?.name || '' };
  };
  app.post('/api/push/location', {
    schema: { body: { type: 'object', required: ['endpoint', 'lat', 'lon'], properties: { endpoint: { type: 'string', maxLength: 2000 }, lat: { type: 'number', minimum: -90, maximum: 90 }, lon: { type: 'number', minimum: -180, maximum: 180 }, name: { type: 'string', maxLength: 80 } } } },
  }, async (req, reply) => (push ? push.setLocation(req.body.endpoint, await nameHere(req.body)) : pushOff(reply)));
  app.post('/api/push/unsubscribe', { schema: { body: subSchema } }, async (req, reply) => (push ? { ok: push.unsubscribe(req.body.endpoint) } : pushOff(reply)));
  app.post('/api/push/test', {
    schema: { body: subSchema },
  }, async (req, reply) => (push ? push.test(req.body.endpoint) : pushOff(reply)));
  // Rocky's morning briefing for one place, used by the scheduled push and its test button.
  const pushBriefing = async ({ lat, lon, place, name }) => {
    const l = loc({ lat, lon });
    const [fc, al, aq] = await Promise.all([forecast(l), settle(alerts(l)), settle(air(l))]);
    return { utcOffsetSeconds: fc.utcOffsetSeconds, briefing: buildBriefing(fc, { alerts: al?.alerts || [], air: aq, place, name }) };
  };
  app.post('/api/push/briefing-test', {
    schema: { body: subSchema },
  }, async (req, reply) => (push ? push.testBriefing(req.body.endpoint, pushBriefing) : pushOff(reply)));
  app.decorate('push', { getter: () => push });
  app.decorate('pushBriefing', pushBriefing);
  // NWS alerts for a place, shared with the web app's cache (used by the background push check).
  const pushAlerts = (l) => alerts({ ...l, units: '' });
  app.decorate('pushAlerts', pushAlerts);
  app.addHook('onClose', async () => push?.stop());

  // ---- email alerts (a second way warnings get through) ------------------------
  const email = new EmailAlertService(db, cfg, { log: app.log, transport: mailTransport });
  registerEmailAlerts(app, { email, requireAdmin });
  email.recapFor = recapFor;
  app.decorate('emailAlerts', email);
  app.addHook('onClose', async () => email.stop());
  const timeZoneFor = async (l) => (await forecast(loc(l))).timezone;

  // ---- school closings and the snow day meter ----------------------------------
  const school = new SchoolService(db, cfg, {
    fetchImpl, forecast: (l) => forecast(loc(l)), log: app.log,
    onChange: async (ev) => {
      if (!push) return;
      const morning = ev.date;
      const today = await homeToday();
      const dayWord = morning === today ? 'today' : morning > today ? (Date.parse(morning) - Date.parse(today) <= 86400_000 ? 'tomorrow' : `on ${new Date(`${morning}T12:00Z`).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' })}`) : '';
      await push.broadcastRule('school', ev.key, schoolPushPayload({ ...ev, dayWord }, school.name));
    },
  });
  registerSchool(app, { school, requireAdmin, latLonSchema, loc, forecast });
  app.decorate('school', school);
  app.addHook('onClose', async () => school.stop());

  // ---- background work (started from index.js, so tests stay quiet) ---------
  let started = false;
  const pushForecast = (l) => forecast(loc(l));
  app.decorate('pushForecast', pushForecast);
  app.decorate('auroraFor', auroraFor);
  const startPush = () => push?.start(pushAlerts, cfg.push.pollSeconds * 1000, pushBriefing, lightning, pushForecast, auroraFor);
  app.decorate('startBackground', () => {
    started = true;
    startPush();
    backups.start();
    lightning.start();
    stations.start();
    homeAssistant.start();
    tuning.start();
    email.start(pushAlerts, cfg.push.pollSeconds * 1000, { shelterFor, timeZoneFor });
    school.start();
    webhooks.start({ getAlerts: pushAlerts, getForecast: pushForecast, getAurora: auroraFor, cellsFor: (place) => stormCells.approaching(place), lightning }, cfg.push.pollSeconds * 1000);
  });
  // Outbound webhooks (Family & settings › Home Assistant): admin only.
  registerWebhooks(app, { webhooks, requireAdmin });
  app.decorate('webhooks', webhooks);
  app.addHook('onClose', async () => webhooks.stop());

  // Saved settings take effect without a restart: restart only what changed.
  settings.onChange((changed) => {
    if (changed.has('ai')) {
      ai.configure(cfg.ai);
      tts.reset();
      chasers.reset();
    }
    if (changed.has('cameras')) cameras.reset();
    // New music or segments: stop the TV streams so they start again with them.
    if (changed.has('channel')) app.channel?.close({ keepReaper: true });
    if (changed.has('school') && started) school.check().catch(() => {});
    if (changed.has('lightning')) lightning.configure(cfg.lightning);
    if (changed.has('stations') && started) {
      stations.stop();
      stations.start();
    }
    if (changed.has('homeassistant') || changed.has('home')) {
      (async () => {
        if (started) await homeAssistant.stop();
        homeAssistant.reload(cfg);
        if (started) homeAssistant.start();
      })().catch((err) => app.log.warn({ err: err.message }, 'Home Assistant restart failed'));
    }
    if (changed.has('apps') || changed.has('home')) {
      push?.stop();
      if (!cfg.push.enabled) push = null;
      else {
        push ||= makePush();
        push.shelterFor = shelterFor;
        push.cellsFor = (place) => stormCells.approaching(place);
        push.recapFor = recapFor;
        if (started) startPush();
      }
    }
  });

  // ---- news & videos -------------------------------------------------------
  // Optional lat/lon adds the local NWS office's outlook, discussion and statements.
  // kid=1 keeps only kid-safe feeds and stories (see providers/news.js).
  app.get('/api/news', {
    schema: { querystring: { type: 'object', properties: { lat: { type: 'number', minimum: -90, maximum: 90 }, lon: { type: 'number', minimum: -180, maximum: 180 }, kid: { type: 'boolean' } } } },
  }, async (req) => {
    const kid = !!req.query.kid;
    const office = async () => (req.query.lat == null || req.query.lon == null ? null : officeFor(loc(req.query), { kid }));
    const [news, videos, local] = await Promise.all([media.items('rss', 40, { kid }), media.items('youtube', 24, { kid }), settle(office())]);
    return {
      news: news.items,
      local: news.items.filter((n) => n.scope === 'local'),
      national: news.items.filter((n) => n.scope !== 'local'),
      videos: videos.items,
      office: local,
      kid,
      feeds: [...news.feeds, ...videos.feeds],
    };
  });

  app.get('/api/geocode', {
    schema: { querystring: { type: 'object', required: ['q'], properties: { q: { type: 'string', minLength: 2, maxLength: 100 } } } },
  }, async (req) => cache.wrap(`geo:${req.query.q.toLowerCase()}`, 24 * 60 * MIN, () => openMeteo.geocode(req.query.q, fetchImpl)));

  app.get('/api/reverse-geocode', { schema: latLonSchema }, async (req) => {
    const l = loc(req.query);
    return cache.wrap(`rgeo:${l.lat},${l.lon}`, 24 * 60 * MIN, () => nws.reverseGeocode(l, { userAgent: cfg.nwsUserAgent, fetchImpl }));
  });

  // Approximate location from the internet connection, for when the browser won't
  // share GPS (plain http, or permission denied). On a home LAN the visitor's IP is
  // private, so we look up the server's own public IP, which is the same house.
  const PRIVATE_IP = /^(::1$|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|fc|fd|fe80:|::ffff:(127|10|192\.168)\.)/i;
  app.get('/api/ip-location', async (req, reply) => {
    if (/^(0|false|no|off)$/i.test(cfg.env.IP_LOCATION || '')) return reply.code(404).send({ error: 'Approximate location is turned off on this server.' });
    const ip = String(req.ip || '').replace(/^::ffff:(?=\d)/, '');
    const pub = ip && !PRIVATE_IP.test(ip) && /^[\d.:a-f]+$/i.test(ip) ? ip : '';
    const r = await cache.wrap(`ipgeo:${pub || 'self'}`, 24 * 60 * MIN, async () => {
      const raw = await fetchJson(`https://ipapi.co/${pub ? `${pub}/` : ''}json/`, { source: 'ipapi.co', fetchImpl, headers: { 'user-agent': cfg.nwsUserAgent } });
      if (raw.error || !Number.isFinite(raw.latitude)) throw new UpstreamError('ipapi.co', 502, raw.reason || 'no location for this connection');
      return {
        name: [raw.city, raw.country_code === 'US' ? raw.region_code : raw.country_name].filter(Boolean).join(', ') || 'Approximate location',
        lat: Math.round(raw.latitude * 100) / 100,
        lon: Math.round(raw.longitude * 100) / 100,
        approximate: true,
      };
    });
    return r;
  });

  // ---- cameras ----------------------------------------------------------------
  app.get('/api/cameras', {
    schema: {
      querystring: {
        type: 'object',
        required: ['south', 'west', 'north', 'east'],
        properties: {
          south: { type: 'number' }, west: { type: 'number' }, north: { type: 'number' }, east: { type: 'number' },
          hide: { type: 'string', maxLength: 2000 },
        },
      },
    },
  }, async (req) => {
    const hide = (req.query.hide || '').split(',').map((x) => x.trim()).filter(Boolean);
    const out = await cameras.inBounds({ ...req.query, hide });
    // Images are served through our proxy so http-only DOT cameras work on an https site.
    out.cameras = out.cameras.map((c) => ({ ...c, imageUrl: c.hasImage ? `/api/cameras/image/${encodeURIComponent(c.id)}` : null }));
    return out;
  });

  // Every camera feed (one per state, mostly), for the map's layer panel.
  app.get('/api/cameras/feeds', async () => {
    const { feeds } = await cameras.all();
    return { feeds: feeds.map(({ id, name, region, ok, count }) => ({ id, name, region, ok, count: count || 0 })) };
  });

  app.get('/api/cameras/image/:id', async (req, reply) => {
    const cam = await cameras.findById(req.params.id);
    if (!cam?.image) return reply.code(404).send({ error: 'Unknown camera.' });
    const res = await fetchImpl(cam.image, { signal: AbortSignal.timeout(10000), headers: { 'User-Agent': cfg.nwsUserAgent } });
    const type = res.headers.get('content-type') || '';
    if (!res.ok || !type.startsWith('image/')) return reply.code(502).send({ error: 'Camera image unavailable.' });
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > 8 * 1024 * 1024) return reply.code(502).send({ error: 'Camera image too large.' });
    return reply.header('content-type', type).header('cache-control', 'public, max-age=60').send(buf);
  });

  // ---- auth -----------------------------------------------------------------
  const setSession = (reply, session) => {
    reply.setCookie(SESSION_COOKIE, session.token, {
      path: '/', httpOnly: true, sameSite: 'lax', secure: cfg.auth.secureCookies, signed: true, expires: new Date(session.expires),
    });
  };

  app.get('/api/auth/me', async (req) => ({ user: publicUser(req.user) }));
  registerOidc(app, { oidc, auth, cfg, requireAdmin, setSession });

  const credsSchema = {
    body: {
      type: 'object', required: ['username', 'password'],
      properties: { username: { type: 'string', maxLength: 64 }, password: { type: 'string', maxLength: 200 }, displayName: { type: 'string', maxLength: 64 } },
    },
  };

  app.post('/api/auth/login', { schema: credsSchema }, async (req, reply) => {
    const session = await auth.login(req.body.username, req.body.password, { ip: req.ip });
    setSession(reply, session);
    return { user: publicUser(auth.userFromSession(session.token)) };
  });

  // First-run: the very first account created becomes the admin.
  app.post('/api/auth/setup', { schema: credsSchema }, async (req, reply) => {
    if (auth.userCount() > 0) return reply.code(409).send({ error: 'Setup is already done.' });
    const user = await auth.createUser({ ...req.body, isAdmin: true });
    setSession(reply, auth.createSession(user.id));
    return { user: publicUser(user) };
  });

  app.post('/api/auth/logout', async (req, reply) => {
    const raw = req.cookies[SESSION_COOKIE];
    const unsigned = raw ? req.unsignCookie(raw) : null;
    if (unsigned?.valid) auth.destroySession(unsigned.value);
    reply.clearCookie(SESSION_COOKIE, { path: '/' });
    return { ok: true, ssoLogoutUrl: cfg.auth.trustProxyHeaders ? cfg.auth.ssoLogoutUrl || null : null };
  });

  // ---- profile ---------------------------------------------------------------
  // Anyone signed in can change the friendly name Rocky greets them with.
  app.patch('/api/me', {
    preHandler: requireUser,
    schema: { body: { type: 'object', additionalProperties: false, required: ['displayName'], properties: { displayName: { type: 'string', maxLength: 64 } } } },
  }, async (req) => ({ user: publicUser(await auth.updateUser(req.user.id, { displayName: req.body.displayName })) }));
  app.get('/api/me/preferences', { preHandler: requireUser }, async (req) => publicUser(req.user).preferences);
  app.put('/api/me/preferences', { preHandler: requireUser, schema: { body: { type: 'object' } } }, async (req) =>
    publicUser(auth.setPreferences(req.user.id, req.body)).preferences);

  // ---- admin -----------------------------------------------------------------
  app.get('/api/admin/users', { preHandler: requireAdmin }, async () => {
    const via = oidc.identitiesByUser();
    return { users: auth.listUsers().map((u) => ({ ...u, linked: via[u.id] || [] })) };
  });
  app.post('/api/admin/users', {
    preHandler: requireAdmin,
    schema: {
      body: {
        type: 'object', required: ['username'],
        properties: {
          username: { type: 'string' }, password: { type: 'string' }, displayName: { type: 'string' },
          isAdmin: { type: 'boolean' }, ssoSubject: { type: 'string' },
        },
      },
    },
  }, async (req) => ({ user: publicUser(await auth.createUser(req.body)) }));
  app.patch('/api/admin/users/:id', { preHandler: requireAdmin, schema: { body: { type: 'object' } } }, async (req) => {
    // Linked sign-in accounts stay put; admins unlink them one by one.
    return { user: publicUser(await auth.updateUser(Number(req.params.id), req.body)) };
  });
  app.delete('/api/admin/users/:id', { preHandler: requireAdmin }, async (req) => {
    auth.deleteUser(Number(req.params.id));
    return { ok: true };
  });
  // ---- family backups and exports (backup.js) --------------------------------------
  const backups = new BackupService(db, cfg, { log: app.log });
  // Restored settings go live right away; services read everything else from the database.
  registerBackup(app, { backups, db, auth, requireUser, requireAdmin, setSession, afterRestore: () => settings.apply() });
  app.decorate('backups', backups);
  app.addHook('onClose', async () => backups.stop());

  app.get('/api/admin/cameras', { preHandler: requireAdmin }, async () => ({ feeds: (await cameras.all()).feeds, needsKey: cameras.needingKeys() }));
  app.get('/api/admin/media', { preHandler: requireAdmin }, async () => ({ feeds: media.list() }));
  app.post('/api/admin/media', {
    preHandler: requireAdmin,
    schema: { body: { type: 'object', required: ['kind', 'url'], properties: { kind: { type: 'string', enum: ['rss', 'youtube'] }, url: { type: 'string', minLength: 3, maxLength: 500 }, title: { type: 'string', maxLength: 80 }, scope: { type: 'string', enum: ['local', 'national'] }, kidSafe: { type: 'boolean' } } } },
  }, async (req, reply) => {
    try {
      return reply.code(201).send({ feed: await media.add(req.body) });
    } catch (err) {
      if (err instanceof UpstreamError) return reply.code(400).send({ error: `Could not reach that address (${err.status}).` });
      if (!err.statusCode && !err.cause) return reply.code(400).send({ error: err.message });
      throw err;
    }
  });
  app.patch('/api/admin/media/:id', {
    preHandler: requireAdmin,
    schema: { body: { type: 'object', additionalProperties: false, properties: { title: { type: 'string', maxLength: 80 }, scope: { type: 'string', enum: ['local', 'national'] }, kidSafe: { type: 'boolean' }, enabled: { type: 'boolean' }, move: { type: 'string', enum: ['up', 'down'] } } } },
  }, async (req, reply) => {
    const feed = media.update(Number(req.params.id), req.body || {});
    return feed ? { feed } : reply.code(404).send({ error: 'Not found' });
  });
  app.delete('/api/admin/media/:id', { preHandler: requireAdmin }, async (req, reply) =>
    media.remove(Number(req.params.id)) ? { ok: true } : reply.code(404).send({ error: 'Not found' }));
  app.get('/api/admin/media-suggestions', { preHandler: requireAdmin }, async () => ({ suggestions: media.suggestions() }));
  app.get('/api/admin/media-hidden', { preHandler: requireAdmin }, async () => ({ hidden: media.hiddenList() }));
  app.post('/api/admin/media-hidden', {
    preHandler: requireAdmin,
    schema: { body: { type: 'object', required: ['link'], properties: { link: { type: 'string', maxLength: 1000 }, title: { type: 'string', maxLength: 300 } } } },
  }, async (req, reply) => reply.code(201).send({ hidden: media.hide(req.body) }));
  app.delete('/api/admin/media-hidden/:id', { preHandler: requireAdmin }, async (req, reply) =>
    media.unhide(Number(req.params.id)) ? { ok: true } : reply.code(404).send({ error: 'Not found' }));
  // AI helper and read-aloud settings. Keys are write-only.
  const aiSettingsView = () => ({ settings: settings.view('ai'), ai: ai.status(), tts: { enabled: !!cfg.tts.url } });
  app.get('/api/admin/ai-settings', { preHandler: requireAdmin }, async () => aiSettingsView());
  app.put('/api/admin/ai-settings', {
    preHandler: requireAdmin,
    schema: { body: { type: 'object', required: ['values'], properties: { values: { type: 'object', additionalProperties: { type: ['string', 'null'], maxLength: 500 } } } } },
  }, async (req, reply) => {
    try {
      settings.update(req.body.values, { only: ['ai'] });
    } catch (err) {
      if (err instanceof SettingsError) return reply.code(err.statusCode).send({ error: err.message });
      throw err;
    }
    req.log.info({ keys: Object.keys(req.body.values), by: req.user.username }, 'AI settings changed');
    return aiSettingsView();
  });
  const draftOf = (req, reply) => {
    try {
      return settings.draft(req.body?.values);
    } catch (err) {
      if (err instanceof SettingsError) reply.code(err.statusCode).send({ error: err.message });
      else throw err;
      return null;
    }
  };
  const draftBody = { values: { type: 'object', additionalProperties: { type: ['string', 'null'], maxLength: 500 } } };
  app.post('/api/admin/ai-settings/test', {
    preHandler: requireAdmin,
    schema: { body: { type: 'object', required: ['target'], properties: { target: { type: 'string', enum: ['anthropic', 'ollama', 'kokoro', 'youtube'] }, ...draftBody } } },
  }, async (req, reply) => {
    const draft = draftOf(req, reply);
    if (!draft) return reply;
    return testConnection(req.body.target, draft, fetchImpl);
  });
  app.post('/api/admin/ai-settings/preview-voice', {
    preHandler: requireAdmin,
    schema: { body: { type: 'object', properties: { text: { type: 'string', minLength: 1, maxLength: 300 }, ...draftBody } } },
  }, async (req, reply) => {
    const draft = draftOf(req, reply);
    if (!draft) return reply;
    try {
      const audio = await previewVoice(draft, fetchImpl, req.body.text || "Hi! I'm Rocky. Let's check the sky together!");
      return reply.header('content-type', 'audio/mpeg').header('cache-control', 'no-store').send(audio);
    } catch (err) {
      if (err instanceof SettingsError) return reply.code(err.statusCode).send({ error: err.message });
      throw err;
    }
  });

  // Everything else an admin can set in the app (home place, cameras, Windy,
  // stations, Home Assistant, push, sign-out link, Android). Secrets are write-only.
  const findPlace = (q) => cache.wrap(`geo:${q.toLowerCase()}`, 24 * 60 * MIN, () => openMeteo.geocode(q, fetchImpl));
  // A home name with no coordinates anywhere (saved or env) falls back to the
  // built-in Richmond ones. Look it up once at start and save what we find.
  if (cfg.env.DEFAULT_LOCATION_NAME && !cfg.env.DEFAULT_LAT && !cfg.env.DEFAULT_LON) {
    withHomeCoords({ DEFAULT_LOCATION_NAME: cfg.env.DEFAULT_LOCATION_NAME }, findPlace)
      .then(({ values, found }) => {
        if (!found) return;
        settings.update({ DEFAULT_LAT: values.DEFAULT_LAT, DEFAULT_LON: values.DEFAULT_LON }, { only: ['home'] });
        app.log.info({ name: cfg.env.DEFAULT_LOCATION_NAME, found: found.name }, 'home place had no coordinates; looked them up');
      })
      .catch((err) => app.log.warn({ err: err.message }, 'could not look up the home place'));
  }
  const APP_GROUPS = ['home', 'cameras', 'maps', 'pollen', 'air', 'lightning', 'stations', 'homeassistant', 'email', 'school', 'channel', 'apps'];
  const valuesBody = { type: 'object', additionalProperties: { type: ['string', 'null'], maxLength: 800 } };
  app.get('/api/admin/settings', { preHandler: requireAdmin }, async () => ({ settings: settings.view(APP_GROUPS) }));
  app.put('/api/admin/settings', {
    preHandler: requireAdmin,
    schema: { body: { type: 'object', required: ['values'], properties: { values: valuesBody } } },
  }, async (req, reply) => {
    let { values } = req.body;
    try {
      // A new home name with no new coordinates: find the place, so the app
      // doesn't keep showing the old town's weather under the new name.
      if (typeof values.DEFAULT_LOCATION_NAME === 'string' && !('DEFAULT_LAT' in values) && !('DEFAULT_LON' in values)) {
        const placed = !!(cfg.env.DEFAULT_LAT || cfg.env.DEFAULT_LON);
        ({ values } = await withHomeCoords(values, findPlace, { strict: placed }));
      }
      settings.update(values, { only: APP_GROUPS });
    } catch (err) {
      if (err instanceof SettingsError) return reply.code(err.statusCode).send({ error: err.message });
      throw err;
    }
    req.log.info({ keys: Object.keys(values), by: req.user.username }, 'settings changed');
    return { settings: settings.view(APP_GROUPS) };
  });
  app.post('/api/admin/settings/test', {
    preHandler: requireAdmin,
    schema: { body: { type: 'object', required: ['target'], properties: { target: { type: 'string', pattern: '^(camera:[a-z]{2}|ambient|tempest|homeassistant|mqtt|webcams|email|school)$' }, values: valuesBody } } },
  }, async (req, reply) => {
    const draft = draftOf(req, reply);
    if (!draft) return reply;
    if (req.body.target === 'webcams') return testWebcamsKey(draft, fetchImpl);
    if (req.body.target === 'email') return email.testSettings(draft.env, email.list()[0]?.email);
    if (req.body.target === 'school') {
      const url = String(draft.env.SCHOOL_STATUS_URL || '').trim();
      if (!url) return { ok: false, message: 'Add the district page first.' };
      try {
        const found = await school.read(url);
        return { ok: true, message: found ? `Read the page. Found: ${found.status} for ${found.date}: “${found.text}”` : 'Read the page. No closing or delay with a day is posted there right now.' };
      } catch (err) {
        return { ok: false, message: `Could not read it: ${err.message}` };
      }
    }
    return testIntegration(req.body.target, draft, { fetchImpl, cameras, ...(mqttConnect ? { connect: mqttConnect } : {}) });
  });

  app.get('/api/admin/app-keys', { preHandler: requireAdmin }, async () => ({ keys: appKeys.list() }));
  app.post('/api/admin/app-keys', {
    preHandler: requireAdmin,
    schema: {
      body: {
        type: 'object', required: ['name'],
        properties: {
          name: { type: 'string', minLength: 1, maxLength: 60 },
          scopes: { type: 'array', minItems: 1, maxItems: KEY_SCOPES.length, uniqueItems: true, items: { type: 'string', enum: KEY_SCOPES } },
        },
      },
    },
  }, async (req) => appKeys.create(req.body.name, req.body.scopes));
  app.delete('/api/admin/app-keys/:id', { preHandler: requireAdmin }, async (req, reply) =>
    (appKeys.revoke(Number(req.params.id)) ? { ok: true } : reply.code(404).send({ error: 'No such key.' })));

  // ---- other family apps ------------------------------------------------------
  // A compact, kid-safe summary for Den-Duty's boards and family wall (and Home
  // Assistant or scripts). Needs an app key from Family & settings. Location
  // defaults to the server's home location.
  app.get('/api/connect/summary', {
    schema: {
      querystring: {
        type: 'object',
        properties: {
          lat: { type: 'number', minimum: -90, maximum: 90 },
          lon: { type: 'number', minimum: -180, maximum: 180 },
          units: { type: 'string', enum: ['imperial', 'metric'] },
        },
      },
    },
  }, async (req, reply) => {
    if (!appKeys.check(req.headers.authorization)) {
      return reply.code(401).header('www-authenticate', 'Bearer').send({ error: 'A Weather Scout app key is needed (Family & settings, Connected apps).' });
    }
    return summary(req.query);
  });

  // Rocky dressed for the weather as one standalone SVG, so Den-Duty's weather
  // card (or any app) can show the same Rocky as Kid Mode with a plain <img>.
  // Like /rocky/*.png it needs no key: it's only the mascot in an outfit.
  app.get('/api/connect/rocky.svg', {
    schema: {
      querystring: {
        type: 'object',
        properties: { items: { type: 'string', maxLength: 300 }, mood: { type: 'string', maxLength: 20 } },
      },
    },
  }, async (req, reply) => {
    const base = rockyBase();
    if (!base) return reply.code(404).send({ error: "Rocky's art isn't on this server." });
    const o = cleanOutfit(req.query.items, req.query.mood);
    return reply
      .type('image/svg+xml; charset=utf-8')
      .header('cache-control', 'public, max-age=86400')
      .header('content-security-policy', "default-src 'none'; img-src data:; style-src 'unsafe-inline'")
      .header('x-content-type-options', 'nosniff')
      .send(rockySvg({ ...o, baseHref: base }));
  });

  // ---- Windows 11 widget ---------------------------------------------------
  // Data for the Widgets board card (web/public/widgets/today.json). Same sign-in
  // rules as the rest of the app; the service worker fetches it with the
  // family's cookie. Short, ready-to-show strings because Adaptive Cards can't
  // do much formatting, and absolute image URLs because the board needs them.
  const widgetQuery = {
    querystring: {
      type: 'object',
      properties: {
        lat: { type: 'number', minimum: -90, maximum: 90 },
        lon: { type: 'number', minimum: -180, maximum: 180 },
        units: { type: 'string', enum: ['imperial', 'metric'] },
      },
    },
  };
  const widgetSummary = async (req) => {
    const s = await summary(req.query);
    const origin = `${req.protocol}://${req.host}`;
    const deg = (v) => (v == null ? '--' : `${Math.round(v)}°`);
    const tip = s.checklist[0];
    const alert = s.alerts[0];
    return {
      place: s.location.name || 'Your weather',
      temp: deg(s.current.temp),
      feels: `Feels like ${deg(s.current.feelsLike)}`,
      label: s.current.kidLabel || s.current.label || '',
      hiLo: `High ${deg(s.today.high)} · Low ${deg(s.today.low)}`,
      rain: s.today.precipChance == null ? '' : `${s.today.precipChance}% chance of rain`,
      playground: s.playground ? `${s.playground.emoji} Playground: ${s.playground.label}` : '',
      tip: tip ? `${tip.emoji} ${tip.label}` : '',
      hasAlert: !!alert,
      alert: alert ? `⚠️ ${alert.event}${s.alerts.length > 1 ? ` (+${s.alerts.length - 1} more)` : ''}` : '',
      rockyUrl: `${origin}${s.raccoon.art.face}`,
      appUrl: `${origin}/`,
      rainSoon: s.nowcast.short,
      rainText: s.nowcast.text || '',
      icon: s.current.icon,
      isDay: s.current.isDay,
      updatedAt: s.updatedAt.replace(/\.\d+Z$/, 'Z'),
    };
  };
  app.get('/api/widget/summary', { schema: widgetQuery }, widgetSummary);
  // The Android home-screen widget and the watch page can't share the browser's
  // sign-in. When sign-in is required they send an app key (Family & settings,
  // Connected apps) as a Bearer token; otherwise this is open like the rest.
  app.get('/api/connect/widget', { schema: widgetQuery }, async (req, reply) => {
    if (cfg.auth.required && !req.user && !appKeys.check(req.headers.authorization)) {
      return reply.code(401).header('www-authenticate', 'Bearer').send({ error: 'This server needs sign-in. Add an app key from Family & settings, Connected apps.' });
    }
    return widgetSummary(req);
  });

  // ---- Procyon dashboard tile ------------------------------------------------
  // "Widget JSON" for the Procyon home dashboard (see docs/APPS.md). Procyon
  // fetches it from its server with no cookies or headers, so when sign-in is
  // required the app key can ride in ?key= instead of an Authorization header.
  app.get('/api/connect/procyon', {
    schema: {
      querystring: {
        type: 'object',
        properties: {
          view: { type: 'string', enum: ['now', 'week'], default: 'now' },
          lat: { type: 'number', minimum: -90, maximum: 90 },
          lon: { type: 'number', minimum: -180, maximum: 180 },
          units: { type: 'string', enum: ['imperial', 'metric'] },
          key: { type: 'string', maxLength: 100 },
        },
      },
    },
  }, async (req, reply) => {
    const { key: queryKey, view, ...q } = req.query;
    const bearer = req.headers.authorization || (queryKey ? `Bearer ${queryKey}` : '');
    if (cfg.auth.required && !req.user && !appKeys.check(bearer)) {
      return reply.code(401).send({ error: 'This server needs sign-in. Add ?key= with an app key from Family & settings, Connected apps.' });
    }
    const home = cfg.defaultLocation;
    const [s, fc] = await Promise.all([summary(q), forecast(loc({ lat: q.lat ?? home.lat, lon: q.lon ?? home.lon, units: q.units }))]);
    reply.header('cache-control', 'private, max-age=60');
    return view === 'week' ? weekTile(s, fc) : nowTile(s, fc);
  });
  // Weather pictures for those tiles. Open like /rocky/*.png: the browser loads them.
  // ---- MCP connector for AI assistants (docs/AI.md) ----------------------------
  registerMcp(app, {
    appKeys, cfg, loc, forecast, alerts, air, settle, summary, nextRainText, cameras, lightning,
    geocode: (q) => cache.wrap(`geo:${q.toLowerCase()}`, 24 * 60 * MIN, () => openMeteo.geocode(q, fetchImpl)),
    spc: async (l) => (inLower48(l) ? severeFor(l, { cache, fetchImpl, settle }) : { outsideUs: true }),
    tropics: activeStorms,
  });

  app.get('/api/connect/icon/:name', async (req, reply) => {
    const svg = iconSvg(String(req.params.name).replace(/\.svg$/, ''));
    if (!svg) return reply.code(404).send({ error: 'No such icon.' });
    return reply.type('image/svg+xml; charset=utf-8').header('cache-control', 'public, max-age=86400')
      .header('content-security-policy', "default-src 'none'; style-src 'unsafe-inline'").send(svg);
  });

  // ---- Android app ---------------------------------------------------------
  // Digital Asset Links for the Android app (android/ folder, a Trusted Web
  // Activity). When the APK's signing fingerprint is listed here, Android opens
  // the app full screen with no browser bar. See docs/APPS.md.
  app.get('/.well-known/assetlinks.json', async (req, reply) => {
    const { packageName, certFingerprints, release } = cfg.android;
    // This server's own APK (if it set a fingerprint) plus the project's released
    // APK, which works with any server. One statement per package name.
    const byPackage = new Map();
    for (const [pkg, fps] of [[packageName, certFingerprints], [release?.packageName, release?.certFingerprints || []]]) {
      if (!pkg || !fps.length) continue;
      byPackage.set(pkg, [...new Set([...(byPackage.get(pkg) || []), ...fps])]);
    }
    if (!byPackage.size) return reply.code(404).send({ error: 'Set ANDROID_CERT_SHA256 to link the Android app.' });
    return [...byPackage].map(([pkg, fps]) => ({
      relation: ['delegate_permission/common.handle_all_urls'],
      target: { namespace: 'android_app', package_name: pkg, sha256_cert_fingerprints: fps },
    }));
  });

  // ---- the Weather Scout Channel (TV-style looping forecast, IPTV streams) -----
  // See server/src/channel.js and docs/CHANNEL.md.
  const channelData = async (q = {}) => {
    const home = cfg.defaultLocation;
    const atHome = q.lat == null || q.lon == null;
    const l = loc({ lat: atHome ? home.lat : q.lat, lon: atHome ? home.lon : q.lon, units: q.units });
    const [fc, al, aq] = await Promise.all([forecast(l), settle(alerts(l)), settle(air(l))]);
    const point = await settle(cache.wrap(`rgeo:${l.lat},${l.lon}`, 24 * 60 * MIN, () => nws.reverseGeocode(l, { userAgent: cfg.nwsUserAgent, fetchImpl })));
    const text = await settle(cache.wrap(key('fctext', l), 30 * MIN, () => nws.getTextForecast(l, { userAgent: cfg.nwsUserAgent, fetchImpl, point })));
    const alertList = al?.alerts || [];
    const name = q.name || (atHome ? home.name : point?.name || null);
    // The Local Radar page: the radar loop, storm cells, lightning and the SPC risk.
    const radar = await settle(cache.wrap(`chradar:${l.lat},${l.lon}`, 3 * MIN, () => radarLoop(nowcast, l)));
    const box = radar?.box || radarFor(l).box;
    const cellList = await settle(stormCells.cellsNearPlace(l, 200));
    let strikes = null;
    if (lightning.enabled) {
      lightning.touch();
      const since = Date.now() - 30 * MIN;
      strikes = lightning.query(box, { since, limit: 3000 }).map((s) => [Math.round((Date.now() - s.t) / 6000) / 10, s.lat, s.lon]);
    }
    // The severe storm outlook for today and the next two days, and today's map.
    const spcDays = await Promise.all([1, 2, 3].map((d) => settle(cache.wrap(`spc:${d}`, 15 * MIN, () => severe.getOutlook(d, fetchImpl)))));
    const risk = spcDays[0] ? outlookSummary(spcDays[0], l).here : null;
    const us = inLower48(l);
    // Nearby airport weather stations, towns on the regional map and the big cities.
    const obsPlaces = us ? nearestPlaces(l, { count: 8 }) : [];
    const region = mapView({ location: l }, 'region', 'dark');
    const regionPlaces = region ? placesIn(region, { gap: 150, max: 10, minRank: 2, home: l }) : [];
    const travel = us ? travelCities() : [];
    const [observations, regional, travelFc, climate] = await Promise.all([
      obsPlaces.length ? settle(cache.wrap(`chobs:${l.lat},${l.lon},${l.units}`, 10 * MIN, () => latestObservations(obsPlaces, { fetchImpl, userAgent: cfg.nwsUserAgent, units: l.units, cache }))) : null,
      regionPlaces.length ? settle(cache.wrap(`chreg:${l.lat},${l.lon},${l.units}`, 30 * MIN, () => multiForecast(regionPlaces, { fetchImpl, units: l.units }))) : null,
      travel.length ? settle(cache.wrap(`chtravel:${l.units}`, 60 * MIN, () => multiForecast(travel, { fetchImpl, units: l.units }))) : null,
      settle(climateToday(l)),
    ]);
    return channelPayload({
      radar,
      cells: cellList ? cellList.filter((c) => inLatLonBox(c, box) || (c.threat && c.miles <= 150)).slice(0, 12) : null,
      lightning: strikes,
      outlook: spcDays[0] ? {
        level: risk,
        name: CAT_NAME[risk] || risk,
        days: spcDays.map((o, i) => (o ? { day: i + 1, level: outlookSummary(o, l).here, top: outlookSummary(o, l).top } : null)),
        areas: outlookAreas(spcDays[0]),
      } : null,
      location: { ...l, name },
      forecast: fc,
      alerts: alertList,
      air: aq,
      text,
      kid: kidReport(fc, { alerts: alertList, air: aq }),
      moon: { ...moonPhase(), phases: moonPhases() },
      observations,
      regional,
      travel: travelFc,
      climate,
      lower48: us,
    });
  };
  const climateToday = historyToday({ cache, fetchImpl, forecast, settle });
  // Just enough to work out a map's area, without fetching the weather.
  const channelMapData = (q = {}) => {
    const home = cfg.defaultLocation;
    const atHome = q.lat == null || q.lon == null;
    const l = loc({ lat: atHome ? home.lat : q.lat, lon: atHome ? home.lon : q.lon, units: q.units });
    return { location: l, radar: inRadarCoverage(l) ? { box: radarFor(l).box } : null };
  };
  registerChannel(app, {
    cfg,
    channelData,
    mapData: channelMapData,
    checkKey: (h) => appKeys.check(h),
    fetchImpl,
    rockyFile: [path.join(cfg.webDist, 'rocky/rocky.png'), new URL('../../web/public/rocky/rocky.png', import.meta.url).pathname].find((f) => fs.existsSync(f)),
    spawnImpl: channelSpawn,
  });

  // ---- web app ---------------------------------------------------------------
  if (fs.existsSync(cfg.webDist)) {
    await app.register(fastifyStatic, {
      root: cfg.webDist,
      wildcard: false,
      // The build writes .br and .gz copies (web/vite.config.js): send the smallest one the browser takes.
      preCompressed: true,
      cacheControl: false, // set per file below
      // @fastify/static 11 hands over Fastify's reply here (older versions gave the raw response).
      setHeaders: (res, file) => (typeof res.header === 'function' ? res.header('cache-control', staticCache(file)) : res.setHeader('cache-control', staticCache(file))),
    });
    app.setNotFoundHandler((req, reply) => {
      if (req.url.startsWith('/api/')) return reply.code(404).send({ error: 'Not found.' });
      const file = path.join(cfg.webDist, req.url.split('?')[0]);
      if (file.startsWith(cfg.webDist + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()) {
        return reply.sendFile(path.relative(cfg.webDist, file));
      }
      return reply.sendFile('index.html');
    });
  }

  app.addHook('onClose', async () => db.close());
  return app;
}
