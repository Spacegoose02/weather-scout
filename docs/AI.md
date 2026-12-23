# Weather Scout for AI assistants (MCP connector)

Weather Scout is an [MCP](https://modelcontextprotocol.io) server, so AI assistants
such as Claude, ChatGPT, Home Assistant's Assist or your own agents can ask it about the weather:
"Will it rain at school pickup?", "Is there a tornado watch tonight?",
"What should the kids wear tomorrow?", "Show me a camera near Grandma's".

## 1. Make an AI key

Sign in as an admin, open **Family & settings → Connected apps**, type a name
(for example "Claude"), tick **AI assistants** and press **Make a key**. Copy the
`wsk_…` key right away. It is only shown once.

Keys have scopes:

| Scope | What it can read |
|---|---|
| Family apps | The kid-safe summary, widgets and dashboard tiles (`/api/connect/*`, see [CONNECT.md](CONNECT.md)) |
| AI assistants | The MCP connector at `/mcp` |

A key can have both. Keys made before scopes existed are Family apps keys.
No key can read family data: journals, photos, dashboards or accounts.
Remove a key to cut an assistant off right away.

## 2. Connect your assistant

The connector address is `https://your-server/mcp` (Streamable HTTP). Send the key as
`Authorization: Bearer wsk_…`.

**Claude Code**

```
claude mcp add --transport http weather-scout https://your-server/mcp --header "Authorization: Bearer wsk_..."
```

**Claude Desktop, Cursor, VS Code and others** use the same address and header in their MCP settings,
for example:

```json
{ "mcpServers": { "weather-scout": { "type": "http", "url": "https://your-server/mcp", "headers": { "Authorization": "Bearer wsk_..." } } } }
```

**Apps that only take a URL** (such as a custom connector on claude.ai) can put the key in the address:
`https://your-server/mcp?key=wsk_…`. Anyone who sees that address can use the key, so give
it its own key and remove the key if the address leaks. The server has to be reachable from the
internet for cloud apps like claude.ai. Desktop apps and Claude Code only need to reach it from your computer.

## Tools

Every tool is read-only. With no place given, tools use the home location (`DEFAULT_LAT`/`DEFAULT_LON`).
Places can be `lat` + `lon` or a `place` name like "Richmond, VA". Each tool answers with readable text
for the model and the same facts as JSON (`structuredContent`).

| Tool | What it answers |
|---|---|
| `find_place` | Coordinates for a town, city or landmark |
| `get_weather` | Now, rain in the next two hours, the next 12 hours, 7 days, air quality and alerts |
| `get_alerts` | Active warnings, watches and advisories, each with a kid-friendly line |
| `get_kid_summary` | Rocky's outfit, what to bring, playground safety, in kid words |
| `get_severe_outlook` | Storm Prediction Center risk (days 1 to 3), tornado, wind and hail chances (lower 48 US) |
| `get_tropical_storms` | Active hurricanes and tropical storms and how far away they are |
| `get_lightning_near` | Lightning in the last 30 minutes nearby and the 30-30 all-clear time |
| `get_cameras_near` | Live road and sky cameras nearby, with snapshot links |

## Details

- Stateless JSON over `POST /mcp`, so it works behind any reverse proxy and needs no sticky sessions.
  There is no server push, so `GET /mcp` answers 405.
- Protocol versions 2024-11-05 to 2025-11-25.
- Answers come from the same cached data as the app, so an assistant asking often doesn't add calls to the weather services.
