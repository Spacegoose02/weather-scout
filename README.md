<p align="center">
  <img src="docs/brand/rocky.png" alt="Rocky the raccoon, the face of Weather Scout" width="200" />
</p>

# Weather Scout

Meet **Rocky the raccoon**, the face of Weather Scout. Rocky greets kids in the Kid Zone, dresses
for the day's weather, stays calm with them in storm-safe mode, and is the app icon on every phone
and desktop it's installed on.

A self-hosted, kid-friendly weather station for the whole family. It runs in one
Docker container (Unraid friendly), keeps every API key on your server, and pulls
from free, official data sources.

<p align="center">
  <img src="docs/screenshots/today.png" alt="The Today tab: current conditions, the next 2 hours, a radar card, alerts and the 48-hour timeline" width="860" />
</p>

<table>
  <tr>
    <td width="33%"><img src="docs/screenshots/phone-today.png" alt="Today on a phone" /></td>
    <td width="33%"><img src="docs/screenshots/kids-today.png" alt="The kids view: Rocky dressed for the weather" /></td>
    <td width="33%"><img src="docs/screenshots/kids-storm-chaser.png" alt="Junior Storm Chaser in the kids view" /></td>
  </tr>
  <tr>
    <td align="center">Today on a phone</td>
    <td align="center">The kids view, with Rocky</td>
    <td align="center">Junior Storm Chaser</td>
  </tr>
</table>

| Radar & Cams | Rocky's 2-week outlook |
| --- | --- |
| ![Radar map with the NEXRAD loop](docs/screenshots/radar.png) | ![Rocky's 2-week outlook from the ECMWF and GFS ensembles](docs/screenshots/models-outlook.png) |
| **Science station and Week in review** | **Ask Rocky** |
| ![Science station and Week in review dashboard cards](docs/screenshots/cards-science-week-in-review.png) | ![Ask Rocky answering a severe-weather question](docs/screenshots/ask-rocky.png) |

**New here?** The [user guide](docs/USER-GUIDE.md) walks through every tab and setting with pictures.
The screenshots use made-up demo weather for Kansas City, MO.

**How the app is laid out**

- **Grown-ups** get six tabs: Today, Radar & Cams, Learn & Explore (Lessons, Storm Center and Ocean),
  Models, News & Videos and Ask (when AI is on). Every setting lives in the ⚙️ Settings window: your
  name, units, colors, alerts on this device, the family safety plan and, for admins, Family & settings.
- **Kids** (the 🦝 Kids button) get their own tab row instead: Today, Play, Explore, Storm Chaser,
  Weather School and Ask Rocky, with a 🏅 badge counter and a 🧑 Grown-ups button to switch back.
  Alerts, storm-safe mode and the lightning banner always show, in kid wording.
- The tab is kept in the address (`#map`, `#learn/ocean`), so refresh, back and bookmarks work.
  On phones the tabs sit in a bar along the bottom.

**Features**

- **Today**: current conditions, feels-like, dew point, pressure trend, UV, air quality,
  a 2-hour "rain starting in…" nowcast, a scrubbable 48-hour timeline and a 10-day forecast.
- **Smart blend forecast**: the temperatures and rain chances on Today are a blend of Open-Meteo's best match,
  NOAA's National Blend of Models and the NWS forecasters' own hourly forecast (US), and ECMWF, GFS, ICON and GEM,
  each weighted by how close it has been at your place over the last week (the forecast scorecard). The footer
  shows each source's share. If Open-Meteo can't be reached, the forecast comes from the NWS (US) or MET Norway
  (everywhere else), and if every source is down, the last good forecast shows with the time it was saved.
  `FORECAST_BLEND=false` goes back to Open-Meteo's best match alone.
- **Your own dashboard**: Today is a grid of cards you can pick, drag into order and size (S, M, L):
  forecast, radar loop, nearby cameras, alerts, tides, why-lessons, Rocky's outfit, the Den-Duty board,
  a weather journal and Stargazing tonight (which planets are up, where to look, moonrise and moonset).
  Layouts are saved per account; guests get a sensible default that an admin can replace with their own.
- **On this day**: a dashboard card with today's forecast against the 1991–2020 normal, the record
  high, low, wettest and snowiest for today's date, where today ranks, notable past years, a chart and
  table of every year since 1940, and how the date has warmed or cooled. In the US the records come from
  the nearest NOAA ThreadEx city station (via ACIS, often back to the 1800s); elsewhere from Open-Meteo's
  free ERA5 archive. Kids get a **weather time machine** in the kids view › Explore: slide back through the
  years, play "warmer or colder than today?", hear Rocky's record book and earn the Time Traveler badge.
- **Next 2 hours, wind, air & UV**: a 15-minute rain chart for the next 2 hours, a wind compass
  with a 24-hour wind and gust chart, and an air quality breakdown by pollutant with 48-hour AQI and
  UV strips and a sunscreen window. The map adds a satellite layer with four pictures (infrared, true color GeoColor, visible and water vapor
  air mass, all GOES-East via NASA GIBS) and a ▶ loop of the last 2 hours in full screen.
- **Hurricanes & ocean**: active storms from the National Hurricane Center with forecast cones and
  tracks on the map, NOAA buoys (waves, water temperature, wind), and today's tides when you're near
  the coast.
  The 🍝 *Hurricane spaghetti models* map layer draws every forecast track for each active storm from the NHC's
  public ATCF guidance: the official forecast, consensus, GFS, ECMWF, UKMET, Canadian, the hurricane models (HAFS,
  HWRF, HMON) and the GEFS ensemble members, with a line on how far apart the models are at day 3 and day 5.
- **Ocean** (in Learn & Explore, made for kids with a grown-up view too): the latest ocean discoveries from NOAA Ocean
  Exploration, Schmidt Ocean Institute, MBARI and ScienceDaily, with kid-sized summaries, topic tags, "wow
  word" meanings and read-aloud (and "Rocky, explain it!" when the AI helper is on); a creature of the week
  from 26 sea animals; a depth explorer that dives from the waves to Challenger Deep through every zone;
  the nearest live NOAA buoys (waves, water temperature) and tides; and an ocean quiz. Five Ocean explorer
  badges. Change the news sources with `OCEAN_FEEDS`.
- **Models**: what ECMWF, GFS, ICON, GEM, HRRR and the AI models AIGFS (NOAA's GraphCast-based model) and AIFS each predict,
  plotted together, with an ensemble confidence band (10th to 90th percentile), a High/Medium/Low
  confidence rating per day and a side-by-side table. Forecast maps show any one model (or two
  side by side) across the region for temperature, rain and snow, wind, clouds or pressure, every
  3 hours with a play button. US places start on the whole lower 48. Keyless (Open-Meteo grid on Esri/OSM tiles); ECMWF, GFS and ICON
  also open in Windy.
  A **2 weeks** switch maps ECMWF and AIFS (15 days), GFS (16), GEM (10) and ICON (7) every 6 hours,
  with a **Storm pattern** layer like the pros' maps: rain, snow, sleet and freezing rain by color,
  isobars with L and H, and 1000-500 mb thickness lines with the 540 "snow line". A ribbon under the
  slider shows how sure each stretch is (pretty sure, good idea, just a hint).
- **Rocky's 2-week outlook** (Models tab): the ECMWF ensemble (51 runs, ECMWF open data, CC-BY 4.0)
  and NOAA's GEFS (31 runs) for your place, compared with the 1991-2020 normals: this week and week 2
  warmer or colder than usual, whether the European and American models agree, a 15-day strip with
  the spread of the runs, and storms to watch (with the low on the ECMWF map, and a button to open
  that day on the 2-week map). Rocky says it in plain words, clear that past a week it's a clue, not
  a promise; with AI on, in Rocky's own words. Keyless, via Open-Meteo.
- **Health & sky**: pressure-swing warnings for migraine-sensitive folks, wet-bulb globe temperature
  heat stress, moon phase and sunrise/sunset.
- **Every hazard**: three new dashboard cards and map layers. 📣 **Weather reports** lets signed-in family
  members say what is happening right now (rain, hail with a size, flooding, smoke and more), shown next to
  National Weather Service storm reports from the last 24 hours. Locations are rounded to about half a mile
  and only first names show. 🌊 **Flood & rivers** shows WPC's excessive rainfall outlook for today and
  tomorrow and nearby river gauges with their flood stage and forecast. 🔥 **Wildfires & smoke** lists active
  wildfires nearby, flags any that are upwind, and says when smoke may make the air unhealthy.
  ⛈️ **Storm tracker** follows every storm cell the NEXRAD radars are tracking within 100 miles: how strong
  it is (hail size, rotation, echo tops), which way it is moving and, when one is on course, about when it
  arrives. The map draws each storm's next hour as a dotted track, and a 🌨️ **Rain, snow & ice** layer tints
  where it is raining, snowing, mixing or freezing. Turn on ⛈️ *Storm heading your way* in alerts for a push
  when a strong storm is about an hour out.
- **Hail swaths and rotation tracks**: NOAA's MRMS hail size (MESH) and low-level rotation tracks for the last 24 hours,
  as 🧊 and 🌪️ map layers over the lower 48, and a 🧊 *Hail & rotation* dashboard card that answers "did hail hit here?"
  (the biggest hail within 2 miles, with its size as a coin or ball). Read straight from `mrms.ncep.noaa.gov` (GRIB2,
  no key); needs outbound access to that host.
- **Winter & travel**: a ❄️ *Winter & roads* card with snow in the next 24 and 48 hours, when roads
  could ice over (freezing rain, or wet roads refreezing) and a rough snow day or delay chance for the
  next school morning. A 🚗 *Trip forecast* card shows the weather along a drive at the time you'll be
  at each stretch (routes from OpenStreetMap via OSRM).
- **Easier to see** (⚙️ Settings): larger text, a color-blind friendly radar (red-green), and less
  motion (no animations, the radar loop waits for ▶). A *Skip to the weather* link and live map
  status help keyboard and screen-reader users.
- **NWS alerts** for your exact location, most severe first, with plain-language kid versions. Outside the US the
  same cards, map, push and email alerts use **Environment Canada** (alert polygons from MSC GeoMet) and, across
  Europe, **MeteoAlarm** (matched to your region and county through OpenStreetMap Nominatim). Needs outbound access to
  `api.weather.gc.ca`, `feeds.meteoalarm.org` and `nominatim.openstreetmap.org`.
- **Family safety plan** (🛡️ in the account menu, the Safety plan dashboard card, or the alerts banner):
  a shelter spot for tornadoes, severe thunderstorms, floods and hurricanes, meeting places, emergency
  contacts, an editable Ready.gov-style emergency kit checklist, drill log, and a one-page printout for
  the fridge. Grown-ups (admins) edit it; anyone signed in can tick off the kit. When a tornado, severe
  thunderstorm, flood or hurricane **warning** comes in, a big "where to shelter" pop-up opens on its own
  (once per warning) with your family's spot; in Kid Mode Rocky walks kids through it calmly. Warning push
  notifications say where to shelter, and the plan is cached on each device in case the internet drops.
- **Radar & Cams map**: a smooth, loopable NEXRAD radar animation, alert polygons, and a **full-screen
  radar** (single NEXRAD sites, echo tops, rain totals, HRRR future radar, every active NWS warning
  nationwide with a warnings list, SPC severe outlooks, dark map), plus
  state DOT 511 road cameras pinned where they really are (clustered, with live snapshots).
  A **〰️ Wind flow** layer animates the wind right on the map (streaks drift with the current 10 m wind from
  Open-Meteo, colored calm to gale; with *Less motion* on they hold still).
  A **🌬️ Windy** button opens [Windy](https://www.windy.com) right where you're looking: animated
  wind, gusts, rain, temperature, clouds, pressure, storm energy and waves from ECMWF, GFS or ICON,
  at the ground or up to the jet stream, with a one-line kid explanation of each layer.
- **Kid Zone**: Rocky the raccoon dresses for the weather (raincoat when rain chance is over
  60%, beanie and mittens when it feels below 35°F, shades on sunny high-UV days), a tap-to-pack
  gear checklist, a green/yellow/red recess rating, "Why is this happening?" mini-lessons,
  and a sunset / stargazing countdown. Plus Rocky's daily fact or joke (read aloud), weather
  bingo, a kid forecaster game, dress-Rocky, backyard experiments, camera field trips, a
  seasons photo tracker, badges, and a calm storm-safe mode during warnings.
- **Junior Storm Chaser** (Kid Zone › Storm Chaser): *Chase Day*, where Rocky explains today's Storm Prediction
  Center outlook in kid words (risk level, target states, tornado, hail and wind odds, the storm ingredients and what it
  means at home); *Pick your target*, where kids tap the outlook map before 3 PM Central and are scored that evening
  against real SPC storm reports, with points, chaser ranks and a chase log; *Live chase*, with the Storm Center's trusted storm chaser list, shown only while tornado or severe
  thunderstorm warnings are up and starting muted; and *Storm cards*, collectible cards made from the day's
  real storm reports with rarity, power and a binder. Nine chaser badges go on the badge shelf.
- **Storm picture of the day**: a real tornado or lightning photo every day in the Kid Zone (and as a
  dashboard card), with a kid caption, a fun fact and a 🔊 button so Rocky reads it aloud. Photos
  come from Wikimedia Commons (mostly NOAA / NSSL public domain shots of the sky, never damage or
  people); the photographer and license are pulled live from Commons and shown under every picture,
  and anything not freely licensed is skipped. Kids can flip through the last three weeks in an
  album and earn the *Storm Gazer* badge. Admins can hide any picture for everyone (right on the
  card, or in *Family & settings*) and add their own from Commons. Needs outbound access to
  `commons.wikimedia.org` and `upload.wikimedia.org`.
- **Profiles**: local username sign-in, "Sign in with…" buttons for OpenID Connect providers (Tinyauth, Authelia, Google…), tinyauth SSO headers, and admins can link an SSO identity to a
  username. Saved places, units and Kid Mode follow you between devices.
- **News & Videos**: local and national weather news. Your NWS office's outlook, forecast
  discussion and public statements show up on their own; admins add RSS feeds (local TV, NOAA,
  NASA, with one-click suggestions) and YouTube channels, playlists or single videos in
  *Family & settings*, mark each local or national and kid-safe, reorder, pause, and hide single
  stories. Kid Mode shows only kid-safe sources and skips stories about deaths or injuries.
- **Severe weather alerts on your phone**: tap 🔔 to get a push notification when the NWS issues a
  warning, watch or advisory for your place, even with the app closed. Needs an https address
  (behind your reverse proxy); on iPhone, add Weather Scout to the Home Screen first.
  Each device can also get alerts for up to 4 more places (school, Grandma's) and, with 📍 *Wherever this device is*,
  for where the phone is right now: the app reports its location each time it opens (at most every 15 minutes,
  only when location is already allowed), and a location older than a day is not used. An alert that covers two of
  your places is sent once. Apps can report a location with `POST /api/push/location` and
  `{ endpoint, lat, lon }` (the device's push endpoint).
- **Personal alerts** (in 🔔 alerts, per device): rain or snow starting in the next hour, frost or freeze
  tonight, strong gusts, dangerous heat, snow on the way, the northern lights and a strong storm on the radar heading your way, each with your own
  number (for example gusts at 40 mph or a low at or below 32°F). Each one is sent once, and quiet hours
  hold them from 9 PM to 7 AM (NWS warnings still come through).
- **Offline mode**: the app and the last weather it showed are kept on each device, so Weather Scout
  still opens with "You're offline, showing the weather saved at 2:40 PM" when the internet or the server
  drops. The safety plan and shelter spot keep working. Needs https (or localhost), like push alerts.
- **Best times outside** (dashboard card): the best stretch in the next day and a half for a walk, a bike
  ride, the playground, a kite, a picnic, the pool, snow play or a rainbow hunt, rated Great, OK or Not today.
- **Northern lights** (dashboard card and personal alert): tonight's Kp forecast from NOAA's Space Weather
  Prediction Center against the Kp your place needs (from its geomagnetic latitude, an approximation of
  NOAA's view line), OVATION aurora chances, and tonight's cloud cover.
- **Forecast scorecard** (Models tab and a dashboard card): each model's forecast from the day before
  (Open-Meteo Previous Runs) checked against what really happened over the last 7 days, using the nearest
  NWS observation station in the US. Ranks the models by how far off their highs and lows were, and how
  often they got rain right.
- **Rocky's morning briefing**: a short kid-friendly rundown of the day (temperature, rain chance,
  what to wear, recess, any alerts, plus a fun fact) at the top of the Kid Zone, with a 🔊 button that
  reads it in the Kokoro voice. In 🔔 alerts, tick *Rocky's morning briefing* and pick a time to get it
  as a notification every morning at that place's local time; tapping it opens the briefing ready to
  play. Works without AI; with the AI helper on, *Rocky's own words* lets Rocky retell it.
- **Ask Rocky** (optional, runs on Claude or your own Ollama): a chat that answers weather
  questions using your live forecast and alerts, in kid language as Rocky when Kid Mode is on.
  Rocky also reads the News page: your NWS office's forecast discussion, Hazardous Weather
  Outlook and statements, and the newest stories from your news feeds (only the kid-safe ones in
  Kid Mode), so you can ask "what's in the weather news?" or "what are the forecasters saying?".
  Snap a photo of the sky and it names the cloud and what it means. Turn on web search for
  "why" and news questions (kid-safe science sites only in Kid Mode). See [AI helper](#ai-helper).
- **Connected apps**: a keyed, kid-safe weather summary for Den-Duty boards, Home Assistant or
  scripts ([docs/CONNECT.md](docs/CONNECT.md)).
- **AI assistants:** Claude, ChatGPT, Home Assistant Assist and other MCP clients can ask Weather Scout
  about the weather, alerts, storms, lightning and cameras through its connector at `/mcp`
  ([docs/AI.md](docs/AI.md)).
- **Your own weather station** (Ecowitt, Ambient Weather, Tempest, or anything that speaks the
  Weather Underground protocol) next to the forecast, and **Home Assistant** sensors over MQTT
  with auto-discovery, or its REST API ([docs/HOME-ASSISTANT.md](docs/HOME-ASSISTANT.md)).
- **Webhooks**: a JSON POST to Home Assistant, Node-RED or any URL on new warnings, your own thresholds (frost,
  gusts, heat, rain soon, snow, a storm heading your way) and lightning, each sent once and optionally signed
  ([docs/HOME-ASSISTANT.md](docs/HOME-ASSISTANT.md#webhooks-warnings-your-own-thresholds-lightning)).
- **Across the US** (dashboard card): every state under a severe or flood risk today and tomorrow, the
  most dangerous active warnings (tornado emergencies and PDS warnings first), counts by kind, and
  today's storm reports on a small map.
- **Storm week ahead** (Severe outlook card › Week): SPC days 1 to 8 as a strip with the risk at your
  place each day, the day to watch, and the day 4 to 8 15% and 30% areas on the map.
- **Nice-day score** (dashboard card, kids view and personal alert): each of the next 7 days scored 0 to
  100 and graded A+ to F from feels-like, mugginess, rain, sky, wind, UV and air quality, with the
  reasons a day lost points. Tick *Nice day tomorrow* in 🔔 alerts for an evening heads-up.
- **Space weather** (dashboard card, kids view › Explore): NOAA's radio, radiation and geomagnetic
  storm scales now and for 3 days, the latest and biggest flares, solar wind, Bz and Kp. Kids get *Sun storms*.
- **Season odds** (dashboard card, kids view › Explore): the chance of a white Christmas and the
  typical, earliest and latest first freeze, first snow and last freeze over 30 seasons (NOAA ThreadEx
  via ACIS in the US, ERA5 elsewhere), whether each has happened yet this season, and the next one in
  the forecast.
- **Email alerts** (Family & settings › Email alerts): warning emails for family without the app.
  Pick each person's place and which warnings (tornado, severe, flood, other, watches). Sends through
  your own mail server (SMTP). Each email has a no-sign-in link to change or stop them, plus one-click
  unsubscribe.
- **School closings** (School tomorrow card, kids view and push alert): point it at your district's
  closings page or RSS feed and it reads closed, delayed, early dismissal or virtual-day notices that
  name a day, next to the snow day meter. An admin can also set the status by hand.
- **Science station** (kids view › Explore, and a dashboard card): kids log their rain gauge, new snow, sky cover
  (GLOBE classes, with cloud types) and what is falling (mPING types). Each reading is checked against the weather
  model on the spot ("Your gauge caught 0.42 in; the model figured 0.38 in. That's a match!") and comes with the real
  science program that takes it (CoCoRaHS, NOAA mPING or NASA GLOBE Observer), a copy-ready line and a link. Readings are
  saved for a year, the family sees everyone's this week (first names, places rounded to about half a mile), and six
  science badges go on the shelf. Needs sign-in.
- **Storm replay** (Learn & Explore › Storm replay, and kids view › Storm Chaser): archived national radar from the
  Iowa Environmental Mesonet (every 5 minutes since 1995) played back with Rocky's narration: ten famous storms (the
  2020 Iowa and 2012 derechos, the 2016 blizzard, Buffalo lake-effect snow, Harvey, Ian, and for grown-ups Moore,
  El Reno, the 2011 Super Outbreak and the December 2021 tornadoes), the wettest stretch at your place this week, or any
  day you pick. Kids see only the storms told as science, with read-along and two badges.
- **Week in review** (dashboard card, a Sunday-evening push in 🔔 alerts, and an email kind in *Email alerts*): last
  week's warmest, coldest, rain, snow and wind, what each family member did (badges, journal pages, science readings,
  weather reports; signed in only) and a look at next week with the best day.
- **Garden & frost** (dashboard card): frost or freeze the next three nights, what the soil is warm enough to plant
  (6 cm soil temperature against common seed rules of thumb), whether to water this week, and where the season stands
  against your usual last spring and first fall freeze (from Season odds), with when to start seeds indoors.
- **Advanced radar** (full-screen radar › one radar site): super-resolution reflectivity plus base velocity,
  storm-relative velocity, correlation coefficient, differential reflectivity and specific differential phase,
  each looping through the last hour, with a *What am I seeing?* guide (couplets, debris signatures, hail cores).
- **Detailed forecast** (dashboard card): the National Weather Service forecast in words, day and night.
- **Forecast odds** (dashboard card): the chance of rain, a soaking, snow, a freeze or strong gusts each day, counted
  from 82 ensemble forecast runs.
- **Air sensors & smoke** (dashboard card): real readings from EPA AirNow monitors and PurpleAir sensors near you
  (optional `AIRNOW_API_KEY` and `PURPLEAIR_API_KEY`, or enter the keys in *Family & settings*).
- **Allergies & breathing** (dashboard card): tree, grass and weed pollen, PM2.5, PM10 and ozone, and an asthma outlook.
- **Backyard forecast** (dashboard card): the next 48 hours tuned to your own weather station's readings.
- **Marine & beach** (dashboard card): waves, water temperature, rip currents and the NWS marine forecast and hazards.
- **Drought & El Niño** (dashboard card): the US Drought Monitor level where you are, El Niño and La Niña status with
  weekly ocean temperature bars, and what it means for your winter.
- **Español**: pick Spanish in ⚙️ Settings › Language. Menus, cards, weather words, dates and the classroom board are
  translated (forecasts written by the National Weather Service stay in English).
- **Classroom board** (`#classroom`): a big-screen view for a class projector with a big clock, current conditions, a
  recess light, what to wear, alerts, a question of the day and a shared class weather log.
- **Data feeds** (⚙️ Settings): which weather services Weather Scout uses are answering right now.
- Installable as a phone/desktop app (PWA manifest with Rocky app icons), light and dark themes.
- A Christmas look all December: Rocky in a Santa hat, holiday sweater and candy cane, twinkling lights and snow (Rocky's Christmas by day, Christmas Eve at night). It comes on for "Match my device" and "Let Rocky pick" and can be switched off in Settings → Colors; the Android widget turns red and green too.

See [docs/ROADMAP.md](docs/ROADMAP.md) for everything else on the board and when it lands,
and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how it fits together.

## Documentation

| Guide | What's in it |
| --- | --- |
| [User guide](docs/USER-GUIDE.md) | Every tab, the kids view, dashboard cards and settings, with screenshots |
| [Signing in](docs/AUTH.md) | Passwords, "Sign in with…" (OpenID Connect) and forward-auth headers |
| [Apps](docs/APPS.md) | The Android app and widget, the Windows 11 widget and the watch view |
| [TV channel](docs/CHANNEL.md) | The live, TV-style forecast channel and IPTV playlists |
| [Home Assistant](docs/HOME-ASSISTANT.md) | Weather stations, MQTT, the REST API and webhooks |
| [Connected apps](docs/CONNECT.md) | The keyed weather summary for Den-Duty boards and scripts |
| [Architecture](docs/ARCHITECTURE.md) and [Roadmap](docs/ROADMAP.md) | How it fits together and what's next |

## Run it

### Docker Compose

```bash
cp .env.example .env      # optional: sign-in settings; everything else can be set in the app
docker compose up -d      # http://localhost:8080
```

### Unraid

1. Copy `unraid/weather-scout.xml` to `/boot/config/plugins/dockerMan/templates-user/` on the
   flash drive.
2. *Docker > Add Container*, pick **weather-scout** and apply. The template only asks for the
   port, the app data folder (`/mnt/user/appdata/weather-scout`) and sign-in. Everything else is set
   in the app (see [Settings](#settings)).

The image is built and published to `ghcr.io/spacegoose02/weather-scout` by GitHub Actions
(amd64 and arm64). Every push to `main` updates `:latest`; a release tag such as `v0.1.0`
also publishes `:0.1.0` and `:0.1`, so you can pin a version in Unraid instead of following `latest`.

### First visit

If you didn't set `ADMIN_USERNAME`/`ADMIN_PASSWORD`, the first visit asks you to create the
admin account. Admins manage people, SSO links, settings and camera feed health under
👤 → **Family & settings**.

### Settings

Sign in as an admin and open 👤 → **Family & settings**. Two panels cover everything that used to be a
container variable:

- **AI helper & Rocky's voice**: Claude or Ollama, models, daily limit, web search, Kokoro voice, speed
  and fallback, with *Test connection* and *Preview voice*.
- **App settings**: home place and units (with a place search), NWS contact, road camera keys, Windy key,
  weather stations (upload token, names, Ambient, Tempest), Home Assistant (MQTT and REST), push alerts,
  the SSO sign-out link and the Android app fingerprint. Camera keys, Ambient, Tempest, MQTT and Home
  Assistant each have a *Test* button.

Saved settings are kept in the database in `/data`, take effect right away (no restart), and win over
environment variables, which become the defaults. Keys are write-only: after saving, the page only shows
the last 4 characters. Each field says whether its value is *saved here*, *from Unraid template* (an
environment variable) or the *default*, and *use template value* goes back to the environment variable.

A few settings stay in the container on purpose, because they are needed before the app can start or
decide who can reach this page at all:

| Setting | Why it stays in the container |
| --- | --- |
| Port, `/data` path (`DATA_DIR`) | Needed before the app starts and finds its database |
| `ADMIN_USERNAME`, `ADMIN_PASSWORD` | Create the first admin, before anyone can sign in |
| `AUTH_REQUIRED`, `AUTH_TRUST_PROXY_HEADERS`, `AUTH_PROXY_*_HEADER`, `AUTH_AUTO_CREATE_SSO_USERS`, `SECURE_COOKIES`, `SESSION_SECRET`, `SESSION_DAYS`, `TRUST_PROXY` | Decide who can sign in and depend on your reverse proxy. A wrong value saved in the app could lock everyone out (or let anyone in) with no way back except the container settings |
| `VAPID_*` | Generated on first start and kept in `/data`; changing them breaks every push subscription |
| `CAMERA_FEEDS_JSON`, `CAMERAS_FILE`, `IP_LOCATION` | Advanced; custom feeds live in `/data/cameras.json` |

Every other variable in this README still works (handy for Docker Compose); a value saved in the app
simply wins over it. Existing Unraid installs keep their variables as defaults.

### Backups

Everything the family makes (people, journals, Seasons photos, badges, dashboards, settings) is in one
SQLite file in `/data`. Weather Scout saves a copy of it every day into `/data/backups` and keeps the
newest 7; **Family & settings › Backups** can save one now, download one, and restore from a saved backup
or an uploaded file (a backup of the current data is saved first, so a restore can be undone). Each person
can also download their own journal, photos and badges as a .zip from ⚙️ Settings.

| Variable | Default | |
| --- | --- | --- |
| `BACKUP_KEEP` | `7` | Daily backups to keep. `0` turns the daily backup off (Back up now still works) |
| `BACKUP_DIR` | `/data/backups` | Put backups on another disk or share, e.g. `/backups` mapped to `/mnt/user/backups/weather-scout` |

### HTTPS (for "Use my location" and phone alerts)

Browsers only share GPS location, and only allow push notifications, on **https://** pages
(or `localhost`). On plain `http://<unraid-ip>:8080` the 🎯 button explains this and offers an
approximate location from your internet connection instead (set `IP_LOCATION=false` to turn
that off). Searching a city or ZIP always works.

To get https on Unraid, put Weather Scout behind a reverse proxy, for example:

- **Nginx Proxy Manager** or **SWAG** (Community Apps): point a hostname such as
  `weather.example.com` at `http://<unraid-ip>:8080` and request a Let's Encrypt certificate.
  Turn on websockets support. If you use tinyauth, add it here.
- **Tailscale**: `tailscale serve --bg 8080` on the Unraid host gives an
  `https://<host>.<tailnet>.ts.net` address that works on every device in your tailnet, with
  nothing exposed to the internet.
- **Cloudflare Tunnel** (`cloudflared`): a public https hostname without opening ports.

Behind https, also set `SECURE_COOKIES=true`.

### Android app and Windows 11 widget

Once you have https, the **Android app** (an APK attached to each GitHub release) opens your
server full screen: it asks for your address the first time, so one APK works for everyone who
hosts Weather Scout. It comes with a **home-screen widget** (temperature, rain in the next 2 hours, alerts).
Windows 11 can show a **Weather Scout today** card on the Widgets board, and **`/watch.html`**
is a big-type view for watches and other tiny screens.
Setup, signing keys and install steps are in [docs/APPS.md](docs/APPS.md).

### Weather Scout Channel (live TV)

**`/channel`** (or the 📺 TV button) plays a looping, TV-style local forecast with fifteen themes (Retro 90s,
Rocky Kids, Night, Synthwave, Amber Terminal, Deep Ocean, Snow Day, Sunrise, Blue Skies 90s, Clear Day 2000s,
Teletext, VHS Tape, Groovy 70s, Arcade, Rocky's Christmas): current conditions, alerts, local radar with storm tracks and
lightning (an old-school gray county map on the retro themes), future radar, latest observations, the
next 12 hours, the forecaster's words, regional maps, five days, a travel forecast, the almanac, climate
records, the SPC severe outlook and Rocky's Corner, with a crawl along the bottom. Pick the segments with
checkboxes, and play your own internet radio under it. Leave it on a spare screen, or
add `/channel/playlist.m3u` and `/channel/guide.xml` to BingeBandit (Server → Live TV), Jellyfin or
any IPTV app to get one live channel per theme with a guide. Streams start when someone tunes in and
stop when nobody is watching. Details, music and settings: [docs/CHANNEL.md](docs/CHANNEL.md).

## Keys and private data

Nothing secret lives in this repository.

- Settings and keys come from *Family & settings* (stored in the database in `/data`) or environment
  variables (`.env`, git-ignored, or the Unraid template). Saved keys are never sent back to the browser.
- Camera feeds are defined in `/data/cameras.json` and refer to keys by variable name
  (`"keyEnv": "NY511_API_KEY"`), so the file itself is safe to share.
- The browser never sees upstream URLs or keys: camera snapshots are proxied through the server,
  and only for cameras in your configured feeds.
- The database, session secret and camera config live in the `/data` volume.

## Camera feeds

**Virginia, South Carolina, Maryland, Kentucky and Delaware work out of the box. North Carolina, New York,
Georgia and Ohio switch on with a free key.** With no config, Weather Scout loads these camera feeds:

| State | Source | What you get |
| --- | --- | --- |
| Virginia | 511 Virginia (VDOT) | Snapshots + live HLS video |
| South Carolina | 511 South Carolina (SCDOT) | Snapshots + live HLS video |
| Maryland | MD iMAP / CHART | Live video player |
| Kentucky | KYTC GIS | Snapshots (refresh every 30 s) |
| Delaware | DelDOT on Delaware FirstMap | Live HLS video |
| North Carolina | DriveNC | Snapshots, with `NC_DRIVENC_API_KEY` |
| New York | 511NY | Snapshots (some live video), with `NY511_API_KEY` |
| Georgia | 511GA | Snapshots, with `GA511_API_KEY` |
| Ohio | OHGO | Snapshots, with `OHGO_API_KEY` |

### Getting the free camera keys

Each key takes a few minutes and costs nothing. Keys stay on your server; they are never sent to the browser.

| Setting | Steps |
| --- | --- |
| `NC_DRIVENC_API_KEY` | Create an account at [drivenc.gov](https://www.drivenc.gov), sign in, then request a key on the [developer page](https://www.drivenc.gov/developers/doc). |
| `NY511_API_KEY` | Create an account at [511ny.org](https://511ny.org), then request a key on the [developer page](https://511ny.org/developers/doc). |
| `GA511_API_KEY` | Create an account at [511ga.org](https://511ga.org), then request a key on the [developer page](https://511ga.org/developers/doc). |
| `OHGO_API_KEY` | [Register with OHGO](https://publicapi.ohgo.com/docs/registration); the key arrives by email. |

Paste the key under **Family & settings → App settings → Road cameras**, press *Test*, then *Save
app settings*. The state switches on right away, no restart. (Setting the variable in `.env` or the
container also works.) *Family & settings* then shows the state with its camera count; until then it
lists the state as needing a key, with a link to get one.

Not built in yet: West Virginia (WV511) and Tennessee (SmartWay) have no public camera feed we could
find (SmartWay's camera list sits behind its own website), and Pennsylvania (511PA) gives feeds only
after a [data-feed request to PennDOT](https://www.pa.gov/services/penndot/request-access-to-transportation-related-data-feeds.html).
Once you have access, add them to `cameras.json`.

Set *Built-in camera feeds* (`CAMERAS_DEFAULT_FEEDS`) to `false` to turn them off, or to a list such as `va,md,nc` to pick states.

To add other states or your own cameras, copy
[`server/cameras.example.json`](server/cameras.example.json) to `/data/cameras.json` and enable
the feeds you want (a cameras.json replaces the built-in list, so copy in the entries you want to keep). Supported types:

| type | for | key |
| --- | --- | --- |
| `ibi511` | States on the IBI/Castle Rock 511 developer API (511NY, 511GA, 511WI, 511AZ, Idaho, Alaska…) | free developer key from that state's 511 site |
| `geojson` | Any GeoJSON point layer with a snapshot (`image`), HLS (`video`) or player page (`embed`) property, such as 511 Virginia. Map property names with `fields`. |
| `arcgis` | An ArcGIS MapServer/FeatureServer layer URL (paged automatically), such as Maryland and Kentucky. Same `fields` mapping. | optional, sent as a query param (`keyParam`) or header (`keyHeader`) |
| `ohgo` | Ohio's OHGO public API | `keyEnv` |
| `static` | Your own cameras (porch cam, sky cam) | none |

Feed health (camera counts and errors) shows under *Family & settings*.

## AI helper

The **Ask Rocky** tab appears once the server has either
an Anthropic API key (Claude) or the address of an Ollama server (models you run yourself).
Without either, the tab is simply hidden and everything else works as before.

**Easiest:** sign in as an admin, open 👤 → *Family & settings* → *AI helper & Rocky's voice*, fill in
a Claude key or an Ollama address, press *Test connection*, then *Save*. It takes effect right away,
no restart. Values saved there are kept in the data folder (`/data`), win over the environment
variables below, and keys are never shown again (only their last 4 characters). *Use template
value* next to a field goes back to the environment variable.

- **Claude**: create a key at [console.anthropic.com](https://console.anthropic.com/) (pay as you
  go) and paste it in *Family & settings* (or set `ANTHROPIC_API_KEY`).
- **Ollama**: enter its address in *Family & settings* (or `OLLAMA_URL`), e.g. `http://192.168.1.20:11434`, and pull a model that can see
  photos, e.g. `ollama pull gemma3`. Free and private, but answers are slower and less accurate
  than Claude on most home hardware.

| Setting | Default | What |
| --- | --- | --- |
| `AI_PROVIDER` | (blank) | `anthropic`, `ollama` or `off`. Blank picks whichever is set up, Claude first |
| `ANTHROPIC_API_KEY` | (blank) | Claude key. Stays on the server, never sent to the browser |
| `AI_MODEL` | `claude-opus-5-5` | Any Claude model id, e.g. `claude-sonnet-5-5` or `claude-haiku-5-5` for lower cost |
| `OLLAMA_URL` | (blank) | Your Ollama server, reachable from the Weather Scout container |
| `OLLAMA_MODEL` | `gemma3` | Chat model. Must be pulled on the Ollama server |
| `OLLAMA_VISION_MODEL` | same as `OLLAMA_MODEL` | Model for cloud photos, if your chat model can't see images (e.g. `qwen2.5vl`, `llama3.2-vision`) |
| `OLLAMA_API_KEY` | (blank) | Free key from [ollama.com](https://ollama.com/settings/keys). Only needed for *Search the web* with Ollama |
| `AI_WEB_SEARCH` | `true` | Lets people tick *Search the web*. In Kid Mode searches only read NOAA, NWS, NASA, USGS and similar science sites |
| `AI_DAILY_LIMIT` | `40` | Questions and photos per person (or per device for guests) per day. `0` = no limit |

With Ollama, *Search the web* looks the question up with Ollama's web search first and hands the
results to your local model, since most local models can't search on their own. Without an
`OLLAMA_API_KEY` the search box is hidden.

Each question sends the model your place's current conditions, the next 12 hours, the week
ahead, air quality and active NWS alerts, so answers are about *your* weather. Cloud photos
are shrunk in the browser to a few hundred KB, are not saved, and only go to the model. Web search
is billed by Anthropic per search on top of tokens.

## Read-aloud voice (Kokoro)

Rocky reads facts, storm steps, experiments and Ask Rocky answers aloud. By default that uses the
device's built-in voice, which often sounds robotic. For a natural voice, run
[Kokoro-FastAPI](https://github.com/remsky/Kokoro-FastAPI) (a small open text-to-speech model; on
Unraid, add the `ghcr.io/remsky/kokoro-fastapi-cpu` container, port 8880) and either fill in
*Family & settings* → *Rocky's read-aloud voice* (pick the voice, speed and press *Preview voice*)
or set:

| Setting | Default | What |
| --- | --- | --- |
| `KOKORO_URL` | (blank) | e.g. `http://192.168.1.20:8880`. Blank = device voice |
| `KOKORO_VOICE` | `af_heart` | Rocky's default voice. Kids can pick another under 🗣️ *Voice* in the Kid Zone or Ask tab |
| `KOKORO_SPEED` | `1` | 0.5 to 2 |
| `KOKORO_FALLBACK` | `browser` | When Kokoro can't answer: `browser` reads with the device's own voice, `off` stays quiet |

Speech goes through the Weather Scout server (and is cached), so phones never talk to Kokoro
directly. If Kokoro is down, read-aloud quietly falls back to the device voice (unless
`KOKORO_FALLBACK=off`).

## Windy maps

The 🌬️ *Windy* button on the Radar & Cams map works with no setup: it opens the free Windy embed.
For the full Windy map (smoother layer switching, no embed limits), get a **Map Forecast API** key at
[api.windy.com/keys](https://api.windy.com/keys), set its allowed domain to your Weather Scout address,
and paste it under *Family & settings → App settings → Windy maps* (or set `WINDY_MAP_KEY`). Windy map keys are browser keys, so the key
is sent to the browser inside the Windy map page; it is never in the repository or `/api/config`, and
the page needs sign-in when `AUTH_REQUIRED=true`. Which models and layers show depends on your key's plan.

### Windy webcams

Windy also runs a big library of public webcams (beaches, mountains, towns, airports). To show them on the
Radar & Cams map, make a **Webcams API** key at [api.windy.com/keys](https://api.windy.com/keys) (a different
key from the Map Forecast one; the free plan is fine), paste it under *Family & settings → App settings →
Windy maps & webcams*, and press *Test Webcams key*. Then:

- *Layers → Cameras → Windy webcams* switches the 🌄 pins on or off (next to the state road cameras).
- *🌄 Webcams near me* on the map opens the closest webcams to the place you're looking at, with a big
  picture and today's timelapse.

Without a key the layer and the button stay hidden. The key stays on the server: it is never sent to the
browser, put in the repository or the Unraid template. Windy's picture links expire (10 minutes on the free
plan), so Weather Scout only keeps the webcam list for 5 minutes, lets the browser load pictures straight from
Windy (it never downloads or stores them), and credits every webcam to Windy.com with a link to its page.

### Live storm chasers

*Learn → Live chasers* (or `#chasers`) shows storm chasers who are streaming live on YouTube, and the
Storm Center moves them to its top while someone is live. Whenever a chaser is live, grown-ups see a
slim *LIVE* strip under the tabs with a one-tap *Watch* button, and a small pop-up appears when
they're live while severe warnings or watches are active near you. Each person picks
*When storms are near me* (default), *Whenever storm chasers are live*, or *Never* (no pop-up and no
strip) under the list.
With no setup, Weather Scout checks a trusted list of chaser channels (Ryan Hall Y'all, Reed Timmer,
Pecos Hank, Max Velocity, Live Storms Media, Vince Waelti) through their public live pages. Admins
can change the list, and add an optional YouTube Data API v3 key, in *Family & settings*: the key adds
viewer counts and, for grown-ups, a YouTube search for other live chasers (about 7,200 of the free
10,000 daily quota units at most). Kid Mode only ever shows the trusted list.

## Live lightning

The Radar & Cams map has a **⚡ Lightning** layer (normal and full screen) with every strike from the last
30 minutes, fading from white-hot to red as it ages. Under *🔔 Alerts* you pick a distance (5 to 50 miles):
the app shows a banner when lightning strikes inside it, with the 30-30 rule countdown ("stay inside until
30 minutes after the last strike"), and each device can also get a push notification plus an all-clear.
Kid Mode adds Rocky's **Count to 30** thunder timer.

- **NOAA GOES satellite lightning (GLM)** is on by default: free, no key, the whole Americas, about a minute
  behind, located to roughly 8 km. The server only downloads it (about 1 MB a minute) while someone has the
  map or banner open, or a device has lightning push alerts on.
- **Blitzortung.org ground sensors** are optional: strikes within seconds, located to a few hundred meters.
  Their data is free for **private, non-commercial use only** and is credited on the map, so it stays off
  until an admin turns it on for a personal home server. Please consider
  [hosting a sensor](https://www.blitzortung.org/en/cover_your_area.php) if you use it.

Admins change both, and pick GOES-East or GOES-West, in *Family & settings → ⚡ Live lightning*. The same
names also work as environment variables (`LIGHTNING_GLM`, `LIGHTNING_GLM_SATELLITE`,
`LIGHTNING_BACKFILL_MIN`, `BLITZORTUNG_ENABLED`), but saved settings win.

## Data sources

| Data | Source | Key |
| --- | --- | --- |
| Forecast, current, hourly, 10-day, nowcast | [Open-Meteo](https://open-meteo.com/) best-match blend (HRRR, GFS, ECMWF, ICON, …) | none |
| Hurricanes | [National Hurricane Center](https://www.nhc.noaa.gov/) active storms, cones and tracks | none |
| Buoys and tides | NOAA [NDBC](https://www.ndbc.noaa.gov/) and [Tides & Currents](https://tidesandcurrents.noaa.gov/) | none |
| Model comparison and ensembles | Open-Meteo per-model forecasts and [ensemble API](https://open-meteo.com/en/docs/ensemble-api) | none |
| Air quality (US AQI, PM2.5, PM10, ozone) | Open-Meteo Air Quality (CAMS) | none |
| Pollen | Open-Meteo (CAMS) in Europe; [Google Pollen API](https://developers.google.com/maps/documentation/pollen) for the US and elsewhere | none in Europe; optional `GOOGLE_POLLEN_API_KEY` (set it in Family & settings) |
| Watches, warnings, advisories | [api.weather.gov](https://www.weather.gov/documentation/services-web-api) | none, but set `NWS_USER_AGENT` |
| Radar outside the US (Canada, Mexico) | [RainViewer](https://www.rainviewer.com/api.html) free tiles (Environment Canada, CONAGUA/SMN), zoom 7 max, personal/educational use | none; `WORLD_RADAR=off` hides it |
| Satellite | NASA [GIBS](https://earthdata.nasa.gov/gibs) GOES-East infrared | none |
| Aurora and space weather (Kp, OVATION, storm scales, flares, solar wind) | NOAA [Space Weather Prediction Center](https://www.swpc.noaa.gov/) | none |
| Forecast scorecard | Open-Meteo [Previous Runs API](https://open-meteo.com/en/docs/previous-runs-api), NWS station observations | none |
| Storm reports | NWS local storm reports via [Iowa Environmental Mesonet](https://mesonet.agron.iastate.edu/request/gis/lsrs.phtml) | none |
| River gauges and flood stage | NOAA [National Water Prediction Service](https://water.noaa.gov/) | none |
| Excessive rainfall outlook | NOAA [Weather Prediction Center](https://www.wpc.ncep.noaa.gov/qpf/excessive_rainfall_outlook_ero.php) | none |
| Storm cell tracks | NEXRAD storm tracking (SCIT) via [Iowa Environmental Mesonet](https://mesonet.agron.iastate.edu/) | none |
| Rain / snow / mix / ice layer | Open-Meteo current weather on a grid (HRRR blend in the US) | none |
| Driving routes (trip forecast) | [OSRM](https://project-osrm.org/) demo server, OpenStreetMap data (light use) | none |
| Wildfires | [NIFC WFIGS](https://data-nifc.opendata.arcgis.com/) current incident locations | none |
| Severe outlooks (days 1 to 8) and storm reports | NOAA [Storm Prediction Center](https://www.spc.noaa.gov/) | none |
| Season odds (first freeze, first snow, white Christmas) | NOAA ThreadEx stations via [ACIS](https://www.rcc-acis.org/), else Open-Meteo ERA5 | none |
| Email alerts | Your own mail server (SMTP) | `SMTP_HOST` and friends, set in Family & settings |
| School closings | Your district's own closings page or RSS feed | none; set `SCHOOL_STATUS_URL` in Family & settings |
| Lightning | NOAA [GOES GLM](https://registry.opendata.aws/noaa-goes/) on AWS Open Data; optional [Blitzortung.org](https://www.blitzortung.org/) (private, non-commercial use) | none |
| Radar loop | NEXRAD composite tiles from [Iowa Environmental Mesonet](https://mesonet.agron.iastate.edu/) | none |
| Map | OpenStreetMap | none |
| Wind and model maps | [Windy](https://www.windy.com) embed, or the Map Forecast API | none for the embed, optional `WINDY_MAP_KEY` |
| Cameras | VA, SC, MD, KY and DE public feeds; NC, NY, GA and OH with free keys; plus any state 511 feed you add | none for VA, SC, MD, KY, DE |
| Webcams (optional) | [Windy Webcams API](https://api.windy.com/webcams) | a free Windy Webcams key, set in Family & settings |
| Ask Rocky, cloud photos, web search (optional) | [Claude](https://www.anthropic.com/claude) via the Anthropic API, or your own [Ollama](https://ollama.com/) | `ANTHROPIC_API_KEY`, or `OLLAMA_URL` |
| Live storm chasers | YouTube live streams from a trusted chaser list, plus YouTube search with a key | none; optional `YOUTUBE_API_KEY` (set it in Family & settings) |
| Read-aloud voice (optional) | Your own [Kokoro-FastAPI](https://github.com/remsky/Kokoro-FastAPI) | none |

Open-Meteo's free tier is for non-commercial use, which fits a family server. All upstream
responses are cached on the server (forecast 10 min, alerts 2 min, cameras 15 min) so a house
full of devices only costs one request.

## Develop

```bash
npm install
npm run dev --workspace server   # API on :8080
npm run dev --workspace web      # UI on :5173, proxies /api
npm test                         # server (node:test) + web (vitest)
```

Node 22.13+ is required (uses the built-in `node:sqlite`).

## Brand

Rocky's master art is [`docs/brand/rocky-master.png`](docs/brand/rocky-master.png). Every app icon,
favicon and in-app Rocky image is generated from it:

```bash
python3 scripts/make-brand-assets.py   # needs Pillow
```

See [docs/brand/README.md](docs/brand/README.md) for which file is used where.
