# live-tv

Watch live sports directly in Stremio (or VLC) — no browser fights, no popup ads. Aggregates schedules and stream links from multiple sources and serves them through one CLI and Stremio add-on.

Two tools, one repo:

| Tool | Primary use |
|------|-------------|
| **Stremio Add-on** | Browse and watch events inside Stremio like any other add-on |
| **CLI** | Quick terminal access, pipe-friendly, opens streams in VLC or browser |

---

## Quick install (copy and paste)

Use this if you only want to **pick a match and watch in VLC** — no coding, no project checkout.

### Before you paste anything

1. **Docker or Podman** — install [Docker Desktop](https://docs.docker.com/desktop/) (Mac or Windows), [Docker Engine](https://docs.docker.com/engine/install/) (Linux), or [Podman](https://podman.io). Leave Docker Desktop **running** (whale icon), or on macOS start the Podman VM with `podman machine start`.
2. **VLC** — install from [videolan.org](https://www.videolan.org/vlc/) so the app can open the stream.

That is all you need besides the one command for your system.

### Mac or Linux (Terminal)

**Install and open the match list** (recommended):

```bash
curl -fsSL https://raw.githubusercontent.com/benedyktdryl/live-tv/main/scripts/install-livetv.sh | bash -s -- --run
```

**Install only** — run the app later with `~/.local/bin/livetv-supervisor`:

```bash
curl -fsSL https://raw.githubusercontent.com/benedyktdryl/live-tv/main/scripts/install-livetv.sh | bash
```

Supports **macOS** (Apple and Intel) and **64-bit Linux** (`x86_64` / `amd64`). The script downloads the latest [release](https://github.com/benedyktdryl/live-tv/releases/latest), checks the checksum, and puts shortcuts in `~/.local/bin`.

### Windows (PowerShell)

Open **Windows PowerShell** (or “Terminal”). **Install and open the match list**:

```powershell
$env:LIVETV_INSTALL_RUN='1'; irm https://raw.githubusercontent.com/benedyktdryl/live-tv/main/scripts/install-livetv.ps1 | iex
```

**Install only** — the script prints the path to double‑click or run later:

```powershell
irm https://raw.githubusercontent.com/benedyktdryl/live-tv/main/scripts/install-livetv.ps1 | iex
```

Needs **64-bit Windows** and PowerShell 5.1+ (default on Windows 10 and 11). Files go under `%LOCALAPPDATA%\livetv\bin\`.

### Manual download

Prefer a zip? [Latest release](https://github.com/benedyktdryl/live-tv/releases/latest) has `.tar.gz` / `.zip` and checksums.

### Forks and custom repos

If you publish your own copy with the same release file names, set `LIVETV_INSTALL_REPO=owner/repo` before the command (bash or PowerShell). Point the `curl` / `irm` URL at the `main` branch of **your** fork so the script matches your repo.

---

## Sources

| ID | Site | Notes |
|----|------|--------|
| `livetv` | [livetv.sx](https://livetv.sx) | AceStream, YouTube, and web embeds resolved to direct HLS (Aliez, Voodc, tvope) |
| `buffsports` | [buffsports.io](https://buffsports.io/watch-soccer) | Soccer schedule; player is session-bound, opens in a browser |
| `dlhd` | [dlhd.pk](https://dlhd.pk/) | DaddyLive schedule (UK time); player is protected by a bot check, opens in a browser |

The same match listed by several sources is merged into one entry (matching teams, start within 30 minutes) with the streams of all of them.

**Adding or removing a source:** each source is one adapter in `packages/core/src/connectors/` implementing `SourceConnector` (`listEvents`, `getEventDetail`, `baseUrlEnv`). Register or unregister it in `connectors/registry.ts` — the CLI, add-on, help text and merging all read from there.

Pick sources at CLI startup, or set once:

```bash
export LIVE_TV_SOURCES=livetv,dlhd,buffsports
livetv
livetv list --sources livetv,dlhd
livetv watch dlhd:1800-team-a-vs-team-b
```

Event IDs are **composite**: `{source}:{nativeId}` (legacy bare numeric IDs still map to `livetv:`).

Spike notes: [docs/spikes/](docs/spikes/).

---

## How it works

livetv.sx (and other sources) list sports events with stream types such as:

- **AceStream** (`acestream://HASH`) — P2P BitTorrent streams, best quality (up to 8 Mbps). Most big football/F1/NBA matches use this. Requires an AceStream engine.
- **Web embeds** (Aliez, Voodc, etc.) — Third-party iframe players embedded in a webpage. No extra software needed; quality varies. These are opened in your browser (Stremio shows an "Open" button; the CLI launches your system browser).
- **YouTube** — When a broadcaster goes public on YouTube. Plays directly everywhere.

This tool fetches the raw HTML (no JS execution needed — the site is server-rendered), extracts the links, and hands them off to Stremio or VLC.

> Streams only appear ~30 min before kickoff and disappear after the event ends. The catalog shows all upcoming events; the stream list fills in as they go live.

---

## Prerequisites

### Bun

```bash
curl -fsSL https://bun.sh/install | bash
```

### AceStream Engine

Required for AceStream streams (most high-quality football, F1, NBA broadcasts). Skip this if you only care about YouTube/web embed streams.

**Standalone Docker container:**

```bash
docker run -d \
  --name acestream \
  -p 6878:6878 \
  --restart unless-stopped \
  jopsis/acestream:latest
```

**Docker Compose (addon + engine together) — recommended, see [Docker Compose](#docker-compose) below.**

**Native macOS:** download from [acestream.org](https://acestream.org) and launch AceStream Engine from the menu bar.

Verify it's running:

```bash
curl -s "http://localhost:6878/webui/api/service?method=get_version"
# → {"result":{"version":"..."},...}
```

> **Note:** Stremio does **not** play `acestream://` URIs natively — its built-in player needs a plain HTTP stream. The add-on exposes both the raw `acestream://` URI (handled by the AceStream desktop app if installed at OS level) and an `http://localhost:6878/ace/getstream?…` URL that works with any running engine including the Docker container.

### Stremio (for the add-on)

Download from [stremio.com](https://www.stremio.com/downloads). The free version is fine.

---

## Setup

```bash
git clone <this-repo> live-tv
cd live-tv
bun install
```

---

## Docker Compose

The easiest way to get everything running: one command starts the AceStream engine **and** the Stremio add-on server together.

```bash
docker compose up -d
# or: podman compose up -d
```

Services:

| Service | Port | Description |
|---------|------|-------------|
| `acestream` | 6878 | AceStream engine HTTP API |
| `addon` | 7000 | Stremio add-on manifest |

The `addon` container talks to the engine as `ACE_ENGINE_HOST=acestream` (Docker network name), but puts `ACE_PUBLIC_URL` (default `http://127.0.0.1:6878`) into the stream URLs it hands to Stremio — the player has to reach the engine, and it cannot resolve `acestream`. For a TV or another device, see [Stremio on a TV](#stremio-on-a-tv-lg-webos-android-tv).

Install the add-on in Stremio: `http://127.0.0.1:7000/manifest.json`

Logs:

```bash
docker compose logs -f addon      # add-on server
docker compose logs -f acestream  # engine
```

Stop:

```bash
docker compose down
```

---

## Stremio Add-on

### 1. Start the server

```bash
bun run addon
```

Output:

```
HTTP addon accessible at: http://127.0.0.1:7000/manifest.json

╔══════════════════════════════════════════╗
║  LiveTV.sx Stremio Add-on is running!    ║
╠══════════════════════════════════════════╣
║  Manifest: http://127.0.0.1:7000/manifest.json
║  ...
╚══════════════════════════════════════════╝

[cache] refreshed 500 events
```

Keep this terminal running while you use Stremio.

### 2. Install in Stremio

1. Open Stremio → click the **Add-ons** icon (puzzle piece) in the sidebar
2. Click the **search bar** at the top
3. Paste `http://127.0.0.1:7000/manifest.json`
4. Hit Enter → click **Install**

You now have a **live-tv Sports** catalog in your Board (100 events per page, filterable by sport or source).

### 3. Watch a match

1. Open the **live-tv Sports** catalog — you'll see all upcoming events sorted by time
2. Live events show **🔴 LIVE** in the description
3. Click an event → Stremio fetches stream options:

| Stream option | What happens |
|---|---|
| `AceStream Engine 8000kbps` | Plays via `localhost:6878` — needs engine running (Docker/native) |
| `AceStream 8000kbps` | Opens via `acestream://` URI — needs AceStream desktop app installed |
| `YouTube` | Plays directly in Stremio's built-in player |
| `Aliez` / `Voodc` / `Web` | Stremio shows an **Open** button → opens in your browser |

4. Pick the highest-bitrate **AceStream Engine** option for best quality

### Environment variables

| Variable | Default | Description |
|---|---|---|
| `LIVE_TV_SOURCES` | all registered | Comma-separated source ids for CLI / add-on |
| `LIVETV_BASE_URL` | `https://livetv.sx` | Switch to a mirror if the main domain is blocked |
| `BUFFSPORTS_BASE_URL` | `https://buffsports.io` | BuffStreams base URL |
| `DLHD_BASE_URL` | `https://dlhd.pk` | DaddyLive base URL |
| `PORT` | `7000` | Port for the add-on server |
| `ACE_ENGINE_HOST` | `127.0.0.1` | AceStream engine host as seen by the add-on (use `acestream` with Docker Compose) |
| `ACE_ENGINE_PORT` | `6878` | AceStream engine port |
| `ACE_PUBLIC_URL` | `http://$ACE_ENGINE_HOST:$ACE_ENGINE_PORT` | Engine base URL put into stream links — must be reachable **from the player** (e.g. `http://192.168.1.20:6878` for a TV) |
| `LIVETV_CONFIG_DIR` | per-OS settings dir | Where `config.json` is read from (mount it into the container to share favourites with the CLI) |
| `LIVETV_LANGUAGES` | from `config.json` | Preferred stream languages, e.g. `pl,en` — streams in them are listed first |
| `LIVETV_HLS_PROBE` | `1` | `0` turns off the experimental HLS quality / liveness check |
| `LIVETV_HIDE_DEAD_STREAMS` | `1` | `0` keeps streams that failed the check |

The add-on uses the same `config.json` as the CLI: favourites are starred and listed first (plus a
**★ Favourites** genre filter), and each stream's description shows language, quality and rating.

### Stremio on a TV (LG webOS, Android TV)

The add-on runs on your computer (or a home server); the TV only runs Stremio. Three things must line up:

1. **The TV must reach the add-on over HTTPS.** Stremio desktop accepts `http://127.0.0.1:7000`, but other clients expect an HTTPS add-on URL, and `127.0.0.1` on the TV is the TV itself. The quickest option is a tunnel:

   ```bash
   cloudflared tunnel --url http://localhost:7000
   # → https://<random>.trycloudflare.com  — install  https://<random>.trycloudflare.com/manifest.json
   ```

   Install the add-on in Stremio on the computer while signed in to the same Stremio account as the TV — add-ons sync to the TV.

2. **The TV must reach the AceStream engine.** Start the stack with your computer's LAN IP:

   ```bash
   ACE_PUBLIC_URL=http://192.168.1.20:6878 docker compose up -d
   ```

   Stream URLs then point at `http://192.168.1.20:6878/ace/getstream?…`, which the TV plays over the local network.

3. **Only some streams can play on a TV.** The TV has no browser to open web embeds, so only these work:

   | Stream | On TV |
   |---|---|
   | `AceStream Engine …` | ✅ with `ACE_PUBLIC_URL` set |
   | `YouTube` | ✅ |
   | `… (HLS)` (web embed resolved to a direct stream) | ✅ usually |
   | `AceStream …` (`acestream://`) | ❌ |
   | `🌐` web embeds (most BuffStreams / DLHD links) | ❌ needs a browser |

> **Status:** the add-on serves manifest, paged catalog, meta and streams (checked with curl). Playback on a real LG webOS TV has not been verified yet.

**Using a mirror domain:**

```bash
LIVETV_BASE_URL=https://livetv881.me bun run addon
```

Known mirrors: `livetv881.me`, `livetv878.me`, `livetv873.me`

---

## CLI

Useful for quick lookups, scripting, or watching in VLC without Stremio.

### Compiled binaries (GitHub Releases)

Pushing a git tag matching `v*` (for example `v0.2.0`) runs [`.github/workflows/release.yml`](.github/workflows/release.yml): cross-compiled **`livetv`** and **`livetv-supervisor`** for macOS arm64, macOS x64, Linux x64, and Windows x64, packaged as `.tar.gz` / `.zip` plus `SHA256SUMS`. Friends can use [Quick install (copy and paste)](#quick-install-copy-and-paste) instead of downloading archives by hand.

Extract both executables from the archive into the same directory. **`livetv-supervisor`** checks `http://127.0.0.1:6878/…` (or `ACE_ENGINE_HOST` / `ACE_ENGINE_PORT`); if the engine is down it tries **`docker run`** or **`podman run`** with [`jopsis/acestream:latest`](https://hub.docker.com/r/jopsis/acestream) (see [docs/ENGINE-REDISTRIBUTION.md](docs/ENGINE-REDISTRIBUTION.md) — engine bits are not bundled in these zips). On macOS, Podman needs `podman machine start` first. Then it runs **`livetv`** with the same arguments you passed. Run `./livetv-supervisor` (or `livetv-supervisor.exe` on Windows) instead of `livetv` when you want that behavior; use `./livetv` alone if you already started an engine (e.g. `docker compose up -d` or `podman compose up -d`).

Build release binaries locally:

```bash
bun run compile:release   # dist/livetv-darwin-arm64, …, and supervisor pairs
```

Native compile for the current machine only:

```bash
bun run compile           # dist/livetv + dist/livetv-supervisor
```

### Interactive mode

```bash
livetv
# or, from a release / after compile: ./livetv-supervisor
```

What it does:

1. **Source picker** — choose livetv, BuffStreams, DLHD (saved in `prefs.json` in the [settings directory](#settings-favourites-and-notifications))
2. Checks if AceStream engine is available and warns you if not
3. Fetches events from selected sources with a spinner
4. Sport → day → optional search → event list — **★ favourites first**, then live events, then by time:

```
◆  Select an event to watch:
│  ● 9:00  Metalurh Zp – Victoria  (Ukraine. First League)  🔴
│  ○ 10:00  World Championships  (World Championship)  🔴
│  ○ 11:00  Hampshire – Glamorgan  (County Championship One)
│  ○ 18:00  Miami Grand Prix  (Formula 1)
│  ○ 19:00  Espanyol – Real Madrid RM  (Spain. Primera Division)
│  ○ 19:00  Inter – Parma  (Italy. Serie A)
│  ○ 19:45  Lyon – Rennes  (France. Ligue 1)
```

Use **↑ ↓** to navigate, **Enter** to select. After picking an event:

```
◆  Select a stream  (languages: pl, en):
│  ● ▶  AceStream · 8000kbps  PL · 👍 95%           AceStream app / URI handler
│  ○ ▶  AceStream Engine · 8000kbps  PL · 👍 95%    Engine at 127.0.0.1:6878
│  ○ ✅ Aliez (HLS)  PL · 720p · 2.5 Mb/s · 👍 90%
│  ○ ▶  AceStream · 5000kbps  EN · 👍 95%
│  ○ ▶  YouTube  EN · 👍 95%
│  ○ 🌐 Voodc  RU · 👍 80%                          Web embed — opens in browser
```

- `▶` streams open in VLC; `✅` are HLS streams that just answered the liveness check
- `🌐` streams open in your system browser (no extra software needed)
- Order: your preferred languages first, then AceStream → YouTube → HLS → browser embeds,
  then resolution/bitrate and the source's user rating. Offline HLS streams are hidden.

> **Tip:** The list supports keyboard search — just start typing a team or league name and the list filters as you type. For example type `real madrid` to jump straight to that event.

### Non-interactive commands

These are pipe-friendly and exit immediately.

#### `list` — all events as JSON

```bash
livetv list
```

```json
[
  {
    "id": "378053369",
    "name": "Metalurh Zp – Victoria",
    "slug": "metalurh_zp_victoria",
    "sport": "Ukraine. First League",
    "time": "9:00",
    "score": null,
    "isLive": true,
    "url": "https://livetv.sx/enx/eventinfo/378053369_metalurh_zp_victoria/",
    "posterUrl": null
  },
  ...
]
```

**Filter to live events only:**

```bash
livetv list | jq '[.[] | select(.isLive == true)]'
```

**Find events by team or league:**

```bash
livetv list | jq '[.[] | select(.name | ascii_downcase | contains("real madrid"))]'
livetv list | jq '[.[] | select(.sport | ascii_downcase | contains("premier league"))]'
```

**Show just names and times:**

```bash
livetv list | jq '.[] | "\(.time)  \(.name)  (\(.sport))"' -r
```

Example output:

```
9:00  Metalurh Zp – Victoria  (Ukraine. First League)
10:00  World Championships  (World Championship)
18:00  Miami Grand Prix  (Formula 1)
18:35  Pittsburgh – Cincinnati  (MLB)
19:00  Espanyol – Real Madrid RM  (Spain. Primera Division)
19:00  Inter – Parma  (Italy. Serie A)
19:45  Lyon – Rennes  (France. Ligue 1)
20:00  Detroit – Orlando  (NBA)
```

#### `streams <event-id>` — resolved stream URLs for an event

```bash
livetv streams 378053369
```

```json
[
  {
    "name": "YouTube",
    "url": "https://www.youtube.com/watch?v=vptJTEhd2nA",
    "description": "YouTube broadcast"
  }
]
```

For a match with AceStream links:

```json
[
  {
    "name": "AceStream 8000kbps",
    "url": "acestream://a1b2c3d4...40chars",
    "description": "AceStream app required"
  },
  {
    "name": "AceStream Engine 8000kbps",
    "url": "http://127.0.0.1:6878/ace/getstream?content_id=a1b2c3d4...40chars",
    "description": "AceStream engine on localhost:6878"
  },
  {
    "name": "AceStream 5000kbps",
    "url": "acestream://e5f6a7b8...40chars",
    "description": "AceStream app required"
  },
  ...
]
```

Get just the best playable URL:

```bash
livetv streams 371315132 | jq -r '.[0].url'
```

#### `watch <event-id>` — open best stream in VLC immediately

```bash
livetv watch 378053369
```

Picks the top directly playable stream (same order as the interactive list: preferred language, AceStream, then quality) and opens VLC. No prompts.

```
▶  Opened VLC: http://127.0.0.1:6878/ace/getstream?content_id=a1b2c3...
```

**Get the event ID from the URL** — copy it from the livetv.sx event page:

```
https://livetv.sx/enx/eventinfo/378053369_metalurh_zp_victoria/
                                 ^^^^^^^^^
                                 this is the ID
```

### Settings, favourites and notifications

Settings live in `config.json` in the standard per-OS directory:

| OS | Directory |
|---|---|
| macOS | `~/Library/Application Support/live-tv` |
| Linux | `$XDG_CONFIG_HOME/live-tv` (default `~/.config/live-tv`) |
| Windows | `%APPDATA%\live-tv` |

`LIVETV_CONFIG_DIR` overrides it; `livetv config path` prints the one in use. Saved sources and the
default sport from v0.3 (`~/.config/live-tv/prefs.json`) are still read until you change them.

```bash
livetv config                         # interactive menu for everything below
livetv config show                    # print current settings
livetv fav add team Legia             # ★ pinned to the top of event lists (CLI and Stremio)
livetv fav add league "England. Premier League"
livetv fav rm team Legia
livetv fav list
livetv notify                         # desktop alert N minutes before a favourite starts
livetv notify --once                  # single check, e.g. from cron / launchd every 5 min
```

```json
{
  "languages": ["pl", "en"],
  "favorites": { "teams": ["Legia", "Real Madrid"], "leagues": ["England. Premier League"] },
  "notify": { "minutesBefore": 15 },
  "streams": { "hideDead": true },
  "experimental": { "hlsProbe": true }
}
```

- **languages** — preferred commentary languages, most wanted first (codes or names). Empty means
  your system language, then English. Language comes from the flag on livetv.sx links and from the
  country/broadcaster in DLHD channel names ("TVP Sport Poland", "beIN SPORTS en Español").
- **favorites.teams** — every word of the favourite must appear in a team name ("Legia" matches
  "Legia Warszawa"); youth/women's squads only match when the favourite says so ("Poland U21").
- **favorites.leagues** — plain text match on the competition and event name, so
  "Premier League" also matches Egypt's and Croatia's; use "England. Premier League" to be specific.
- **notify.minutesBefore** — `livetv notify` uses macOS Notification Center, `notify-send` on Linux,
  and a tray balloon on Windows. Already announced matches are remembered in `notified.json`.
- **experimental.hlsProbe** — fetches each HLS playlist before listing it to read resolution/bitrate
  and check it answers. Adds a second or two; turn it off here, with `LIVETV_HLS_PROBE=0`, or once
  with `--no-probe`. **streams.hideDead** hides the streams that failed (all are kept if every one failed).

### Scripting examples

Open the first live football event automatically:

```bash
ID=$(livetv list | jq -r '[.[] | select(.isLive and (.sport | ascii_downcase | contains("football")))] | .[0].id')
livetv watch "$ID"
```

Print all stream URLs for tonight's Champions League match:

```bash
livetv list \
  | jq -r '[.[] | select(.name | ascii_downcase | contains("champions league"))] | .[0].id' \
  | xargs -I{} livetv streams {} \
  | jq -r '.[].url'
```

---

## Tests

```bash
bun test
```

33 tests across two suites, all offline except the integration smoke test:

**`snapshot.test.ts`** — 21 tests, no network, runs in ~350ms
- Event list parsing against a saved `event-list.html` fixture: total count, dedup, live/upcoming flags, known event IDs with exact time/sport
- Stream link parsing against a saved `event-with-streams.html` fixture: all 4 YouTube video IDs extracted correctly
- Stream link parsing against a synthetic `event-with-all-streams.html`: AceStream (with bitrate), YouTube, Aliez, and Voodc all extracted with correct types and providers
- Aliez embed extractor against `aliez-player-live.html` (real saved page): exact m3u8 URL, CDN host, and session token
- Aliez embed extractor against `aliez-player-offline.html`: returns null cleanly
- Generic m3u8 extractor against `voodc-player-live.html`: https:// URL, protocol-relative URL, query string handling

**`scraper.test.ts`** — 12 tests
- Unit (4): Inline HTML snippets for stream link selector logic
- Unit (4): Resolver output — AceStream/YouTube/webplayer URL building, sort order, `isExternal` flag
- Unit (3): Embed resolver — network calls with graceful null fallback
- Integration (1): Live smoke test against `livetv.sx` — run this if streams stop showing up

### Refreshing fixtures

When livetv.sx changes its HTML structure the snapshot tests will fail with a clear diff. To update the fixtures:

```bash
# Refresh the event list
curl -A "Mozilla/5.0" --insecure https://livetv.sx/enx/allupcomingsports \
  > packages/core/src/__fixtures__/event-list.html

# Refresh an event detail page (replace ID with a current one that has streams)
curl -A "Mozilla/5.0" --insecure https://livetv.sx/enx/eventinfo/378047836_world_championships/ \
  > packages/core/src/__fixtures__/event-with-streams.html

# Refresh the Aliez player page
curl -A "Mozilla/5.0" -H "Referer: https://livetv.sx/" --insecure \
  https://emb.apl408.me/player/live.php?id=1 \
  > packages/core/src/__fixtures__/aliez-player-live.html
```

Then update any hardcoded values in `snapshot.test.ts` that changed (event IDs, video IDs, m3u8 tokens).

---

## Project structure

```
live-tv/
├── packages/
│   ├── core/               # Shared logic, no server/UI code here
│   │   └── src/
│   │       ├── connectors/         # One adapter per source + registry.ts
│   │       ├── aggregator.ts       # Fetch all sources, localize times, merge duplicates
│   │       ├── resolver.ts         # Raw links → stream objects; ranking (language, quality)
│   │       ├── embed-resolver.ts   # HLS extraction from Aliez/Voodc/tvope embed pages
│   │       ├── stream-probe.ts     # HLS playlist check: resolution, bitrate, liveness
│   │       ├── language.ts         # Stream language from link flags / channel names
│   │       ├── config.ts           # config.json in the per-OS settings directory
│   │       ├── favorites.ts        # Favourite teams/leagues matching
│   │       ├── notify.ts           # Desktop notifications
│   │       ├── types.ts            # LiveEvent, StreamLink
│   │       ├── scraper.test.ts     # Unit + integration tests
│   │       ├── snapshot.test.ts    # Snapshot tests against HTML fixtures (no network)
│   │       └── __fixtures__/       # Saved HTML pages used by snapshot tests
│   ├── addon/              # Stremio add-on server (port 7000)
│   │   └── src/index.ts
│   └── cli/                # Terminal picker + VLC/browser launcher
│       └── src/index.ts
├── Dockerfile              # Container image for the add-on server
├── docker-compose.yml      # Full stack: add-on + AceStream engine
├── package.json            # Bun workspace + run scripts
└── tsconfig.json
```

---

## Troubleshooting

**No streams showing for an event**  
Streams are added just before and during the event. Check back 15–30 min before kickoff. Run `livetv streams <id>` to see what's currently available.

**AceStream streams not playing in Stremio**  
Stremio cannot play `acestream://` URIs directly — its built-in player needs a plain HTTP URL. Use the **"AceStream Engine"** stream variant which serves via `http://localhost:6878/ace/getstream?…`. Make sure the engine is running:

```bash
curl -s "http://localhost:6878/webui/api/service?method=get_version"
```

If it's not running, start it with Docker Compose (`docker compose up -d`) or Podman (`podman machine start` then `podman compose up -d`).

**Web embed streams (Aliez, Voodc) don't play in Stremio**  
These are HTML embed pages — they can't be played as direct video streams. In Stremio, they appear with an **Open** button that launches them in your browser. In the CLI, selecting a `🌐` stream opens your system browser automatically.

**Site not loading / SSL errors**  
livetv.sx uses a non-standard certificate chain. This is handled automatically. If the domain is blocked in your region, set `LIVETV_BASE_URL` to a mirror and restart:

```bash
LIVETV_BASE_URL=https://livetv881.me bun run addon
```

Known mirrors: `livetv881.me`, `livetv878.me`, `livetv873.me`

**VLC not found by the CLI**  
The CLI checks `/Applications/VLC.app`, `/usr/bin/vlc`, `/usr/local/bin/vlc`, and `vlc` in `$PATH`. If VLC is installed elsewhere, open the stream URL manually from the `streams` command output.

**Port 7000 already in use**  
```bash
PORT=7001 bun run addon
# then install: http://127.0.0.1:7001/manifest.json in Stremio
```
