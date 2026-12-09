/**
 * User configuration (config.json) and where it lives.
 *
 * Standard per-OS locations:
 *   Linux    $XDG_CONFIG_HOME/live-tv   (default ~/.config/live-tv)
 *   macOS    ~/Library/Application Support/live-tv
 *   Windows  %APPDATA%\live-tv
 * $LIVETV_CONFIG_DIR overrides all of them (e.g. a mounted dir in a container),
 * and $XDG_CONFIG_HOME is honoured on macOS too when set.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseLanguageList, systemLanguages } from "./language.js";

export interface LiveTvConfig {
  /** Preferred commentary languages, most wanted first (ISO 639-1). Empty = system locale + English. */
  languages: string[];
  favorites: {
    /** Team names; matched against both sides of "A vs B" like the cross-source merge. */
    teams: string[];
    /** League / competition / sport substrings ("Premier League", "Ekstraklasa", "NBA"). */
    leagues: string[];
  };
  notify: {
    /** `livetv notify` alerts this many minutes before a favourite starts. */
    minutesBefore: number;
  };
  streams: {
    /** Hide streams whose HLS playlist does not answer (needs the probe below). */
    hideDead: boolean;
  };
  experimental: {
    /**
     * Fetch each resolved HLS playlist to read its resolution/bitrate and check
     * that it is alive. Adds a few seconds before the stream list. On by default.
     */
    hlsProbe: boolean;
  };
}

export const DEFAULT_CONFIG: LiveTvConfig = {
  languages: [],
  favorites: { teams: [], leagues: [] },
  notify: { minutesBefore: 15 },
  streams: { hideDead: true },
  experimental: { hlsProbe: true },
};

type Env = Record<string, string | undefined>;

export function configDir(
  env: Env = process.env,
  platform: NodeJS.Platform = process.platform,
  home = os.homedir(),
): string {
  if (env.LIVETV_CONFIG_DIR) return env.LIVETV_CONFIG_DIR;
  if (env.XDG_CONFIG_HOME) return path.join(env.XDG_CONFIG_HOME, "live-tv");
  if (platform === "win32") {
    return path.join(env.APPDATA ?? path.join(home, "AppData", "Roaming"), "live-tv");
  }
  if (platform === "darwin") return path.join(home, "Library", "Application Support", "live-tv");
  return path.join(home, ".config", "live-tv");
}

/** Where v0.3 and older kept prefs/update state on every OS. */
export function legacyConfigDir(home = os.homedir()): string {
  return path.join(home, ".config", "live-tv");
}

export function configPath(env: Env = process.env): string {
  return path.join(configDir(env), "config.json");
}

/**
 * Path of a state file (prefs.json, update-check.json, …) in the config dir.
 * Falls back to the legacy ~/.config/live-tv copy for reading when the new one
 * does not exist yet, so upgrading keeps saved sources and default sport.
 */
export function statePath(name: string, forWrite = false): string {
  const current = path.join(configDir(), name);
  if (forWrite || fs.existsSync(current)) return current;
  const legacy = path.join(legacyConfigDir(), name);
  return fs.existsSync(legacy) ? legacy : current;
}

export function readJsonFile<T>(file: string): T | null {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as T;
  } catch {
    return null;
  }
}

export function writeJsonFile(file: string, data: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + "\n");
}

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const strings = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.trim() !== "") : [];

const bool = (v: unknown, fallback: boolean) => (typeof v === "boolean" ? v : fallback);

function envBool(v: string | undefined): boolean | undefined {
  if (v === undefined || v === "") return undefined;
  return !/^(0|false|no|off)$/i.test(v.trim());
}

/** Validate a parsed config.json, filling defaults; unknown keys are dropped. */
export function normalizeConfig(raw: unknown): LiveTvConfig {
  const r = isObj(raw) ? raw : {};
  const fav = isObj(r.favorites) ? r.favorites : {};
  const notify = isObj(r.notify) ? r.notify : {};
  const streams = isObj(r.streams) ? r.streams : {};
  const exp = isObj(r.experimental) ? r.experimental : {};
  const minutes = Number(notify.minutesBefore);
  return {
    languages: parseLanguageList(strings(r.languages)),
    favorites: { teams: strings(fav.teams), leagues: strings(fav.leagues) },
    notify: {
      minutesBefore:
        Number.isFinite(minutes) && minutes >= 0 ? minutes : DEFAULT_CONFIG.notify.minutesBefore,
    },
    streams: { hideDead: bool(streams.hideDead, DEFAULT_CONFIG.streams.hideDead) },
    experimental: { hlsProbe: bool(exp.hlsProbe, DEFAULT_CONFIG.experimental.hlsProbe) },
  };
}

/** Environment overrides, mainly for the Stremio add-on in a container. */
export function applyEnvOverrides(config: LiveTvConfig, env: Env = process.env): LiveTvConfig {
  const out = structuredClone(config);
  if (env.LIVETV_LANGUAGES) out.languages = parseLanguageList(env.LIVETV_LANGUAGES);
  const probe = envBool(env.LIVETV_HLS_PROBE);
  if (probe !== undefined) out.experimental.hlsProbe = probe;
  const hideDead = envBool(env.LIVETV_HIDE_DEAD_STREAMS);
  if (hideDead !== undefined) out.streams.hideDead = hideDead;
  return out;
}

export function loadConfig(env: Env = process.env): LiveTvConfig {
  return applyEnvOverrides(normalizeConfig(readJsonFile(configPath(env))), env);
}

export function saveConfig(config: LiveTvConfig, env: Env = process.env): string {
  const file = configPath(env);
  writeJsonFile(file, config);
  return file;
}

/** Configured languages, or system locale + English when none are set. */
export function effectiveLanguages(config: LiveTvConfig): string[] {
  return config.languages.length > 0 ? config.languages : systemLanguages();
}
