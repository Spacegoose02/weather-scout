# Architecture

```
 browser (React + Leaflet PWA)
     │   /api/*  (same origin, cookie session or tinyauth headers)
     ▼
 Weather Scout server (Node 22, Fastify)  ──►  /data volume
     │  TTL cache + request coalescing          weather-scout.db (SQLite: users, sessions, prefs)
     │                                           cameras.json, .session-secret
     ├─► Open-Meteo forecast + air quality + geocoding
     ├─► api.weather.gov alerts + points
     ├─► state 511 camera feeds (keys from env)
     └─► camera snapshot proxy (only for known camera ids)

 browser ──► IEM NEXRAD radar tiles, OpenStreetMap tiles (public, no key)
```

## Why these choices

- **One container, one process.** The server serves the built web app and the API, so Unraid
  only needs one port and one appdata folder. No Redis or Postgres to babysit.
- **Built-in SQLite (`node:sqlite`).** No native build step, so the image works on amd64 and
  arm64 without compilers.
- **Server-side keys and proxying.** Every key lives in env vars on the server. The browser only
  calls our `/api`, which also lets http-only DOT cameras show on an https site.
- **Normalize at the edge.** Providers (`server/src/providers/*`) turn each upstream format into
  one shape, so adding a data source (Tomorrow.io, a local weather station, Windy) doesn't touch
  the UI.
- **Kid logic is pure functions** (`server/src/kid.js`): outfit, checklist, recess rating, lessons.
  They are unit tested with synthetic forecasts and work in °F or °C.

## Sign-in model

| Mode | How |
| --- | --- |
| Guest | Default. Weather is visible on your LAN; prefs stay in the browser. |
| Local | Username + password (scrypt). Signed, httpOnly session cookie, 30 days. 5 bad tries locks that username for a minute. |
| tinyauth SSO | tinyauth authenticates at the proxy and forwards `Remote-User`/`Remote-Email`/`Remote-Name`. With `AUTH_TRUST_PROXY_HEADERS=true` the server maps `Remote-User` to a user's `sso_subject`, creating the user on first visit if `AUTH_AUTO_CREATE_SSO_USERS=true`. |
| Sign in with… (OIDC) | Admins add OpenID Connect providers (Tinyauth, Authelia, Authentik, Google…) in *Family & settings*. Code flow with PKCE; the ID token's signature, issuer, audience, expiry and nonce are checked. People are matched by the provider's `sub`, or on first sign-in by the SSO link (`preferred_username` or verified email). See [AUTH.md](AUTH.md). |
| Linking | An admin sets a user's SSO identity in *Family & settings*, so an existing local profile works through SSO too. |
| Locked down | `AUTH_REQUIRED=true` blocks all weather endpoints for guests. |

Only trust proxy headers when the container is reachable **only** through the proxy (don't publish
the port to the LAN), otherwise anyone can send a fake `Remote-User` header.

### tinyauth example (Traefik labels)

```yaml
labels:
  traefik.http.routers.weather.rule: Host(`weather.example.com`)
  traefik.http.routers.weather.middlewares: tinyauth
  traefik.http.middlewares.tinyauth.forwardauth.address: http://tinyauth:3000/api/auth/traefik
  traefik.http.middlewares.tinyauth.forwardauth.authResponseHeaders: Remote-User,Remote-Email,Remote-Name
```

Then set `AUTH_TRUST_PROXY_HEADERS=true` and `SSO_LOGOUT_URL=https://auth.example.com/logout`.

## Code map

```
server/src/
  app.js            routes, auth hooks, error handling
  config.js         env parsing, per-install session secret
  cache.js          TTL cache, fetch helper
  db.js / auth.js   SQLite schema, users, sessions, SSO mapping
  kid.js            Kid Zone logic
  health.js         pressure swings, WBGT heat stress
  hazards.js        crowd reports, NWS storm reports, river gauges, rainfall outlook, wildfires
  stormcells.js     NEXRAD storm tracks and the rain/snow/mix/ice grid
  trip.js           trip forecast along a driving route
  sky.js            moon phase
  media.js          admin news/YouTube lists
  stormphoto.js     storm picture of the day (Wikimedia Commons, live credit/license, admin hide)
  push.js           Web Push: subscriptions, VAPID keys, alert loop
  national.js       Across the US summary (states at risk, ranked warnings, storm reports) and the SPC week ahead
  spaceweather.js   NOAA space weather scales, flares, solar wind and Kp
  seasonodds.js     white Christmas and first/last freeze and snow odds from 30 seasons
  email.js          warning emails over SMTP, recipients, no-sign-in manage page and unsubscribe
  school.js         school closings read from the district's page or feed, manual status, push
  ai.js             Ask Rocky chat, cloud photos, web search (Claude or Ollama)
  severectx.js      SPC outlooks and mesoscale discussions for one place, as Ask Rocky context
  newsctx.js        NWS office products and news feed stories, as Ask Rocky context
  tts.js            Kokoro read-aloud proxy and voice list
  settings.js       Admin-saved settings (win over env vars), applied live; what stays env-only and why
  aisettings.js     Test connection and voice preview for Claude, Ollama and Kokoro
  integrationtests.js  Test buttons for camera keys, Ambient, Tempest, MQTT and Home Assistant
  weathercodes.js   WMO codes with kid descriptions
  providers/        openmeteo, nws, radar, cameras, news (RSS/Atom/YouTube)
web/src/
  App.jsx           layout, tabs, data loading
  components/       CurrentConditions, HourlyTimeline, DailyForecast, Details,
                    AlertsBanner, WeatherMap, KidMode, Raccoon (Rocky + outfits),
                    RockyFace, SignIn, Admin
public/             Rocky art, app icons, favicon (built by scripts/make-brand-assets.py)
```

## API

| Endpoint | What |
| --- | --- |
| `GET /api/weather?lat&lon&units` | Everything the Today and Kid views need in one call |
| `GET /api/forecast`, `/api/alerts`, `/api/air` | The pieces, individually |
| `GET /api/radar` | Radar frame list (tile URL templates) |
| Personal alerts | `POST /api/push/subscribe` also takes `rules` (rain, freeze, gust, heat, snow, aurora, cell, quiet) and `units`; a 5-minute loop checks them against the cached forecast (`shared/thresholds.js`) and sends each event once |
| `GET /api/push/key`, `POST /api/push/subscribe`, `/unsubscribe`, `/status`, `/test` | Web Push sign-up per device; a background loop (every `PUSH_POLL_SECONDS`) checks NWS for each subscribed place and sends each new alert once |
| `GET /api/lightning?south&west&north&east[&since]`, `GET /api/lightning/near?lat&lon&miles` | Live strikes from the last 30 minutes as compact `[time, lat, lon, source]` rows, and a nearby summary (count, nearest, direction, 30-30 all-clear time). Sources run only while someone is watching or has lightning alerts on; strike math is shared in `shared/lightning.js` |
| `GET /api/ai/status`, `POST /api/ai/chat`, `POST /api/ai/cloud` | AI helper (only with `ANTHROPIC_API_KEY`): chat with the live forecast as context, cloud photo identifier, optional web search |
| `GET`/`PUT /api/admin/settings`, `POST /api/admin/settings/test` | Admin only: home place, cameras, Windy, stations, Home Assistant, push, sign-out and Android settings saved in the database (keys write-only), and their Test buttons |
| `GET`/`PUT /api/admin/ai-settings`, `POST /api/admin/ai-settings/test`, `POST /api/admin/ai-settings/preview-voice` | Admin only: AI and read-aloud settings saved in the database (keys write-only), connection tests for Claude, Ollama and Kokoro, and a voice preview with unsaved values |
| `GET /api/tts/voices`, `POST /api/tts` | Kokoro read-aloud (only with `KOKORO_URL`): English voice list, and MP3 speech for a text |
| `GET/POST /api/stations/push[/:token]` | Personal weather station uploads (Ecowitt form POST, Ambient and Weather Underground GET). Token or home network only; no sign-in |
| `GET /api/stations?units` | Latest reading from each station, converted, plus the primary station id |
| `GET /api/admin/integrations` | Station and Home Assistant (MQTT/REST) status |
| `GET /api/news?lat&lon&kid` | Local and national weather news, YouTube videos, and the local NWS office's products (with lat/lon); `kid=true` keeps kid-safe items only |
| `GET /api/cameras?south&west&north&east` | Cameras in the map view |
| `GET /api/cameras/image/:id` | Snapshot proxy |
| `GET /api/geocode?q`, `/api/reverse-geocode?lat&lon` | Place search |
| `POST /api/auth/login`, `/logout`, `/setup`; `GET /api/auth/me` | Sign-in |
| `GET/PUT /api/me/preferences` | Per-user settings |
| `/api/admin/users` (GET, POST, PATCH `:id`, DELETE `:id`), `/api/admin/cameras`, `/api/admin/app-keys`, `/api/admin/media` | Admin |
| `GET /api/tropics` | Active NHC storms plus their forecast cones and tracks as GeoJSON (15 min cache) |
| `GET /api/buoys?south&west&north&east&units` | Latest NDBC buoy observations in view (15 min cache) |
| `GET /api/tides?lat&lon&units` | Nearest tide station within 60 miles and its next highs and lows (60 min cache) |
| `GET /api/models/scorecard?lat&lon&units` | Each model's day-before forecast vs what happened over the last 7 days (NWS station in the US, else Open-Meteo's record), ranked (3 h cache) |
| `GET /api/sky/aurora?lat&lon` | Northern lights tonight: Kp forecast, the Kp this place needs, chance, OVATION, tonight's clouds (30 min cache) |
| `GET /api/sky/space` | Space weather: NOAA R/S/G scales now and 3 days ahead, flares, solar wind, Kp, plain and kid words |
| `GET /api/national?lat&lon` | Across the US: states by SPC and WPC risk today and tomorrow, ranked warnings and counts, today's storm reports |
| `GET /api/outlook/week?lat&lon`, `GET /api/outlook/extended?day=4..8` | SPC days 1 to 8 at the place with the day to watch, and a day 4 to 8 outlook as GeoJSON |
| `GET /api/history/season?lat&lon` | Season odds: white Christmas, first/last freeze and first snow (typical, earliest, latest, this season) and the next ones in the forecast |
| `GET`/`POST /api/admin/email-alerts`, `PATCH`/`DELETE /api/admin/email-alerts/:id`, `POST /api/admin/email-alerts/:id/test` | Admin only: warning email recipients |
| `GET`/`POST /api/email-alerts/manage/:token` | No sign-in: a recipient changes or stops their emails (`?stop=1` and RFC 8058 one-click unsubscribe) |
| `GET /api/school`, `PUT /api/admin/school/status`, `POST /api/admin/school/check` | School closings status (read from the district page or set by an admin) |
| `GET /api/models?lat&lon&units` | Daily and 72-hour forecasts from each model (ECMWF, GFS, ICON, GEM, HRRR, AIGFS, AIFS) plus day-by-day agreement (30 min cache) |
| `GET /api/ensemble?lat&lon&units&model=ecmwf_ifs025\|gfs_seamless` | Ensemble 10th/50th/90th percentiles, confidence and rain chance (60 min cache) |
| `GET /api/radar` | Radar products for the map (composite loop, single site, echo tops, rain totals, future radar) and the satellite layer |
| `GET /api/radar/sites` | NEXRAD sites and which are reporting (10 min cache) |
| `GET /api/alerts/national` | Every active NWS alert with a polygon, colored and ranked, plus counts (2 min cache) |
| `GET /api/reports?south&west&north&east`, `GET /api/reports/near?lat&lon&miles` | Family weather reports plus NWS local storm reports (IEM, 10 min cache) from the last 24 hours, in view or nearby; parsing in `shared/hazards.js` |
| `POST /api/reports`, `DELETE /api/reports/:id` | Signed in: post a report (kind, hail size, short note; lat/lon rounded to 2 decimals, one post per 2 minutes, kept 30 days). Remove: the poster or an admin |
| `GET /api/rivers?south&west&north&east`, `GET /api/flood?lat&lon` | NWPS river gauges with flood category and forecast (15 min cache), and nearby gauges plus WPC's day 1 and 2 excessive rainfall outlook at the place |
| `GET /api/fires?south&west&north&east`, `GET /api/fires/near?lat&lon` | Active wildfires from NIFC WFIGS (prescribed burns skipped), nearby ones flagged upwind using the forecast wind, plus a smoke outlook from the AQI forecast |
| `GET /api/cells?south&west&north&east`, `GET /api/cells/near?lat&lon&miles` | NEXRAD storm cells from IEM (2 min cache), deduplicated across radars, with a 60-minute projected track; near adds distance, direction and an arrival time for cells on course (`shared/stormcells.js`). Also feeds the *Storm heading your way* personal alert |
| `GET /api/radar/ptype?south&west&north&east` | Rain, snow, mix or ice on a grid of up to 192 points over the view, one character per cell (view snapped to half degrees, 10 min cache) |
| `GET /api/trip?fromLat&fromLon&toLat&toLon[&depart&units]` | Driving route (OSRM, 1 h cache) sampled about every 30 minutes of driving (up to 12 points), with each point's weather at its arrival hour and the worst hazard (ice, snow, storms, fog, heavy rain, gusts) |
| `GET /api/connect/widget[?lat&lon&units]` | Short strings for the Android home-screen widget and `/watch.html` (same as `/api/widget/summary`, plus the rain countdown). Open like the app, or a Bearer app key when `AUTH_REQUIRED` |
| `GET /api/connect/procyon[?view=now\|week&lat&lon&units&key]` | Procyon dashboard tile ("Widget JSON" v1): a `stat` grid now, or a `forecast` strip for `view=week`. Open like the app; when `AUTH_REQUIRED`, an app key as Bearer or `?key=` |
| `GET /api/connect/icon/{name}.svg` | Weather icons for those tiles. Always open |
| `GET /api/outlook?day=1-3` | SPC convective outlook categories (15 min cache) |
| `GET /api/connect/summary` (Bearer app key) | Kid-safe summary for Den-Duty and other apps, see [CONNECT.md](CONNECT.md) |
