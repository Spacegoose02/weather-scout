// Central configuration. Everything secret comes from the environment (or the
// /data volume), never from the repository. See .env.example for the full list.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { parseLayerList } from '../../shared/maplayers.js';
import { RELEASE_ANDROID_APP, parseFingerprints } from '../../shared/android-app.js';

const bool = (v, d = false) => (v === undefined || v === '' ? d : /^(1|true|yes|on)$/i.test(v));
const num = (v, d) => (v === undefined || v === '' || Number.isNaN(Number(v)) ? d : Number(v));

export function loadConfig(env = process.env) {
  const dataDir = path.resolve(env.DATA_DIR || './data');
  const cfg = {
    port: num(env.PORT, 8080),
    host: env.HOST || '0.0.0.0',
    // Which reverse proxies may set X-Forwarded-For/-Proto/-Host (see parseTrustProxy).
    trustProxy: parseTrustProxy(env.TRUST_PROXY),
    dataDir,
    webDist: path.resolve(env.WEB_DIST || new URL('../../web/dist', import.meta.url).pathname),
    defaultLocation: {
      name: env.DEFAULT_LOCATION_NAME || 'Richmond, VA',
      lat: num(env.DEFAULT_LAT, 37.5407),
      lon: num(env.DEFAULT_LON, -77.436),
    },
    units: env.DEFAULT_UNITS === 'metric' ? 'metric' : 'imperial',
    // Blend NBM, the NWS forecast and the global models into the main forecast (FORECAST_BLEND=false: Open-Meteo best match only).
    forecastBlend: bool(env.FORECAST_BLEND, true),
    // NWS asks every client to send a User-Agent that identifies the app and a contact.
    // Canada/Mexico radar from RainViewer on the radar map (WORLD_RADAR=off hides it).
    worldRadar: bool(env.WORLD_RADAR, true),
    nwsUserAgent: env.NWS_USER_AGENT || 'WeatherScout/0.1 (self-hosted; set NWS_USER_AGENT)',
    auth: {
      required: bool(env.AUTH_REQUIRED, false),
      trustProxyHeaders: bool(env.AUTH_TRUST_PROXY_HEADERS, false),
      userHeader: (env.AUTH_PROXY_USER_HEADER || 'remote-user').toLowerCase(),
      emailHeader: (env.AUTH_PROXY_EMAIL_HEADER || 'remote-email').toLowerCase(),
      nameHeader: (env.AUTH_PROXY_NAME_HEADER || 'remote-name').toLowerCase(),
      ssoLogoutUrl: env.SSO_LOGOUT_URL || '',
      autoCreateSsoUsers: bool(env.AUTH_AUTO_CREATE_SSO_USERS, true),
      adminUsername: env.ADMIN_USERNAME || '',
      adminPassword: env.ADMIN_PASSWORD || '',
      sessionDays: num(env.SESSION_DAYS, 30),
      secureCookies: bool(env.SECURE_COOKIES, false),
    },
    push: {
      enabled: bool(env.PUSH_ENABLED, true),
      pollSeconds: Math.max(60, num(env.PUSH_POLL_SECONDS, 120)),
    },
    // "Ask Rocky" chat, cloud photo identifier and web search. Off without a key.
    ai: {
      // anthropic | ollama | off. Blank = whichever has a key/address (Claude first).
      provider: (env.AI_PROVIDER || '').toLowerCase(),
      apiKey: env.ANTHROPIC_API_KEY || '',
      ollama: {
        url: env.OLLAMA_URL || '',
        model: env.OLLAMA_MODEL || 'gemma3',
        visionModel: env.OLLAMA_VISION_MODEL || '',
        // Free ollama.com key, only for "Search the web" with Ollama.
        apiKey: env.OLLAMA_API_KEY || '',
      },
      model: env.AI_MODEL || 'claude-opus-5-5',
      webSearch: bool(env.AI_WEB_SEARCH, true),
      dailyLimit: Math.max(0, num(env.AI_DAILY_LIMIT, 40)),
    },
    // Ocean discoveries feeds ("Title|https://url, ..."). Blank = the built-in list.
    oceanFeeds: env.OCEAN_FEEDS || '',
    // Kokoro text-to-speech (e.g. the Kokoro-FastAPI container) for read-aloud.
    tts: {
      url: (env.KOKORO_URL || '').replace(/\/+$/, ''),
      voice: env.KOKORO_VOICE || 'af_heart',
      speed: Math.min(2, Math.max(0.5, num(env.KOKORO_SPEED, 1))),
      // When Kokoro can't answer: read with the device's own voice, or stay quiet.
      fallback: env.KOKORO_FALLBACK === 'off' ? 'off' : 'browser',
    },
    // Personal weather stations (Ecowitt, Ambient Weather, Tempest, Weather Underground protocol).
    stations: {
      // Needed in the push URL when uploads come through a reverse proxy or from outside
      // the home network. Without it, only direct LAN uploads are accepted.
      pushToken: env.STATION_PUSH_TOKEN || '',
      primary: env.STATION_PRIMARY || '',
      names: Object.fromEntries((env.STATION_NAMES || '').split(',').map((s) => s.split('=').map((x) => x.trim())).filter(([k, v]) => k && v)),
      pollSeconds: Math.max(60, num(env.STATION_POLL_SECONDS, 120)),
      ambient: { apiKey: env.AMBIENT_API_KEY || '', applicationKey: env.AMBIENT_APPLICATION_KEY || '' },
      tempest: {
        token: env.TEMPEST_TOKEN || '',
        stationIds: (env.TEMPEST_STATION_IDS || '').split(',').map((s) => s.trim()).filter(Boolean),
        // 50222 is the port Tempest hubs broadcast on. Needs host (or br0) networking in Docker.
        udpPort: bool(env.TEMPEST_UDP, false) ? num(env.TEMPEST_UDP_PORT, 50222) : 0,
        elevationM: env.STATION_ELEVATION_M === undefined || env.STATION_ELEVATION_M === '' ? null : num(env.STATION_ELEVATION_M, null),
      },
    },
    // Home Assistant: MQTT sensors with discovery, and/or direct REST state updates.
    homeAssistant: {
      mqttUrl: env.MQTT_URL || '',
      mqttUsername: env.MQTT_USERNAME || '',
      mqttPassword: env.MQTT_PASSWORD || '',
      topicPrefix: (env.MQTT_TOPIC_PREFIX || 'weather_scout').replace(/\/+$/, ''),
      discoveryPrefix: (env.MQTT_DISCOVERY_PREFIX || 'homeassistant').replace(/\/+$/, ''),
      restUrl: (env.HA_URL || '').replace(/\/+$/, ''),
      restToken: env.HA_TOKEN || '',
      publishSeconds: Math.max(60, num(env.HA_PUBLISH_SECONDS, 300)),
    },
    // Android app (Trusted Web Activity) link. Fingerprints come from the APK's
    // signing key; see docs/APPS.md. Comma-separated if you sign with more than one.
    // `release` is the project's own released APK (shared/android-app.js), which
    // every server trusts; ANDROID_RELEASE_CERT_SHA256 overrides it (tests, forks).
    android: {
      packageName: env.ANDROID_PACKAGE_NAME || 'app.weatherscout.android',
      certFingerprints: parseFingerprints(env.ANDROID_CERT_SHA256),
      release: {
        packageName: RELEASE_ANDROID_APP.packageName,
        certFingerprints: env.ANDROID_RELEASE_CERT_SHA256 !== undefined
          ? parseFingerprints(env.ANDROID_RELEASE_CERT_SHA256)
          : parseFingerprints(RELEASE_ANDROID_APP.certSha256.join(',')),
      },
    },
    // Windy maps. Blank = the free Windy embed; a key turns on the Map Forecast API.
    lightning: {
      // NOAA GOES satellite lightning: free, no key, on unless turned off.
      glm: bool(env.LIGHTNING_GLM, true),
      satellite: env.LIGHTNING_GLM_SATELLITE === 'goes18' ? 'goes18' : 'goes19',
      backfillMin: Math.min(30, Math.max(0, num(env.LIGHTNING_BACKFILL_MIN, 10))),
      // Blitzortung.org ground network: private, non-commercial use only, so opt in.
      blitzortung: bool(env.BLITZORTUNG_ENABLED, false),
    },
    // webcamsKey: Windy Webcams API (a server key, separate from the map key).
    // Radar & Cams map layers on for people who haven't picked their own. null = built-in.
    mapDefaults: { layers: parseLayerList(env.MAP_DEFAULT_LAYERS) },
    windy: { mapKey: env.WINDY_MAP_KEY || '', webcamsKey: env.WINDY_WEBCAMS_KEY || '' },
    // Live storm chaser streams. Works without a key (a trusted channel list);
    // a YouTube Data API key adds viewer counts and a search for more chasers.
    youtube: {
      apiKey: env.YOUTUBE_API_KEY || '',
      // Comma-separated @handles or channel ids. Blank = the built-in list.
      chasers: env.STORM_CHASER_CHANNELS || '',
      search: bool(env.STORM_CHASER_SEARCH, true),
    },
    camerasFile: env.CAMERAS_FILE || path.join(dataDir, 'cameras.json'),
    // Family backups (Family & settings › Backups): one automatic backup a day, the
    // newest BACKUP_KEEP kept (0 turns the daily one off). BACKUP_DIR can point at
    // another disk or share, so a dead drive doesn't take the backups with it.
    backup: {
      dir: path.resolve(env.BACKUP_DIR || path.join(dataDir, 'backups')),
      keep: Math.min(90, Math.max(0, Math.round(num(env.BACKUP_KEEP, 7)))),
    },
    // The Weather Scout Channel (/channel, and live TV streams for IPTV apps).
    channel: {
      enabled: bool(env.CHANNEL, true),
      ffmpeg: env.CHANNEL_FFMPEG || 'ffmpeg',
      fps: Math.min(30, Math.max(5, num(env.CHANNEL_FPS, 15))),
      videoBitrate: /^\d+[kKmM]?$/.test(env.CHANNEL_VIDEO_BITRATE || '') ? env.CHANNEL_VIDEO_BITRATE : '1500k',
      idleSeconds: Math.max(15, num(env.CHANNEL_IDLE_SECONDS, 60)),
      maxStreams: Math.max(1, num(env.CHANNEL_MAX_STREAMS, 4)),
      musicDir: env.CHANNEL_MUSIC_DIR || path.join(dataDir, 'channel-music'),
      // Internet radio for the music: one stream for every theme, and/or theme=url pairs.
      musicUrl: /^https?:\/\//i.test(env.CHANNEL_MUSIC_URL || '') ? env.CHANNEL_MUSIC_URL.trim() : '',
      musicUrls: musicUrlMap(env.CHANNEL_MUSIC_URLS),
      musicVolume: Math.min(200, Math.max(0, num(env.CHANNEL_MUSIC_VOLUME, 100))),
      // Which segments play (blank = all of them).
      segments: (env.CHANNEL_SEGMENTS || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean),
      // The address IPTV apps should use, when the server sits behind a proxy that hides it.
      publicUrl: env.CHANNEL_PUBLIC_URL || '',
    },
    env,
  };
  return cfg;
}

// A per-install secret used to sign session cookies. Generated on first start
// and stored in the data volume so it survives container upgrades.
/**
 * TRUST_PROXY for Fastify. Blank: only proxies on this machine or the private
 * network (Docker, a LAN reverse proxy, tinyauth), so someone reaching the
 * server straight from the internet can't fake their address with
 * X-Forwarded-For (that address keys Ask Rocky's daily limit). "true" trusts
 * every hop (behind Cloudflare Tunnel and the like), "false" none, or a list
 * of addresses/CIDRs, or a hop count.
 */
export function parseTrustProxy(raw) {
  const v = String(raw ?? '').trim();
  if (!v) return 'loopback,linklocal,uniquelocal';
  if (/^(1|true|yes|on|all)$/i.test(v)) return true;
  if (/^(0|false|no|off|none)$/i.test(v)) return false;
  if (/^\d+$/.test(v)) return Number(v);
  return v;
}

export function loadOrCreateSecret(cfg) {
  if (cfg.env.SESSION_SECRET) return cfg.env.SESSION_SECRET;
  fs.mkdirSync(cfg.dataDir, { recursive: true });
  const file = path.join(cfg.dataDir, '.session-secret');
  if (fs.existsSync(file)) return fs.readFileSync(file, 'utf8').trim();
  const secret = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(file, secret, { mode: 0o600 });
  return secret;
}

/** "retro=https://a, vhs=https://b" to { retro: 'https://a', vhs: 'https://b' }. */
export function musicUrlMap(text = '') {
  const out = {};
  for (const part of String(text || '').split(/[,\n]/)) {
    const m = /^\s*([a-z0-9]+)\s*=\s*(https?:\/\/\S+)\s*$/i.exec(part);
    if (m) out[m[1].toLowerCase()] = m[2];
  }
  return out;
}
