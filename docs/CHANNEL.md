# The Weather Scout Channel

A looping, TV-style local forecast, in the spirit of the 1990s cable weather
channels. Leave it on a spare screen in a browser, or add it to your live-TV app
(BingeBandit, Jellyfin, Plex, Channels, VLC, TiviMate...) as real channels with a
guide.

It runs on Weather Scout's own data (Open-Meteo, the National Weather Service
and the kid features) and is drawn by Weather Scout itself. No WeatherStar or
Weather Channel code, art, fonts or logos are used.

## What's on

Each loop is about 95 seconds and plays the same order on every screen:

| Page | What it shows |
| --- | --- |
| Current Conditions | Big temperature and picture, feels like, humidity, dew point, wind, gusts, pressure trend, visibility, UV, clouds |
| Weather Alerts | Only when there are alerts: each alert with its headline and the kid-friendly "what to do" |
| Local Radar | The last 30 minutes of NEXRAD radar on a street map around home (lower 48 US), with range rings, storm cell tracks (where each storm will be in 15, 30, 45 and 60 minutes), lightning from the last 30 minutes, and a side panel: storms nearby and when they get here, lightning, and today's SPC severe risk |
| Local Forecast | The forecaster's words from weather.gov, two periods per page (outside the US: written from our own daily numbers) |
| The Next 12 Hours | Hourly pictures, a temperature line and rain-chance bars |
| Extended Forecast | Five days: picture, highs, lows and rain chances |
| Air, Sun & Moon | Air quality, UV, sunrise, sunset, daylight, tonight's moon |
| Rocky's Corner | Rocky with the fun fact of the day, whether it's a good day to play outside and what to bring |

A crawl along the bottom carries alerts first, then the day's highlights. The
clock shows the location's local time.

## Themes

| Theme | id | Look |
| --- | --- | --- |
| Retro 90s | `retro` | Deep blue panels, orange header, chunky pixel type |
| Rocky Kids | `kids` | Bright sky, drifting clouds, rolling hills, big friendly type |
| Night | `night` | Dark and calm, for a dim room |
| Synthwave | `synthwave` | Neon sunset over a moving grid |
| Amber Terminal | `amber` | Glowing amber text and scan lines on a black screen |
| Deep Ocean | `ocean` | Sunbeams and bubbles drifting up through deep blue water |
| Snow Day | `winter` | Frosty blues and whites with snow falling |
| Sunrise | `sunrise` | Soft peach and coral morning colours |

## Watch it in a browser

Press **📺 TV** in the app's top bar (it opens the channel for the place you're looking at; from Kid mode it opens Rocky Kids), or open **`/channel`** on your server, for example `http://weather.local:8080/channel`.

- Move the mouse to show the controls: pick a theme, go full screen, or copy the TV playlist link.
- Keys: left and right arrows change the theme, **F** toggles full screen.
- `?theme=kids` picks the theme, `?lat=..&lon=..&name=..` shows another place,
  `?menu=0` hides the controls for a kiosk.
- When the server needs sign-in, add `?key=wsk_...` (an app key, see below).

## Add it to BingeBandit (or any IPTV app)

1. In BingeBandit open **Server → Live TV** and add a source:
   - **M3U playlist:** `http://YOUR-SERVER:8080/channel/playlist.m3u`
   - **XMLTV guide:** `http://YOUR-SERVER:8080/channel/guide.xml`
2. Eight channels appear in the *Weather Scout* group, one per theme (channel
   numbers 900 to 907), each with an hour-by-hour guide that describes the
   forecast for that hour.

Use the address BingeBandit can reach Weather Scout at. The playlist builds its
stream links from the address you used to fetch it; set `CHANNEL_PUBLIC_URL` if a
reverse proxy hides the real one.

The same two links work in Jellyfin (Live TV → Tuner: M3U, Guide: XMLTV), Plex
through xTeVe or Threadfin, Channels DVR (Custom Channels), TiviMate and VLC.

If your server has `AUTH_REQUIRED=true`, make a key in **Family & settings →
Connected apps** and add it to both links:
`.../channel/playlist.m3u?key=wsk_...` and `.../channel/guide.xml?key=wsk_...`.
The key is carried on to every stream link inside the playlist.

### How the stream works

Each theme is a live HLS stream (`/channel/live/<theme>/index.m3u8`): 1280×720
H.264 with an AAC audio track, in 2-second segments. Weather Scout draws the
frames itself and pipes them into FFmpeg, which is included in the Docker image.

A stream starts the first time someone tunes in (about 3 seconds) and stops a
minute after the last viewer leaves, so an idle server does no work. All viewers
of one theme share one stream. Drawing and encoding one stream at 15 frames a
second takes roughly half to two-thirds of one CPU core; set `CHANNEL_FPS=10`
on a slow box.

### Music

Without music the audio track is silent. To play your own background music, put
audio files (`.mp3`, `.m4a`, `.ogg`, `.flac`...) in `channel-music/` inside the
data folder (`/data/channel-music` in Docker). They play in name order, on a
loop, and are picked up the next time a stream starts. Use files that share the
same format (for example all MP3 at 44.1 kHz) so FFmpeg can join them smoothly.
Only use music you have the rights to play.

## Settings

| Variable | Default | What it does |
| --- | --- | --- |
| `CHANNEL` | `true` | `false` turns off `/channel` and the streams |
| `CHANNEL_FPS` | `15` | Frames a second in the TV stream (5 to 30) |
| `CHANNEL_VIDEO_BITRATE` | `1500k` | Video bitrate of the TV stream |
| `CHANNEL_MAX_STREAMS` | `4` | How many themes can stream at the same time |
| `CHANNEL_IDLE_SECONDS` | `60` | Stop a stream this long after its last viewer |
| `CHANNEL_MUSIC_DIR` | `/data/channel-music` | Where the background music lives |
| `CHANNEL_FFMPEG` | `ffmpeg` | Path to FFmpeg, when running outside Docker |
| `CHANNEL_PUBLIC_URL` | (the address the playlist was fetched from) | Base address for the links inside the playlist |

The radar's street map is Esri's dark gray canvas (free, no key), downloaded
once per area and kept in `/data/channel-cache`. If it can't be reached, the
radar shows on a plain grid instead. Lightning needs the lightning feed to be on
(see the Live lightning section of the README).

The channel always shows the server's home location (`DEFAULT_LAT`,
`DEFAULT_LON`, `DEFAULT_LOCATION_NAME`, or the one set in Family & settings).

## How it's built

- `shared/channel/show.js` decides what is on screen at any moment and draws it.
- `shared/channel/raster.js` is a small software painter (shapes with smooth
  edges, text, images) that writes into a plain RGBA buffer, so the browser and
  the server draw the exact same pixels with no canvas library or headless browser.
- `shared/channel/icons.js` draws the weather pictures; `themes.js` the four looks.
- `shared/channel/fonts.js` holds bitmaps of Inter and JetBrains Mono (both SIL
  Open Font License, see [FONTS.md](../shared/channel/FONTS.md)), made by
  `scripts/bake-channel-fonts.py`.
- `server/src/channel.js` serves the page, the data, the playlist, the guide and
  the streams; `server/src/channel/page.html` is the browser page.

To add a theme, add an entry to `THEMES` in `shared/channel/themes.js` with its
colours, `base` (the still background), optional `animate`, `header`, `panel`,
`crawl` and `label` painters. It shows up in the page and the playlist on its own.
