# Weather Scout user guide

A walk through Weather Scout for the family: what each tab does, the kids view, the dashboard cards and
the settings. Setup (Docker, Unraid, https, keys) is in the [README](../README.md#run-it).

The screenshots use made-up demo weather for Kansas City, MO, so your numbers will differ.

- [Getting started](#getting-started)
- [Today and your dashboard](#today-and-your-dashboard)
- [Radar & Cams](#radar--cams)
- [Learn & Explore](#learn--explore)
- [Models](#models)
- [News & Videos](#news--videos)
- [Ask Rocky](#ask-rocky)
- [The kids view](#the-kids-view)
- [Alerts and the family safety plan](#alerts-and-the-family-safety-plan)
- [Settings](#settings)
- [Family & settings (admins)](#family--settings-admins)
- [Signing in](#signing-in)
- [TV channel](#tv-channel)
- [Phones, tablets and the Android app](#phones-tablets-and-the-android-app)

## Getting started

1. Open Weather Scout in a browser (for example `http://your-server:8080`). On the very first visit it asks
   you to create the admin account, unless `ADMIN_USERNAME` and `ADMIN_PASSWORD` were set.
2. Type a city or ZIP in the search box and press **Go**, or press 🎯 to use where you are (that needs https).
   The place shows under the Weather Scout name.
3. **°F** switches between °F and mph and °C and km/h. **🦝 Kids** switches to the kids view. **📺 TV**
   opens the TV channel. **⚙️** opens Settings.

Grown-ups get six tabs along the top (along the bottom on a phone): **Today**, **Radar & Cams**,
**Learn & Explore**, **Models**, **News & Videos** and **Ask Rocky** (when the AI helper is on). The tab is
kept in the address (`#map`, `#learn/ocean`), so refresh, back and bookmarks all work.

## Today and your dashboard

![The Today tab](screenshots/today.png)

Today is a grid of cards. A new account starts with alerts, right now, the next 2 hours, radar, the 48-hour
timeline, the 10-day forecast, the detailed forecast, air & UV, the safety plan and nearby cameras.

**Make it yours:** press **✏️ Edit cards**, then **＋ Add cards** to pick from more than 40 cards, drag cards
into order, and size each one Small, Medium or Wide. Layouts are saved to your account, so they follow you to
every device. Admins can press **Use for guests** to make their layout the one guests and new accounts start with.

The forecast on Today is a **smart blend** of several models, each weighted by how close it has been at your
place over the last week. The line under the cards shows each source's share.

Some of the cards you can add:

| Card | What it shows |
| --- | --- |
| 🔬 Science station | Kids log their rain gauge, new snow, sky cover and what is falling, and see how it compares with the model |
| 📬 Week in review | Last week's warmest, coldest, rain, snow and wind, what the family did, and a look at next week |
| 🌱 Garden & frost | Frost the next three nights, what the soil is warm enough to plant, whether to water |
| ☀️ Nice-day score | Each of the next 7 days scored 0 to 100, with the reasons a day lost points |
| 🗓️ Best times outside | The best stretch for a walk, a bike ride, the playground, a kite, a picnic or the pool |
| 🔭 Stargazing tonight | Which planets are up, where to look, and the Moon |
| 📜 On this day | Today against the normal and the records for this date |
| ⛈️ Storm tracker, 🧊 Hail & rotation, 🇺🇸 Across the US | Storms on the radar near you, hail swaths, and every severe risk and warning in the country |
| ❄️ Winter & roads, 🏫 School tomorrow | Snow totals, icy roads, the snow day meter and your district's closings |
| 🌊 Flood & rivers, 🔥 Wildfires & smoke | Flash flood risk, river gauges, nearby fires and smoky-air hours |
| 😷 Air sensors, 🤧 Allergies & breathing | EPA and PurpleAir readings, pollen and an asthma outlook |
| ⛵ Marine & beach, 🌎 Drought & El Niño | Waves, rip currents and the marine forecast; drought level and El Niño or La Niña |
| 🏡 Backyard forecast | The next 48 hours tuned to your own weather station |

![Science station and Week in review](screenshots/cards-science-week-in-review.png)

![Garden & frost and the Nice-day score](screenshots/cards-garden-nice-day.png)

![Best times outside and Stargazing tonight](screenshots/cards-best-times-stargazing.png)

## Radar & Cams

![Radar & Cams](screenshots/radar.png)

A looping NEXRAD radar with alert outlines. Use **▶ / ❚❚** and the slider to play or step through the loop,
**Show** to pick what the radar shows (rain and snow, storm tops, rain totals and more), and **🗂️ Layers** to add things on top:
road cameras, lightning, storm tracks, hail and rotation swaths, rain, snow and ice, wind flow, wildfires,
hurricane cones and spaghetti models, weather reports and more.

**🏔️ Storm-top height**, **🥶 Hail size now** and **🪣 Rain in the last hour** are live NOAA MRMS layers under 🗂️ Layers. Storm track pins get a colored ring when an NWS warning covers that storm, and its popup names the warning. Storm arrows are smoothed scan to scan, so arrival times hold steady.

**🌨️ Rain, snow & ice** colors the radar by what is falling, straight from the radars (NOAA MRMS): rain in
greens to reds, snow in blues, rain with hail in pink, light to heavy. Mix and freezing rain, which radar
can't tell apart, come from the forecast model. Tap a **⛈️ storm track** pin and then **📋 Storm report card**
to see that storm's rain core, height, lightning (with a heads-up when the flash rate jumps), hail, spin and
motion, each graded from none to extreme, plus power stars from its strongest stat. The ⛈️ Storm tracker
card on Today has the same report card under each storm.

**⛶ Full screen** opens the full radar: single radar sites (with velocity, correlation coefficient and the
other dual-pol products, each with a *What am I seeing?* guide), echo tops, rain totals, HRRR future radar,
every active warning in the country with a list, and the SPC severe outlooks. **🌬️ Windy wind map** opens
[Windy](https://www.windy.com) right where you are looking.

## Learn & Explore

Four sections, each with a **Kids / Grown-ups** switch for the wording.

![Lessons](screenshots/learn-lessons.png)

- **📚 Lessons**: Rocky's Weather School. *Look at the sky right now* draws today's sky from the live
  conditions, and *Why is this happening?* answers questions about today's weather, with read-aloud.
- **⛈️ Storm Center**: tornadoes, wildfires and hurricanes explained, what is happening near you, and trusted
  storm chasers who are streaming live.
- **🎥 Live chasers**: storm chasers streaming live right now, on their own page (a red badge shows how many are
  live). Whenever someone is live, a *LIVE* strip under the tabs opens the stream in one tap from any screen.
- **📼 Storm replay**: archived radar of famous storms (derechos, blizzards, lake-effect snow, hurricanes and,
  for grown-ups, tornado outbreaks) played back with Rocky's narration, the wettest stretch at your place this
  week, or any day since 1995.
- **🌊 Ocean**: ocean discoveries in kid-sized summaries, a creature of the week, a depth explorer that dives to
  Challenger Deep, live buoys and tides, and an ocean quiz.

![Storm Center](screenshots/storm-center.png)

![Storm replay](screenshots/storm-replay.png)

![Ocean depth explorer](screenshots/ocean.png)

## Models

![Rocky's 2-week outlook](screenshots/models-outlook.png)

- **What the weather models think**: ECMWF, GFS, ICON, GEM, HRRR and the AI models AIGFS and AIFS plotted
  together, with an ensemble band, a High, Medium or Low confidence rating per day and a side-by-side table.
- **Rocky's 2-week outlook**: the European and American ensembles compared with normal for this week and next,
  how sure each stretch is, and storms to watch, in plain words.
- **Forecast maps**: any model (or two side by side) across the region or the whole US for temperature, rain and
  snow, wind, clouds or pressure, with a play button. **2 weeks** switches to the long-range maps and the
  *Storm pattern* layer.
- **Forecast scorecard**: which model was closest at your place over the last 7 days.

![Forecast maps](screenshots/model-maps.png)

## News & Videos

Your National Weather Service office's discussion, outlook and statements show up on their own. Admins add RSS
feeds and YouTube channels in *Family & settings › News* (with one-click suggestions), mark each one local or
national and kid-safe, and can hide single stories. The kids view only shows kid-safe sources.

## Ask Rocky

![Ask Rocky](screenshots/ask-rocky.png)

When an admin turns on the AI helper (Claude or your own Ollama), the **Ask Rocky** tab answers weather questions
using your live forecast, alerts, severe outlooks and the news page. **📷 Identify a cloud** names the cloud in a
photo. Tick **🔎 Search the web** for news and deeper "why" questions. In the kids view Rocky answers in kid
language. See [AI helper](../README.md#ai-helper) to set it up.

## The kids view

Press **🦝 Kids** to switch. Kids get their own tabs, a 🏅 badge counter and a **🧑 Grown-ups** button to switch
back. Alerts, storm-safe mode and the lightning banner always show, in kid wording.

| Today | Play | Explore |
| --- | --- | --- |
| ![Kids Today](screenshots/kids-today.png) | ![Kids Play](screenshots/kids-play.png) | ![Kids Explore](screenshots/kids-explore.png) |
| **Storm Chaser** | **Weather School** | |
| ![Junior Storm Chaser](screenshots/kids-storm-chaser.png) | ![Weather School](screenshots/kids-weather-school.png) | |

- **Today**: Rocky dressed for the weather, Rocky's morning briefing (with a 🔊 button), the recess light, the
  nice-day score and, in snow season, the snow day meter.
- **Play**: dress Rocky, weather bingo and the kid forecaster game.
- **Explore**: Rocky's science station, camera field trips, backyard experiments, the seasons photo tracker, the
  weather time machine, the thunder counter, sun storms, season odds and a practice storm drill.
- **Storm Chaser**: Chase Day (today's severe outlook in kid words), *Pick your target* (scored that evening
  against real storm reports), live chasers during warnings, storm cards, chaser training and storm replay.
- **Weather School**: the same lessons, Storm Center, storm replay and Rocky's Ocean Lab, in kid wording.

## Alerts and the family safety plan

- The alert bar at the top shows every watch and warning for your place, most severe first. Tap it for the
  details and what to do.
- **Push alerts** (🔔, on each device): National Weather Service warnings, plus your own alerts for rain starting,
  frost, gusts, heat, snow, the northern lights, a storm heading your way, a nice day tomorrow, Rocky's morning
  briefing and the Sunday week in review. Quiet hours hold the personal ones overnight. Phones need https, and an
  iPhone needs Weather Scout added to the Home Screen first.
- **Family safety plan** (⚙️ Settings › Open plan, or the Safety plan card): your shelter spot for each kind of
  warning, meeting places, contacts, an emergency kit checklist and a drill log. When a tornado, severe
  thunderstorm, flood or hurricane warning comes in, a "where to shelter" pop-up opens on its own.

## Settings

![Settings](screenshots/settings.png)

⚙️ opens Settings for this person: your name, units, language (English or Español), saved places, alert settings,
the family safety plan, colors and themes (including the Christmas look in December), *Easier to see* options
(larger text, color-blind radar, less motion) and **📶 Data feeds**, which shows how each weather service is
answering.

## Family & settings (admins)

![Family & settings](screenshots/family-settings.png)

Admins see **Open Family & settings** in Settings. Its tabs:

- **People**: add family members, rename them, set passwords, make admins and link sign-in accounts. **export** next to a name downloads that person's journal, photos and badges.
- **Backups**: everything the family made (people, journals, Seasons photos, badges, dashboards, the safety plan
  and these settings) in one file. See [Backups](#backups) below.
- **Sign-in**: add "Sign in with…" providers (see [Signing in](AUTH.md)).
- **AI & voice**: the AI helper (Claude or Ollama) and Rocky's read-aloud voice, with *Test connection*.
- **App**: home place and units, camera and Windy keys, weather stations, Home Assistant, push and email alerts.
- **Connected apps**, **News**, **Storm photos**, **Stations** and **Cameras**.

Saved settings take effect right away and win over the container's environment variables.

### Backups

Weather Scout saves a backup every day by itself and keeps the newest 7. **💾 Back up now** saves one
whenever you like (before an update is a good time). Each backup in the list can be downloaded, restored
or deleted, and **📂 Restore from a file…** puts back a backup you downloaded earlier, even on a brand-new
server: the family signs in with their old passwords and finds everything where they left it.

Restoring replaces the family's data with what was in the backup, so a backup of the data as it is right
now is saved first (listed as *saved just before a restore*). Restore that one to undo.

Backups live in the `backups` folder inside `/data`. A copy on the same disk doesn't help if that disk
dies, so download one now and then, or set `BACKUP_DIR` to a folder on another disk or share. A backup
holds passwords (scrambled) and API keys, so keep it somewhere private.

**Just my things:** in ⚙️ Settings, *📦 My journal, photos and badges* downloads a .zip with the journal as
a spreadsheet (`journal.csv`), every Seasons photo as a picture file, and the badges and dashboard. That
one is for keeping; to move the whole family to another server, use a backup.

## Signing in

![Sign in](screenshots/sign-in.png)

Everyone can browse as a guest. Signing in keeps your cards, theme, badges and saved places on every device.
Use a Weather Scout username and password, or a **Sign in with…** button when an admin has added one
(Tinyauth, Authelia, Authentik, Pocket ID, Google and other OpenID Connect providers). Setup is in
[AUTH.md](AUTH.md).

## TV channel

![The Weather Scout Channel](screenshots/tv-channel.png)

**📺 TV** (or `/channel`) plays a looping, TV-style local forecast with fifteen themes. Leave it on a spare
screen, or add it to Jellyfin, Plex, Channels or any IPTV app as live channels. Details in
[CHANNEL.md](CHANNEL.md).

## Phones, tablets and the Android app

| Today | Radar |
| --- | --- |
| ![Today on a phone](screenshots/phone-today.png) | ![Radar on a phone](screenshots/phone-radar.png) |

On a phone the tabs move to a bar along the bottom. Add Weather Scout to your home screen from the browser menu,
or install the Android app (an APK attached to each GitHub release), which also has a home-screen widget. Install
steps are in [APPS.md](APPS.md).
