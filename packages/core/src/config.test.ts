import { describe, expect, test } from "bun:test";
import { applyEnvOverrides, configDir, DEFAULT_CONFIG, normalizeConfig } from "./config.js";

describe("configDir", () => {
  const home = "/home/u";
  test("per-OS standard locations", () => {
    expect(configDir({}, "linux", home)).toBe("/home/u/.config/live-tv");
    expect(configDir({}, "darwin", home)).toBe("/home/u/Library/Application Support/live-tv");
    expect(configDir({ APPDATA: "C:\\Users\\u\\AppData\\Roaming" }, "win32", home)).toContain(
      "live-tv",
    );
  });

  test("XDG_CONFIG_HOME and LIVETV_CONFIG_DIR override", () => {
    expect(configDir({ XDG_CONFIG_HOME: "/x" }, "linux", home)).toBe("/x/live-tv");
    expect(configDir({ XDG_CONFIG_HOME: "/x" }, "darwin", home)).toBe("/x/live-tv");
    expect(configDir({ LIVETV_CONFIG_DIR: "/config", XDG_CONFIG_HOME: "/x" }, "linux", home)).toBe(
      "/config",
    );
  });
});

describe("normalizeConfig", () => {
  test("missing or broken file gives defaults", () => {
    expect(normalizeConfig(null)).toEqual(DEFAULT_CONFIG);
    expect(normalizeConfig("nope")).toEqual(DEFAULT_CONFIG);
  });

  test("keeps valid values and drops junk", () => {
    const c = normalizeConfig({
      languages: ["Polish", "en", 3, "xx"],
      favorites: { teams: ["Legia", ""], leagues: "Ekstraklasa" },
      notify: { minutesBefore: -5 },
      experimental: { hlsProbe: false },
      unknown: true,
    });
    expect(c.languages).toEqual(["pl", "en"]);
    expect(c.favorites).toEqual({ teams: ["Legia"], leagues: [] });
    expect(c.notify.minutesBefore).toBe(15);
    expect(c.experimental.hlsProbe).toBe(false);
    expect(c.streams.hideDead).toBe(true);
    expect("unknown" in c).toBe(false);
  });
});

describe("applyEnvOverrides", () => {
  test("env wins over the file", () => {
    const c = applyEnvOverrides(DEFAULT_CONFIG, {
      LIVETV_LANGUAGES: "de,en",
      LIVETV_HLS_PROBE: "0",
      LIVETV_HIDE_DEAD_STREAMS: "false",
    });
    expect(c.languages).toEqual(["de", "en"]);
    expect(c.experimental.hlsProbe).toBe(false);
    expect(c.streams.hideDead).toBe(false);
    expect(DEFAULT_CONFIG.experimental.hlsProbe).toBe(true);
  });
});
