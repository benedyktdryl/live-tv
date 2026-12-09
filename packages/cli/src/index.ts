#!/usr/bin/env bun
import * as p from "@clack/prompts";
import {
  fetchEvents,
  fetchEventDetail,
  prepareStreams,
  streamTags,
  bestBrowserUrl,
  isAceEngineAvailable,
  categorizeEvent,
  groupByCategory,
  groupByDate,
  dayLabel,
  loadPrefs,
  savePrefs,
  CATEGORIES,
  listConnectors,
  parseSourceIds,
  normalizeEventId,
  fitLabel,
  displayWidth,
  aceStreamUrl,
  VERSION,
  checkForUpdate,
  fetchLatestRelease,
  compareVersions,
  selfUpdate,
  isDevRuntime,
  releaseRepo,
  loadConfig,
  saveConfig,
  configPath,
  effectiveLanguages,
  parseLanguageList,
  pinFavorites,
  isFavorite,
  matchFavorite,
  upcomingFavorites,
  addFavorite,
  removeFavorite,
  sendNotification,
  loadNotified,
  saveNotified,
} from "@live-tv/core";
import type { LiveEvent, LiveTvConfig, PreparedStreams } from "@live-tv/core";
// @clack/prompts exports Option<V> but not under that name publicly, so define locally
type SelectOption<V> = { value: V; label: string; hint?: string };

// ─── Filter presets ───────────────────────────────────────────────────────────

interface FilterPreset {
  /** Category name ("Football", "Tennis", …) or "all" */
  sport: string;
  /** ISO date "YYYY-MM-DD", "all", or "undated" */
  day: string;
  /** Optional free-text search query */
  search?: string;
}

function encodePreset(preset: FilterPreset): string {
  return Buffer.from(JSON.stringify(preset)).toString("base64url");
}

function decodePreset(code: string): FilterPreset | null {
  try {
    const raw = Buffer.from(code, "base64url").toString("utf8");
    const obj = JSON.parse(raw);
    if (typeof obj.sport !== "string" || typeof obj.day !== "string") return null;
    return obj as FilterPreset;
  } catch {
    return null;
  }
}

function describePreset(preset: FilterPreset): string {
  const parts: string[] = [];
  if (preset.sport !== "all") parts.push(preset.sport);
  if (preset.day === "all") {
    parts.push("all days");
  } else if (preset.day === "undated") {
    parts.push("live now");
  } else {
    parts.push(dayLabel(preset.day));
  }
  if (preset.search) parts.push(`"${preset.search}"`);
  return parts.join(" · ");
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Filter by day choice. Undated events (sources that publish no schedule time,
 * e.g. BuffStreams) are kept under "today" so they don't silently disappear.
 */
function filterByDay(events: LiveEvent[], day: string): LiveEvent[] {
  if (day === "all") return events;
  const byDate = groupByDate(events);
  if (day === "undated") return byDate.get("") ?? [];
  const dated = byDate.get(day) ?? [];
  return day === todayIso() ? [...dated, ...(byDate.get("") ?? [])] : dated;
}

/** Apply a FilterPreset to an event array and return the matching subset. */
function applyPreset(events: LiveEvent[], preset: FilterPreset): LiveEvent[] {
  let result = events;

  if (preset.sport !== "all") {
    result = groupByCategory(result).get(preset.sport) ?? [];
  }

  result = filterByDay(result, preset.day);

  if (preset.search) {
    const q = preset.search.toLowerCase();
    result = result.filter(
      (e) => e.name.toLowerCase().includes(q) || e.sport.toLowerCase().includes(q),
    );
  }

  return result;
}

// ─── Help ─────────────────────────────────────────────────────────────────────

function cmdHelp() {
  const c = {
    bold: (s: string) => `\x1b[1m${s}\x1b[0m`,
    dim: (s: string) => `\x1b[2m${s}\x1b[0m`,
    cyan: (s: string) => `\x1b[36m${s}\x1b[0m`,
    green: (s: string) => `\x1b[32m${s}\x1b[0m`,
    yellow: (s: string) => `\x1b[33m${s}\x1b[0m`,
  };

  console.log(`
${c.bold("live-tv")} ${c.dim(`v${VERSION}`)}  ${c.dim("— multi-source sports streaming CLI")}

${c.bold("USAGE")}
  ${c.cyan("livetv")}                                   Interactive picker
  ${c.cyan("livetv --preset")} ${c.yellow("<code>")}                   Replay saved filters, skip to event list
  ${c.cyan("livetv list")}                              Print all events as JSON
  ${c.cyan("livetv list --sources")} ${c.yellow("livetv,dlhd")}       Limit to specific sources
  ${c.cyan("livetv list --sport")} ${c.yellow("<category>")}           Filter by sport category
  ${c.cyan("livetv list --date")}  ${c.yellow("<day>")}                Filter by day
  ${c.cyan("livetv watch")} ${c.yellow("<source:id>")}                Open best stream in VLC
  ${c.cyan("livetv streams")} ${c.yellow("<source:id>")}              Print resolved stream URLs as JSON
  ${c.dim("Legacy bare ids")}  ${c.yellow("371315132")} → treated as ${c.yellow("livetv:371315132")}
  ${c.cyan("livetv config")}                            Settings: languages, favourites, stream checks
  ${c.cyan("livetv config show")}                       Print settings ${c.dim("(config path: livetv config path)")}
  ${c.cyan("livetv fav add")} ${c.yellow("team|league <name>")}       Add a favourite (pinned to the top with ★)
  ${c.cyan("livetv fav rm")} ${c.yellow("team|league <name>")}        Remove a favourite  ${c.dim("· livetv fav list")}
  ${c.cyan("livetv notify")} ${c.dim("[--once] [--interval 5]")}     Desktop alert before favourite matches start
  ${c.cyan("livetv update")}                            Download and install the latest release
  ${c.cyan("livetv update --check")}                    Only check whether a newer release exists
  ${c.cyan("livetv --version")}                         Print version
  ${c.cyan("livetv help")}                              Show this help

${c.bold("LIST FLAGS")}
  ${c.yellow("--sport")} ${c.dim("<category>")}   Match category name or raw sport string (case-insensitive)
                   ${c.dim("Examples:")} --sport football  --sport tennis  --sport mlb
  ${c.yellow("--date")}  ${c.dim("<day>")}        today | tomorrow | YYYY-MM-DD
                   ${c.dim("Examples:")} --date today  --date tomorrow  --date 2026-05-06
  ${c.dim("Flags can be combined:")}  livetv list --sport football --date today

${c.bold("SPORT CATEGORIES")}
  ${CATEGORIES.map((c2) => `${c2.emoji} ${c2.name}`).join("   ")}
  🏅 Other

${c.bold("INTERACTIVE MODE")}  ${c.dim("(no arguments)")}
  ${c.dim("Step 0")}  Sources       — pick one or more connectors (saved in prefs)
  ${c.dim("Step 1")}  Sport filter  — choose a category or All sports
  ${c.dim("Step 2")}  Day filter    — choose Today / Tomorrow / … or All days
  ${c.dim("Step 3")}  Search        — optional name filter (shown when >100 events match)
  ${c.dim("Step 4")}  Event list    — live events shown first, then sorted by time
  ${c.dim("Step 4")}  ${c.dim("★ favourite teams/leagues are pinned to the top")}
  ${c.dim("Step 5")}  Stream picker — AceStream → VLC, YouTube → VLC, web embed → browser
  ${c.dim("tip:")} After filtering, a ${c.yellow("--preset")} code is printed — paste it next time to skip filters.
  ${c.dim("tip:")} Run ${c.cyan("livetv config")} to set a default sport that is pre-selected.

${c.bold("PRESETS")}
  After any interactive session the CLI prints a ${c.yellow("--preset")} code encoding your filters.
  Re-run it to jump straight to the filtered event list with fresh event data:
    ${c.dim("livetv --preset eyJzcG9ydCI6IkZvb3RiYWxsIiwiZGF5IjoiYWxsIn0")}
  The preset contains: sport · day · search query (all optional).
  Dates are stored as ISO strings (${c.yellow("YYYY-MM-DD")}); use ${c.yellow('"all"')} for any day.

${c.bold("STREAM ORDER")}
  1. ${c.green("Language")}    Your preferred languages first ${c.dim("(livetv config; default: system + English)")}
  2. ${c.green("Playable")}    AceStream → YouTube → HLS, browser-only embeds last
  3. ${c.green("Quality")}     Resolution / bitrate, then the source's user rating
  ${c.dim("HLS playlists are checked for resolution and liveness (experimental, on by default);")}
  ${c.dim("offline ones are hidden. Skip once with")} ${c.yellow("--no-probe")}${c.dim(", or turn off in livetv config.")}

${c.bold("ACESTREAM SETUP")}
  ${c.dim("Via Docker (recommended):")}
    docker compose up -d
  ${c.dim("Manual:")}
    https://acestream.org

${c.bold("SOURCES")}
  ${listConnectors()
    .map((conn) => `  ${conn.id.padEnd(12)} ${conn.displayName}  (${conn.baseUrl})`)
    .join("\n")}

${c.bold("ENVIRONMENT")}
  ${c.yellow("LIVE_TV_SOURCES")}      Comma-separated source ids (same as --sources)
${listConnectors()
  .map((conn) => `  ${c.yellow(conn.baseUrlEnv.padEnd(20))} Override ${conn.displayName} base URL`)
  .join("\n")}
  ${c.yellow("ACE_ENGINE_HOST")}    AceStream engine host     ${c.dim("(default: 127.0.0.1)")}
  ${c.yellow("ACE_ENGINE_PORT")}    AceStream engine port     ${c.dim("(default: 6878)")}
  ${c.yellow("LIVETV_NO_UPDATE_CHECK")}  Set to 1 to skip the daily new-version check
  ${c.yellow("LIVETV_CONFIG_DIR")}   Settings directory ${c.dim(`(now: ${configPath().replace(/[\\/]config\.json$/, "")})`)}
  ${c.yellow("LIVETV_LANGUAGES")}    Override preferred languages, e.g. ${c.dim("pl,en")}
  ${c.yellow("LIVETV_HLS_PROBE")}    0 turns off the HLS quality/liveness check
  ${c.yellow("LIVETV_HIDE_DEAD_STREAMS")}  0 shows streams that failed the check
`);
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const SOURCE_LABELS = new Map(listConnectors().map((c) => [c.id, c.displayName]));

// ─── Terminal-safe prompt options ─────────────────────────────────────────────
//
// @clack/prompts redraws a prompt by moving the cursor up one line per option.
// A label wider than the terminal wraps onto extra rows, the redraw falls short,
// and old frames pile up as duplicated lists while scrolling. Keep each option
// on a single row and cap the visible window below the terminal height.

/** Columns used by clack's gutter and radio marker ("│  ● "). */
const OPTION_GUTTER = 6;
/** Rows used by the prompt message, footer and surrounding log lines. */
const PROMPT_CHROME_ROWS = 8;

function terminalColumns(): number {
  return process.stdout.columns && process.stdout.columns > 20 ? process.stdout.columns : 80;
}

/** How many options to show at once so the prompt never exceeds the screen. */
function visibleItems(): number {
  const rows = process.stdout.rows && process.stdout.rows > 0 ? process.stdout.rows : 24;
  return Math.max(5, rows - PROMPT_CHROME_ROWS);
}

/** Build a select option whose label (plus hint when active) fits on one row. */
function option<V>(value: V, label: string, hint?: string): SelectOption<V> {
  const available = terminalColumns() - OPTION_GUTTER;
  const safeHint = hint ? fitLabel(hint, Math.floor(available / 3)) : undefined;
  const hintWidth = safeHint ? displayWidth(safeHint) + 3 : 0;
  return {
    value,
    label: fitLabel(label, Math.max(10, available - hintWidth)),
    ...(safeHint ? { hint: safeHint } : {}),
  };
}

function formatEvent(event: LiveEvent, favorite = false): string {
  const parts: string[] = [];
  if (favorite) parts.push("★");
  const src = SOURCE_LABELS.get(event.source) ?? event.source;
  const extra = event.alsoOn?.length ? ` +${event.alsoOn.length}` : "";
  parts.push(`[${src}${extra}]`);
  if (event.isLive) {
    parts.push("🔴");
  } else if (event.date) {
    parts.push(dayLabel(event.date));
  }
  if (event.time) parts.push(event.time);
  parts.push(event.name);
  if (event.score) parts.push(`[${event.score}]`);
  if (event.sport) parts.push(`(${event.sport})`);
  return parts.join("  ");
}

function resolveSourceIdsFromArgv(): string[] | undefined {
  const env = process.env.LIVE_TV_SOURCES;
  const flagIdx = process.argv.indexOf("--sources");
  if (flagIdx !== -1 && process.argv[flagIdx + 1]) {
    return parseSourceIds(process.argv[flagIdx + 1]);
  }
  if (env) return parseSourceIds(env);
  return undefined;
}

let activeSourceIds: string[] = resolveSourceIdsFromArgv() ?? [];

async function pickSources(prefs: ReturnType<typeof loadPrefs>): Promise<string[] | null> {
  if (activeSourceIds.length > 0) return activeSourceIds;

  const connectors = listConnectors();
  const saved = prefs.enabledSources?.filter((id) => connectors.some((c) => c.id === id));

  const defaultSelected = saved && saved.length > 0 ? saved : connectors.map((c) => c.id);

  const choice = await p.multiselect({
    message: "Select stream sources:",
    options: connectors.map((c) => option(c.id, c.displayName, c.baseUrl)),
    initialValues: defaultSelected,
    maxItems: visibleItems(),
    required: true,
  });

  if (p.isCancel(choice)) return null;
  const selected = choice as string[];
  activeSourceIds = selected;
  savePrefs({ ...prefs, enabledSources: selected });
  return selected;
}

function liveCount(events: LiveEvent[]): number {
  return events.filter((e) => e.isLive).length;
}

function sortEvents(events: LiveEvent[]): LiveEvent[] {
  return [...events].sort((a, b) => {
    if (a.isLive && !b.isLive) return -1;
    if (!a.isLive && b.isLive) return 1;
    if (a.date !== b.date) return (a.date || "9999").localeCompare(b.date || "9999");
    return a.time.localeCompare(b.time);
  });
}

async function openVlc(url: string): Promise<void> {
  const vlcPaths = [
    "/Applications/VLC.app/Contents/MacOS/VLC",
    "/usr/bin/vlc",
    "/usr/local/bin/vlc",
    "vlc",
  ];
  for (const vlc of vlcPaths) {
    try {
      const proc = Bun.spawn([vlc, url], { stdout: "ignore", stderr: "ignore", stdin: "ignore" });
      await new Promise((r) => setTimeout(r, 500));
      if (proc.exitCode === null) {
        console.log(`\n▶  Opened VLC: ${url}\n`);
        return;
      }
    } catch {
      // try next
    }
  }
  console.error("\n✗ Could not find VLC. Install it or open this URL manually:");
  console.error(`  ${url}\n`);
}

async function openBrowser(url: string): Promise<void> {
  const openers = process.platform === "darwin" ? ["open"] : ["xdg-open", "sensible-browser"];
  for (const opener of openers) {
    try {
      Bun.spawn([opener, url], { stdout: "ignore", stderr: "ignore", stdin: "ignore" });
      console.log(`\n🌐  Opened in browser: ${url}\n`);
      return;
    } catch {
      // try next
    }
  }
  console.log(`\n🌐  Open this URL in your browser:\n  ${url}\n`);
}

// ─── Config-driven stream preparation ─────────────────────────────────────────

const config: LiveTvConfig = loadConfig();

function streamOptions() {
  return {
    languages: effectiveLanguages(config),
    probe: config.experimental.hlsProbe && !process.argv.includes("--no-probe"),
    hideDead: config.streams.hideDead,
  };
}

function getStreams(links: Parameters<typeof prepareStreams>[0]): Promise<PreparedStreams> {
  return prepareStreams(links, streamOptions());
}

// ─── Non-interactive commands ─────────────────────────────────────────────────

async function cmdList(flags: { sport?: string; date?: string; sources?: string[] } = {}) {
  let events = await fetchEvents(flags.sources);

  if (flags.sport) {
    const q = flags.sport.toLowerCase();
    events = events.filter((e) => {
      const cat = categorizeEvent(e.sport).toLowerCase();
      return cat.includes(q) || e.sport.toLowerCase().includes(q);
    });
  }

  if (flags.date) {
    const today = new Date().toISOString().slice(0, 10);
    if (flags.date === "today") {
      events = events.filter((e) => !e.date || e.date === today);
    } else if (flags.date === "tomorrow") {
      const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
      events = events.filter((e) => e.date === tomorrow);
    } else {
      events = events.filter((e) => e.date === flags.date);
    }
  }

  console.log(JSON.stringify(events, null, 2));
}

async function cmdWatch(eventId: string) {
  const detail = await fetchEventDetail(normalizeEventId(eventId));
  if (!detail) {
    console.error(`Event ${eventId} not found`);
    process.exit(1);
  }
  // Best ranked directly playable stream (preferred language, alive, best quality).
  const { streams } = await getStreams(detail.streams);
  const direct = streams.find((s) => !s.isExternal && !s.url.startsWith("acestream://"));
  if (direct) {
    const tags = streamTags(direct);
    console.log(`${direct.name}${tags ? `  ${tags}` : ""}`);
    await openVlc(direct.url);
    return;
  }
  const browserUrl = bestBrowserUrl(detail.streams);
  if (browserUrl) {
    console.log("No AceStream/YouTube found — opening web embed in browser:");
    await openBrowser(browserUrl);
    return;
  }
  console.error("No playable stream found for this event");
  process.exit(1);
}

async function cmdStreams(eventId: string) {
  const detail = await fetchEventDetail(normalizeEventId(eventId));
  if (!detail) {
    console.error(`Event ${eventId} not found`);
    process.exit(1);
  }
  const { streams } = await getStreams(detail.streams);
  console.log(JSON.stringify(streams, null, 2));
}

async function cmdVersion() {
  console.log(`livetv ${VERSION}`);
  const newer = await checkForUpdate().catch(() => null);
  if (newer) console.log(`A newer version is available: ${newer} — run \`livetv update\``);
}

async function cmdUpdate(checkOnly: boolean) {
  let release: Awaited<ReturnType<typeof fetchLatestRelease>>;
  try {
    release = await fetchLatestRelease(10_000);
  } catch (err) {
    console.error(`Could not check GitHub releases: ${(err as Error).message}`);
    process.exit(1);
  }
  if (compareVersions(release.version, VERSION) <= 0) {
    console.log(`livetv ${VERSION} is up to date (latest release: ${release.tag}).`);
    return;
  }
  console.log(`New version available: ${VERSION} → ${release.version}\n  ${release.url}`);
  if (checkOnly) return;

  if (isDevRuntime()) {
    console.log("\nRunning from source (bun) — update with: git pull && bun install");
    return;
  }
  if (process.platform === "win32") {
    console.log(
      `\nOn Windows, rerun the installer in PowerShell:\n  irm https://raw.githubusercontent.com/${releaseRepo()}/main/scripts/install-livetv.ps1 | iex`,
    );
    return;
  }

  const spin = p.spinner();
  spin.start(`Downloading ${release.tag}…`);
  try {
    const result = await selfUpdate(release);
    spin.stop(`Updated ${result.from} → ${result.to}`);
    for (const f of result.replaced) console.log(`  ${f}`);
  } catch (err) {
    spin.stop("Update failed");
    console.error((err as Error).message);
    process.exit(1);
  }
}

async function pickDefaultSport(): Promise<void> {
  const prefs = loadPrefs();
  const choice = await p.select({
    message: "Default sport category (shown first in interactive mode):",
    options: [
      option<string | null>(null, "(none — show all sports)", "No preference set"),
      ...CATEGORIES.map(({ name, emoji }) =>
        option<string | null>(
          name,
          `${emoji} ${name}`,
          prefs.defaultCategory === name ? "current default" : undefined,
        ),
      ),
    ],
    maxItems: visibleItems(),
  });
  if (p.isCancel(choice)) return;
  savePrefs({ ...prefs, defaultCategory: choice as string | null });
  p.log.success(`Default sport: ${choice ?? "none"}`);
}

/** Edit a comma-separated list in a text prompt. Returns null on cancel. */
async function editList(message: string, current: string[], placeholder: string) {
  const input = await p.text({
    message,
    placeholder,
    initialValue: current.join(", "),
  });
  if (p.isCancel(input)) return null;
  return (input ?? "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
}

function onOff(v: boolean): string {
  return v ? "on" : "off";
}

async function cmdConfig() {
  p.intro(`live-tv — Settings  (${configPath()})`);

  for (;;) {
    const langs = config.languages.length
      ? config.languages.join(", ")
      : `auto: ${effectiveLanguages(config).join(", ")}`;
    const choice = await p.select({
      message: "What do you want to change?",
      options: [
        option("sport", "🏅 Default sport", loadPrefs().defaultCategory ?? "none"),
        option("languages", "🗣  Preferred stream languages", langs),
        option("teams", "★ Favourite teams", `${config.favorites.teams.length} set`),
        option(
          "leagues",
          "★ Favourite leagues / competitions",
          `${config.favorites.leagues.length} set`,
        ),
        option(
          "notify",
          "🔔 Notify before favourite matches",
          `${config.notify.minutesBefore} min`,
        ),
        option(
          "probe",
          "🧪 Check HLS quality and liveness (experimental)",
          onOff(config.experimental.hlsProbe),
        ),
        option("dead", "🚫 Hide offline streams", onOff(config.streams.hideDead)),
        option("done", "✓  Done"),
      ],
      maxItems: visibleItems(),
    });
    if (p.isCancel(choice) || choice === "done") break;

    if (choice === "sport") {
      await pickDefaultSport();
      continue;
    } else if (choice === "languages") {
      const list = await editList(
        "Preferred languages, most wanted first (codes or names, empty = system):",
        config.languages,
        "pl, en",
      );
      if (list === null) continue;
      const parsed = parseLanguageList(list);
      const unknown = list.filter((x) => parseLanguageList([x]).length === 0);
      if (unknown.length) p.log.warn(`Ignored unknown language(s): ${unknown.join(", ")}`);
      config.languages = parsed;
    } else if (choice === "teams") {
      const list = await editList(
        "Favourite teams (comma-separated):",
        config.favorites.teams,
        "Legia, Real Madrid",
      );
      if (list === null) continue;
      config.favorites.teams = list;
    } else if (choice === "leagues") {
      const list = await editList(
        "Favourite leagues or competitions (comma-separated, matched as text):",
        config.favorites.leagues,
        "Ekstraklasa, Champions League, NBA",
      );
      if (list === null) continue;
      config.favorites.leagues = list;
    } else if (choice === "notify") {
      const input = await p.text({
        message: "Minutes before kick-off to notify (used by `livetv notify`):",
        initialValue: String(config.notify.minutesBefore),
        validate: (v) => (/^\d+$/.test((v ?? "").trim()) ? undefined : "Enter a whole number"),
      });
      if (p.isCancel(input)) continue;
      config.notify.minutesBefore = parseInt(input, 10);
    } else if (choice === "probe") {
      config.experimental.hlsProbe = !config.experimental.hlsProbe;
    } else if (choice === "dead") {
      config.streams.hideDead = !config.streams.hideDead;
    }
    saveConfig(config);
    p.log.success("Saved.");
  }

  p.outro(`Settings file: ${configPath()}`);
}

function printConfig() {
  console.log(`# ${configPath()}`);
  console.log(JSON.stringify(config, null, 2));
  if (config.languages.length === 0) {
    console.log(`# languages: auto → ${effectiveLanguages(config).join(", ")}`);
  }
}

// ─── Favourites & notifications ───────────────────────────────────────────────

function cmdFav(sub: string | undefined, rest: string[]) {
  const usage =
    "Usage: livetv fav list\n       livetv fav add team|league <name>\n       livetv fav rm team|league <name>";
  if (!sub || sub === "list") {
    const { teams, leagues } = config.favorites;
    console.log(`Teams:   ${teams.length ? teams.join(", ") : "(none)"}`);
    console.log(`Leagues: ${leagues.length ? leagues.join(", ") : "(none)"}`);
    return;
  }
  const [kind, ...nameParts] = rest;
  const name = nameParts.join(" ").trim();
  const key =
    kind === "team" || kind === "teams"
      ? "teams"
      : kind === "league" || kind === "leagues"
        ? "leagues"
        : null;
  if ((sub !== "add" && sub !== "rm" && sub !== "remove") || !key || !name) {
    console.error(usage);
    process.exit(1);
  }
  const list = config.favorites[key];
  config.favorites[key] = sub === "add" ? addFavorite(list, name) : removeFavorite(list, name);
  if (config.favorites[key].length === list.length) {
    console.log(
      sub === "add" ? `"${name}" is already a favourite.` : `"${name}" was not a favourite.`,
    );
    return;
  }
  saveConfig(config);
  console.log(`${sub === "add" ? "Added" : "Removed"} ${key.slice(0, -1)} "${name}".`);
}

function startsIn(event: LiveEvent, now = Date.now()): string {
  if (!event.startsAt) return "soon";
  const min = Math.round((Date.parse(event.startsAt) - now) / 60_000);
  return min <= 0 ? "now" : `in ${min} min`;
}

async function notifyOnce(sources: string[], notified: Map<string, number>): Promise<number> {
  const events = await fetchEvents(sources);
  const due = upcomingFavorites(events, config.favorites, config.notify.minutesBefore);
  let sent = 0;
  for (const e of due) {
    if (notified.has(e.id)) continue;
    const fav = matchFavorite(e, config.favorites);
    const title = `★ ${e.name}`;
    const body = `Starts ${startsIn(e)}${e.time ? ` (${e.time})` : ""} · ${e.sport}${fav ? ` · ${fav}` : ""}`;
    const ok = await sendNotification(title, body);
    console.log(
      `${new Date().toLocaleTimeString()}  ${ok ? "🔔" : "(no notifier)"} ${title} — ${body}`,
    );
    notified.set(e.id, Date.now());
    sent++;
  }
  saveNotified(notified);
  return sent;
}

async function cmdNotify(once: boolean, intervalMin: number) {
  const { teams, leagues } = config.favorites;
  if (teams.length + leagues.length === 0) {
    console.error(
      "No favourites yet. Add some first, e.g.:\n  livetv fav add team Legia\n  livetv fav add league Ekstraklasa",
    );
    process.exit(1);
  }
  const sources = nonInteractiveSources();
  const notified = loadNotified();
  if (once) {
    await notifyOnce(sources, notified);
    return;
  }
  console.log(
    `Watching ${teams.length} team(s) and ${leagues.length} league(s); alerting ${config.notify.minutesBefore} min before kick-off. ` +
      `Checking every ${intervalMin} min — Ctrl+C to stop.`,
  );
  for (;;) {
    try {
      await notifyOnce(sources, notified);
    } catch (err) {
      console.error(`check failed: ${(err as Error).message}`);
    }
    await new Promise((r) => setTimeout(r, intervalMin * 60_000));
  }
}

// ─── Interactive helpers ───────────────────────────────────────────────────────

/** Ask the user to pick a sport category. Returns category name, "all", or "config". */
async function pickSport(
  allEvents: LiveEvent[],
  prefs: ReturnType<typeof loadPrefs>,
): Promise<string | null> {
  const byCategory = groupByCategory(allEvents);

  const categoryOrder = [...byCategory.keys()];
  if (prefs.defaultCategory && byCategory.has(prefs.defaultCategory)) {
    const idx = categoryOrder.indexOf(prefs.defaultCategory);
    if (idx > 0) {
      categoryOrder.splice(idx, 1);
      categoryOrder.unshift(prefs.defaultCategory);
    }
  }

  const options: SelectOption<string>[] = [
    option("all", `📋 All sports  (${allEvents.length} events, ${liveCount(allEvents)} live)`),
    ...categoryOrder.map((catName) => {
      const events = byCategory.get(catName)!;
      const live = liveCount(events);
      const emoji = CATEGORIES.find((c) => c.name === catName)?.emoji ?? "🏅";
      const isDefault = catName === prefs.defaultCategory;
      return option(
        catName,
        `${emoji} ${catName}  (${events.length} events${live > 0 ? `, ${live} live` : ""})`,
        isDefault ? "★ your default" : undefined,
      );
    }),
    option("config", "⚙  Preferences", "set a default sport"),
  ];

  const choice = await p.select({
    message: "Filter by sport:",
    options,
    maxItems: visibleItems(),
  });
  if (p.isCancel(choice)) return null;
  return choice as string;
}

/** Ask the user to pick a day. Returns ISO date string, "all", "undated", or null on cancel. */
async function pickDay(events: LiveEvent[]): Promise<string | null> {
  const byDate = groupByDate(events);
  const todayStr = new Date().toISOString().slice(0, 10);
  const sortedDates = [...byDate.keys()].filter(Boolean).sort();

  const options: SelectOption<string>[] = [
    option("all", `📅 All days  (${events.length} events, ${liveCount(events)} live)`),
  ];

  const undated = byDate.get("") ?? [];
  if (undated.length > 0) {
    options.push(option("undated", `📅 No date / live now  (${undated.length} events)`));
  }

  for (const d of sortedDates) {
    const isToday = d === todayStr;
    const dayEvents = isToday ? filterByDay(events, d) : byDate.get(d)!;
    const live = liveCount(dayEvents);
    const label = isToday ? `📅 Today  — ${d}` : `📅 ${dayLabel(d)}  — ${d}`;
    options.push(
      option(d, `${label}  (${dayEvents.length} events${live > 0 ? `, ${live} live` : ""})`),
    );
  }

  const choice = await p.select({
    message: "Filter by day:",
    options,
    maxItems: visibleItems(),
  });
  if (p.isCancel(choice)) return null;
  return choice as string;
}

/**
 * Optional text search when the list is large.
 * Returns { events, query } — null on cancel.
 */
async function maybeSearch(
  events: LiveEvent[],
  threshold = 100,
): Promise<{ events: LiveEvent[]; query: string } | null> {
  if (events.length <= threshold) return { events, query: "" };

  const input = await p.text({
    message: `${events.length} events — search by name or sport (leave blank to show all):`,
    placeholder: "e.g. Premier League or Manchester",
  });
  if (p.isCancel(input)) return null;
  const q = (input ?? "").trim();
  if (!q) return { events, query: "" };

  return {
    events: events.filter(
      (e) =>
        e.name.toLowerCase().includes(q.toLowerCase()) ||
        e.sport.toLowerCase().includes(q.toLowerCase()),
    ),
    query: q,
  };
}

async function pickEvent(events: LiveEvent[]): Promise<LiveEvent | null> {
  if (events.length === 0) {
    p.log.warn("No events match the selected filters.");
    return null;
  }

  const sorted = pinFavorites(sortEvents(events), config.favorites);
  const favCount = sorted.filter((e) => isFavorite(e, config.favorites)).length;
  const choice = await p.select({
    message: `Select an event  (${sorted.length} shown${favCount ? `, ★ ${favCount} favourite` : ""}):`,
    options: sorted.map((e) => option(e.id, formatEvent(e, isFavorite(e, config.favorites)))),
    maxItems: visibleItems(),
  });

  if (p.isCancel(choice)) return null;
  return sorted.find((e) => e.id === choice) ?? null;
}

async function pickStream(event: LiveEvent, aceAvailable: boolean): Promise<void> {
  const spin = p.spinner();
  spin.start("Fetching stream links…");

  let detail: Awaited<ReturnType<typeof fetchEventDetail>>;
  try {
    detail = await fetchEventDetail(event.id, event.alsoOn);
    const sources = 1 + (event.alsoOn?.length ?? 0);
    spin.stop(
      detail
        ? `Found ${detail.streams.length} stream(s)${sources > 1 ? ` from ${sources} sources` : ""}`
        : "No detail found",
    );
  } catch (err) {
    spin.stop("Failed to fetch streams");
    p.log.error(String(err));
    return;
  }

  if (!detail || detail.streams.length === 0) {
    p.log.warn("No streams available yet. Check back closer to event start time.");
    return;
  }

  const opts = streamOptions();
  const hasWebEmbeds = detail.streams.some((s) => s.type === "webplayer");
  if (hasWebEmbeds) {
    spin.start(
      opts.probe ? "Extracting and checking HLS streams…" : "Extracting HLS from web embeds…",
    );
  }
  const { streams: resolved, hiddenDead } = await prepareStreams(detail.streams, opts);
  if (hasWebEmbeds) {
    spin.stop(hiddenDead > 0 ? `Done — hid ${hiddenDead} offline stream(s)` : "Done");
  }

  const streamChoice = await p.select({
    message: `Select a stream  (languages: ${opts.languages.join(", ")}):`,
    options: resolved.map((s, i) => {
      const tags = streamTags(s);
      const icon = s.isExternal ? "🌐" : s.status === "ok" ? "✅" : "▶ ";
      return option(i, `${icon} ${s.name}${tags ? `  ${tags}` : ""}`, s.description);
    }),
    maxItems: visibleItems(),
  });

  if (p.isCancel(streamChoice)) {
    p.cancel("Cancelled.");
    return;
  }

  const chosen = resolved[streamChoice as number];

  if (chosen.isExternal) {
    await openBrowser(chosen.url);
  } else if (chosen.url.startsWith("acestream://")) {
    if (!aceAvailable) {
      p.log.warn("AceStream engine not running — trying system acestream:// URI handler…");
      await openBrowser(chosen.url);
    } else {
      const hash = chosen.url.replace("acestream://", "");
      await openVlc(aceStreamUrl(hash));
    }
  } else {
    await openVlc(chosen.url);
  }

  p.outro("Enjoy the match!");
}

// Shared startup: check AceStream + fetch events
async function startup(
  sourceIds: string[],
): Promise<{ aceAvailable: boolean; allEvents: LiveEvent[] }> {
  const aceAvailable = await isAceEngineAvailable();
  if (!aceAvailable) {
    p.log.warn(
      "AceStream engine not detected at localhost:6878.\n" +
        "  Most streams require it. Start it with:\n" +
        "  docker compose up -d",
    );
  }

  const spin = p.spinner();
  spin.start("Fetching events…");
  let allEvents: LiveEvent[];
  try {
    allEvents = await fetchEvents(sourceIds);
    spin.stop(`Loaded ${allEvents.length} events from ${sourceIds.join(", ")}`);
  } catch (err) {
    spin.stop("Failed to fetch events");
    p.log.error(String(err));
    process.exit(1);
  }

  if (allEvents.length === 0) {
    p.log.warn("No events found.");
    process.exit(0);
  }

  return { aceAvailable, allEvents };
}

// ─── Interactive mode ─────────────────────────────────────────────────────────

async function runWithPreset(preset: FilterPreset, sourceIds: string[]): Promise<void> {
  p.intro(`live-tv  —  ${describePreset(preset)}`);

  const { aceAvailable, allEvents } = await startup(sourceIds);
  const filtered = applyPreset(allEvents, preset);

  if (filtered.length === 0) {
    p.log.warn(
      "No events match this preset. The schedule may have changed.\n" +
        "  Run without --preset to browse fresh events.",
    );
    process.exit(0);
  }

  // Show the preset code again so the user can copy it easily
  p.log.info(
    `💾 Preset  ${describePreset(preset)}\n` + `   livetv --preset ${encodePreset(preset)}`,
  );

  const event = await pickEvent(filtered);
  if (!event) {
    p.cancel("Cancelled.");
    process.exit(0);
  }

  await pickStream(event, aceAvailable);
}

/** Start the daily new-version check in the background; show the result later. */
function startUpdateCheck(): () => void {
  let newer: string | null = null;
  checkForUpdate()
    .then((v) => {
      newer = v;
    })
    .catch(() => {});
  return () => {
    if (newer)
      p.log.info(`⬆  livetv ${newer} is available (you have ${VERSION}) — run: livetv update`);
  };
}

async function interactive(): Promise<void> {
  p.intro(`live-tv ${VERSION} — Sports Stream Picker`);
  const showUpdateNotice = startUpdateCheck();

  const prefs = loadPrefs();
  const sourceIds = await pickSources(prefs);
  if (!sourceIds) {
    p.cancel("Cancelled.");
    process.exit(0);
  }

  const { aceAvailable, allEvents } = await startup(sourceIds);
  showUpdateNotice();

  // ── Step 1: Sport filter ──────────────────────────────────────────────────

  const sportChoice = await pickSport(allEvents, prefs);
  if (!sportChoice) {
    p.cancel("Cancelled.");
    process.exit(0);
  }
  if (sportChoice === "config") {
    await cmdConfig();
    process.exit(0);
  }

  const sportFiltered =
    sportChoice === "all" ? allEvents : (groupByCategory(allEvents).get(sportChoice) ?? allEvents);

  // ── Step 2: Day filter ────────────────────────────────────────────────────

  const dayChoice = await pickDay(sportFiltered);
  if (!dayChoice) {
    p.cancel("Cancelled.");
    process.exit(0);
  }

  let filtered = filterByDay(sportFiltered, dayChoice);

  // ── Step 3: Optional search ───────────────────────────────────────────────

  const searchResult = await maybeSearch(filtered);
  if (!searchResult) {
    p.cancel("Cancelled.");
    process.exit(0);
  }
  filtered = searchResult.events;

  // ── Preset code ───────────────────────────────────────────────────────────

  const preset: FilterPreset = {
    sport: sportChoice,
    day: dayChoice,
    ...(searchResult.query ? { search: searchResult.query } : {}),
  };
  p.log.info(`💾 Save as preset:\n   livetv --preset ${encodePreset(preset)}`);

  // ── Step 4: Event picker ──────────────────────────────────────────────────

  const event = await pickEvent(filtered);
  if (!event) {
    p.cancel("Cancelled.");
    process.exit(0);
  }

  // ── Step 5: Stream picker ─────────────────────────────────────────────────

  await pickStream(event, aceAvailable);
}

// ─── Entry point ─────────────────────────────────────────────────────────────

const [, , command, ...args] = process.argv;

function parseFlag(flag: string): string | undefined {
  const idx = args.indexOf(flag);
  return idx !== -1 ? args[idx + 1] : undefined;
}

/** Non-interactive sources: --sources / LIVE_TV_SOURCES, else saved prefs, else all. */
function nonInteractiveSources(): string[] {
  if (activeSourceIds.length > 0) return activeSourceIds;
  const saved = loadPrefs().enabledSources;
  return saved && saved.length > 0 ? parseSourceIds(saved.join(",")) : parseSourceIds(undefined);
}

if (command === "--preset" && args[0]) {
  const preset = decodePreset(args[0]);
  if (!preset) {
    console.error("Invalid preset code. Run `livetv help` for usage.");
    process.exit(1);
  }
  await runWithPreset(preset, nonInteractiveSources());
} else if (command === "--help" || command === "-h") {
  cmdHelp();
} else if (command === "--version" || command === "-v" || command === "version") {
  await cmdVersion();
} else if (command === "update") {
  await cmdUpdate(args.includes("--check"));
} else {
  switch (command) {
    case "list":
      await cmdList({
        sport: parseFlag("--sport"),
        date: parseFlag("--date"),
        sources: activeSourceIds.length > 0 ? activeSourceIds : undefined,
      });
      break;
    case "watch":
      if (!args[0]) {
        console.error("Usage: livetv watch <event-id>\nRun `livetv help` for all commands.");
        process.exit(1);
      }
      await cmdWatch(args[0]);
      break;
    case "streams":
      if (!args[0]) {
        console.error("Usage: livetv streams <event-id>\nRun `livetv help` for all commands.");
        process.exit(1);
      }
      await cmdStreams(args[0]);
      break;
    case "config":
      if (args[0] === "path") console.log(configPath());
      else if (args[0] === "show") printConfig();
      else await cmdConfig();
      break;
    case "fav":
    case "favorites":
      cmdFav(args[0], args.slice(1));
      break;
    case "notify": {
      const interval = parseInt(parseFlag("--interval") ?? "5", 10);
      await cmdNotify(
        args.includes("--once"),
        Number.isFinite(interval) && interval > 0 ? interval : 5,
      );
      break;
    }
    case "help":
      cmdHelp();
      break;
    default:
      // Source picker is shown unless --sources / LIVE_TV_SOURCES was given.
      await interactive();
  }
}
