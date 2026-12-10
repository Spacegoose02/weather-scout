# Roadmap

Every card from the planning board, grouped into phases. Phase 1 is this first release.

## Phase 1: MVP (this release)

| Board card | Status |
| --- | --- |
| Create new weather app | ✅ |
| Containerized by Docker | ✅ Multi-stage image, healthcheck, compose file, amd64 + arm64 CI build |
| Unraid setup | ✅ `unraid/weather-scout.xml` template |
| Kid friendly | ✅ Kid Mode toggle and Kid Zone tab |
| Keep private information out of release | ✅ Keys in env only, `.env`/`data/` git-ignored, keys never sent to the browser |
| APIs and keys are server wide | ✅ One set of env vars for the whole server |
| Profiles/users for customization | ✅ Saved places, units, Kid Mode per user |
| SSO tinyauth sign in, username sign in | ✅ Both, usable together |
| Admin can link SSO and username | ✅ Family & settings |
| 7 to 10-day extended forecast, weekly forecast | ✅ 10-day |
| Current / feels like temp | ✅ |
| Hyperlocal minute-by-minute rain forecast | ✅ 15-minute nowcast for 2 hours (Open-Meteo), with a "Next 2 hours" bar chart (light, moderate or heavy, rain or snow). True 1-minute needs a paid source, see Phase 3 |
| Scannable hourly timeline (24-48 h) | ✅ 48-hour chart with scrubber |
| Fast-loading Doppler radar map, loopable | ✅ 55-minute NEXRAD loop, plus an infrared satellite layer (NASA GIBS, GOES-East). Precipitation type and storm tracks in Phase 2 |
| Pull alerts from NWS by local area | ✅ |
| Air Quality Index & UV | ✅ US AQI, PM2.5, PM10, ozone, UV |
| Wind data, temperature tracking | ✅ Current + hourly + daily, and a Wind card with a compass, gusts and a 24-hour wind and gust chart |
| Pull up Virginia VDOT 511 cam feeds by map / state cameras / cameras on the map where they belong | ✅ Virginia, South Carolina, Maryland, Kentucky and Delaware built in (public feeds, no keys); North Carolina, New York, Georgia and Ohio with free keys; other states plug in via cameras.json. WV, TN and DC: no documented public feed found yet; PA needs a PennDOT data-feed request |
| Kid Mode: gear checklist | ✅ |
| Kid Mode: playground / recess rating | ✅ |
| Kid Mode: golden hour / stargazing timers | ✅ Sunset countdown + tonight's cloud cover, plus Moon phase (Phase 2). Planets in Phase 2 |
| Interactive raccoon avatar that dresses for the weather | ✅ Rocky (new brand art, also the app icon) with rule-based outfits drawn on top. AI personality in Phase 3 |
| "Why is this happening?" micro-lessons | ✅ Rule-based cards for fog, thunder, rain, snow, pressure, humidity, wind, UV, wind chill, alerts |
| Dew point | ✅ With comfort words |
| Barometric pressure tracking | ✅ 3-hour trend. Migraine alerts in Phase 2 |

## Kid Zone games and learning

Eight kid features added after the MVP. They live in the Kid Zone under Today, Play, Explore and Badges. Signed-in kids keep their progress on the server; guests keep it in the browser.

| Feature | Status |
| --- | --- |
| Weather bingo: a daily card of things to spot (puddle, contrail, windy flag…) | ✅ New 3x3 card every day, picked to match the weather (puddles on rainy days, frost on cold ones). Badges for a line and for a full card |
| Kid forecaster: guess tomorrow's high and rain, earn points when the real weather comes in | ✅ Scored against Open-Meteo's measured weather for that day: up to 3 points for the high, 2 for rain |
| Rocky's daily fact: one fact or joke each morning, with read-aloud | ✅ 50 facts and jokes, read aloud with the browser's voice. Read-aloud also on Rocky's bubble, storm steps and experiments |
| Backyard experiments tied to badges (rain gauge, pinecone hygrometer, paper wind vane…) | ✅ Six experiments, each with its own badge, "Good today!" tips from the forecast and live readings to compare |
| Camera field trips: guided tours of the road cameras | ✅ Seven missions (raining now, snowiest, foggy, sunny, coldest, warmest, windiest) using live weather at up to 30 nearby cameras, with a passport to stamp. Needs camera feeds switched on |
| Storm-safe mode: calm steps during a warning, "where to go" checklist, no scary wording | ✅ Turns on for warnings and thunder. Tap-off steps, family safe spot, breathing helper, practice drill on calm days |
| What to wear: dress Rocky, then he says if it fits the forecast | ✅ Stars and tips from the same outfit rules Rocky uses |
| Seasons tracker: photos of the same tree or yard through the year | ✅ Named spots, side-by-side compare, season chips and a Four Seasons badge. Needs sign-in so photos are saved |

## Phase 2: Learning, notifications, richer maps

| Board card | Plan |
| --- | --- |
| Severe weather push notifications (watches, warnings, lightning, high wind) | ✅ Web Push per device: pick a place and warnings / watches / advisories (high wind is an NWS warning). Lightning alerts: "lightning within X miles" push plus a 30-minute all-clear |
| Daily observation journal | ✅ Weather journal card: sky stickers, your own high/low and rain-gauge reading, a note, a snapshot of the forecast to compare with, earlier pages and a day streak. One page per person per day, saved on the server |
| Badges & achievements | 🚧 19 Kid Zone badges are in (bingo, forecaster, experiments, field trips, storm drill, seasons). Still to come: first frost, thunderstorm spotted, double rainbow, journal streaks |
| Learning section for kids and adults | Lesson library; same lessons at two reading levels |
| Storm center: tornadoes, wildfires, hurricanes | Explainers + live data where it exists |
| Learn about clouds, droughts, El Niño, ocean | Lessons; US Drought Monitor and NOAA ENSO status feeds |
| Hurricane tracker | ✅ Active NHC storms with forecast cones, tracks and advisories on the map, and a Hurricane tracker card on Today when a storm is within 2,000 miles |
| Ocean data | ✅ NOAA NDBC buoys on the map (waves, water temperature, wind) and a Tides card with the next highs and lows from the nearest CO-OPS station within 60 miles |
| Live lightning | ✅ ⚡ Lightning layer on the Radar & Cams map (normal and full screen) from NOAA GOES GLM, plus optional Blitzortung.org ground sensors; strikes fade over 30 minutes. On-screen and push "lightning within X miles" alerts with the 30-30 rule countdown and an all-clear, and Rocky's Count to 30 thunder timer in Kid Mode |
| Radar precipitation type and storm cell tracks | 🚧 Full-screen radar adds single-site NEXRAD (super-res), echo tops, MRMS 1 h / 24 h rain, HRRR future radar, nationwide warning polygons and SPC Day 1-3 outlooks. Rain/snow/mix and storm tracks still to come |
| Local and national weather news, RSS feeds | ✅ News & Videos tab with Local / National / Videos filters. Your NWS office's Hazardous Weather Outlook, forecast discussion and public statements appear automatically; admin-managed RSS/Atom feeds are marked local or national, with one-click free NOAA and NASA sources. Kid Mode shows only kid-safe feeds and skips stories about deaths or injuries |
| YouTube weather gurus | ✅ Admin-curated channels, playlists and pinned single videos (paste a link or @handle); they play in the app via youtube-nocookie |
| Admin can edit news and YouTube lists | ✅ Family & settings: rename, local/national, kid-safe, pause, reorder, remove, and hide single stories or videos for everyone |
| Health: barometric pressure warnings | ✅ Health & sky card flags 4+ hPa (watch) and 6+ hPa (big swing) changes within 6 hours. Push alerts come with notifications |
| Health: pollen & particulates | 🚧 Air & UV card on Today: AQI per pollutant (PM2.5, PM10, ozone, NO₂) and the main pollutant, a 48-hour AQI and UV strip and a sunscreen window. Pollen shows where Open-Meteo has it (Europe); a US source still needs a key (Google Pollen API, Tomorrow.io) |
| Health: wet-bulb globe temperature | ✅ Shade WBGT now and 24-hour peak, with heat-stress flag advice. Full-sun WBGT needs solar radiation, later |
| Golden hour: planets and Moon | ✅ Moon phase, % lit and next full/new Moon (`server/src/sky.js`), plus a Stargazing tonight card (`server/src/stars.js`, astronomy-engine): when it gets dark, Mercury to Saturn with where to look and when, brightness and constellation, moonrise and moonset, and a clear/cloudy verdict from tonight's cloud forecast |
| Custom dashboards (pin, hide, rearrange widgets) | ✅ Today is now a dashboard of 17 cards (forecast, radar, cameras, alerts, tides, why-lessons, Rocky, Den-Duty board, journal, stargazing…). Signed-in people add, hide, drag to reorder and resize (S/M/L) cards, saved per user on the server. Guests see a sensible default, and an admin can make their layout the guest default |
| Android APK | ✅ Trusted Web Activity in `android/`, built by the *Android app* GitHub Actions workflow (run it or publish a release). One APK for every server: it asks for the address on first launch. Full screen once its fingerprint is in `shared/android-app.js` (or `ANDROID_CERT_SHA256`). See docs/APPS.md |
| Windows 11 widget | ✅ "Weather Scout today" Widgets board card (manifest `widgets`, Adaptive Card in `web/public/widgets/`, data from `/api/widget/summary`). Needs the PWABuilder Windows package. See docs/APPS.md |

## Phase 3: Pro and AI features

| Board card | Plan |
| --- | --- |
| Weather expert that answers like a kid would understand | ✅ Ask Rocky tab (grown-up answers, or kid-friendly in Kid Mode): Claude or a self-hosted Ollama with the live forecast, alerts and air quality as context. Hidden when neither is set up. Optional Kokoro voice for all of Rocky's read-aloud |
| Take a picture of a cloud, AI tells you about it | ✅ Snap or upload a sky photo in the Ask tab: cloud type, confidence, what it means for the weather, a fun fact. Photos aren't stored |
| AI-enabled web search | ✅ *Search the web* toggle with cited sources; Kid Mode searches only NOAA/NWS/NASA-style science sites |
| AI-assisted ensembles (GraphCast, WeatherNext) with confidence intervals | ✅ Models tab shows NOAA AIGFS (built on Google DeepMind's GraphCast, which NOAA retired in December 2025) and ECMWF AIFS next to the physics models, with ensemble confidence bands. WeatherNext has no free source yet |
| ECMWF, GFS, ICON side-by-side model comparison | ✅ Models tab: ECMWF, GFS, ICON and GEM plotted together (daily highs and next 72 hours), a side-by-side table and a day-by-day agreement rating |
| HRRR & NAM for short-fuse storms | 🚧 HRRR (3 km, 2 days) is in the Models tab. Next: NAM and a model radar loop |
| Confidence & spread metrics (10th/50th/90th percentile) | ✅ ECMWF (51 runs) or GFS (31 runs) ensemble: 10th-90th percentile band, median, High/Medium/Low confidence and the share of runs that bring rain, per day |
| Base velocity / storm-relative velocity | NEXRAD Level 3 products. No free tile source today (IEM only renders single-site reflectivity live), so this needs our own Level 3 renderer |
| Correlation coefficient (debris signatures) | Same |
| KDP and ZDR (rain vs hail) | Same |
| Live animated cloud & sky chamber | Animated scene driven by real wind speed, cloud cover, precip type |
| Interactive cloud identifier | Field guide + camera match |
| Integrate with local weather stations | ✅ Ecowitt and Ambient local push, Ambient cloud, Tempest cloud and local UDP, Weather Underground protocol; shown under current conditions ([HOME-ASSISTANT.md](HOME-ASSISTANT.md)). Next: station history charts, reading a station from MQTT |
| Webhooks & smart home (Home Assistant, MQTT) | ✅ Home Assistant MQTT sensors with discovery (forecast, alerts, severe warning, recess check, every station), a REST option, and outbound webhooks for warnings, threshold triggers (frost, gusts, heat, rain soon, snow, storms) and lightning ([HOME-ASSISTANT.md](HOME-ASSISTANT.md#webhooks-warnings-your-own-thresholds-lightning)) |
| Windy for maps | ✅ 🌬️ Windy button on the Radar & Cams map (normal and full screen): wind, gusts, rain, temperature, clouds, pressure, CAPE, waves, new snow; ECMWF/GFS/ICON; four heights; kid explanation per layer. Free embed by default, Map Forecast API with `WINDY_MAP_KEY` |
| Windy webcams | ✅ 🌄 Windy webcams as a map layer (Layers → Cameras) and a *Webcams near me* view with timelapses. Needs a Webcams API key in App settings (with a Test button); hidden without one. Pictures load straight from Windy, list cached 5 min, credited to Windy.com |
| Integrate with Den-Duty | 🚧 Step 1: weather card on Den-Duty kid boards and the family wall (Weather Scout app keys + `/api/connect/summary`). Rocky in today's outfit on that card (`/api/connect/rocky.svg`). Next: weather steps in the morning routine, severe alerts through Den-Duty push |

## v0.9: Live air, your backyard, odds and radar rain

| Feature | Status |
| --- | --- |
| Live air sensors | ✅ 😷 Air sensors card and map layer: EPA AirNow monitors (free key, `AIRNOW_API_KEY`) and PurpleAir sensors (`PURPLEAIR_API_KEY`, EPA-corrected), the 2024 PM2.5 AQI, and a sensor reading that counts official monitors twice. Keys are optional and set under Family & settings |
| Smoke & haze map | ✅ 🌫️ layer: Copernicus CAMS PM2.5 (via Open-Meteo) on a grid over the view, as AQI colors. Free, no key |
| Wildfire burned areas | ✅ NIFC WFIGS mapped fire edges inside the 🔥 Wildfires layer at zoom 7 and closer |
| Backyard-tuned forecast | ✅ 🏡 card: every 15 minutes the server compares the home weather station with the forecast (14 days kept), learns today's miss and the time-of-day pattern, and corrects the next 48 hours. Works within 15 miles of home |
| Forecast odds | ✅ 🎲 card: 82 runs (ECMWF 51 + GFS 31) give the chance of rain, a soaking, 1″ and 6″ snow, a freeze, 90° heat and 40 mph gusts each day, plus the likely range of highs |
| Minute-by-minute radar rain | ✅ The ⏱️ card's 📡 Radar mode: the two latest NEXRAD mosaics (IEM, every 5 minutes), motion by block matching, extrapolated an hour in 5-minute steps. Lower 48 only; falls back to the model's 15-minute nowcast |

## v0.10: Instant updates, feed health, marine and hurricane impacts

| Feature | Status |
| --- | --- |
| Instant updates | ✅ Each open app keeps one server-sent-events line (`/api/live`). The server checks each watched place once a minute and pushes new or ended alerts and storms turning toward the place; the app reloads at once and shows a short notice |
| Data-feed health | ✅ 📶 Data feeds in Settings (`/api/status`): every upstream call is noted per service (working, slow or flaky, not answering), with when it last worked and how fast it answers |
| Marine & beach | ✅ ⛵ card: waves, swell and water temperature (Open-Meteo Marine), the NWS forecast for the nearest coastal or Great Lakes zone, small craft, gale, rip current and high surf hazards |
| Hurricane wind odds and storm surge | ✅ The 🌀 tracker shows the NHC chance of 39, 58 and 74 mph winds at the nearest listed town and the peak storm surge for each stretch of coast, read from NHC text products |

## v0.11: Spanish, classroom board, live drought and El Niño

| Feature | Status |
| --- | --- |
| Drought & El Niño | ✅ 🌎 card (`/api/climate`): this week's US Drought Monitor category at your place (D0 to D4), the CPC El Niño/La Niña alert status and synopsis, 12 weeks of the Niño 3.4 sea temperature, and what the phase usually means for your winter. Both update weekly and are cached 12 hours |
| Classroom board | ✅ `#classroom` (Settings → 🏫 Classroom board): a full-screen view for a class projector with a big clock, today's weather, the recess traffic light, what to wear, kid-worded warnings and a question of the day (30, in English and Spanish). The class weather log (`/api/classroom/log`) lets signed-in people record sky, thermometer, rain, wind and a note; only the writer or an admin can remove an entry |
| Spanish | ✅ Settings → 🌐 Language (a Spanish browser starts in Spanish): tabs, header, Settings, the main cards, every card name and blurb, weather words, dates and the classroom board. Strings are keyed by their English text, so anything not translated yet shows in English. NWS-written text stays in English |

## v0.14: Kid citizen science, storm replay, week in review, garden

| Feature | Status |
| --- | --- |
| Kid citizen science | ✅ 🔬 Science station (`/api/science`): rain gauge, new snow, sky cover and "what's falling", compared with the model (Open-Meteo past 24 hours, cloud cover, current weather) and handed off to CoCoRaHS, mPING and NASA GLOBE Observer. Six badges. Direct submission to those programs needs their own accounts, so the app gives a copy-ready line and a link |
| Storm replay | ✅ 📼 `/api/replay/*`: IEM archived NEXRAD mosaic tiles (`ridge::USCOMP-N0Q/N0R-<time>`), ten narrated famous storms, the wettest stretch near you this week, any day since 1995. Two badges |
| Weekly family recap | ✅ 📬 `/api/recap`, Sunday 5 to 9 PM push (personal alert `recap`) and email (kind `recap`) |
| Garden & frost helper | ✅ 🌱 `/api/garden`: frost nights from hourly temperatures, soil temperature planting guide, watering, season phase from Season odds |
