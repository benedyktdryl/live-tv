import { describe, expect, test } from "bun:test";
import {
  languageFromChannel,
  languageFromName,
  languageLabel,
  parseLanguageList,
  systemLanguages,
} from "./language.js";

describe("languageFromName", () => {
  test("names, native names and codes", () => {
    expect(languageFromName("English")).toBe("en");
    expect(languageFromName("polski")).toBe("pl");
    expect(languageFromName("Español")).toBe("es");
    expect(languageFromName("de")).toBe("de");
    expect(languageFromName("")).toBeNull();
    expect(languageFromName("Klingon")).toBeNull();
  });
});

describe("languageFromChannel", () => {
  test.each([
    ["TVP Sport Poland", "pl"],
    ["Polsat Sport Premium 1 Poland", "pl"],
    ["Canal+ Sport 3 Poland", "pl"],
    ["beIN SPORTS en Español", "es"],
    ["beIN Sports MENA English 1", "en"],
    ["beIN Sports MENA 1", "ar"],
    ["Sky Sports Main Event UK", "en"],
    ["Sky Sports+", "en"],
    ["Sky Sport Uno IT", "it"],
    ["Sky Sport Top Event DE", "de"],
    ["Sky Sport 8 NZ", "en"],
    ["RDS CA", "fr"],
    ["TSN1", "en"],
    ["ESPN4 Brazil", "pt"],
    ["ESPN Argentina", "es"],
    ["Star Sports Hindi IN", "hi"],
    ["Arena Sport 1 Serbia", "sr"],
    ["ČT Sport CZ", "cs"],
    ["МАТЧ! СТРАНА", "ru"],
    ["Fox Deportes", "es"],
    ["Ziggo Sport 1 NL", "nl"],
  ])("%s → %s", (channel, lang) => {
    expect(languageFromChannel(channel)).toBe(lang);
  });

  test("unknown channels stay unknown", () => {
    expect(languageFromChannel("Extra Stream CH-3")).toBeNull();
    expect(languageFromChannel("Backup Stream")).toBeNull();
    expect(languageFromChannel("beIN SPORTS 2")).toBeNull();
  });
});

describe("parseLanguageList / systemLanguages / languageLabel", () => {
  test("parses mixed lists and dedupes", () => {
    expect(parseLanguageList("pl, English,en ; xx")).toEqual(["pl", "en"]);
    expect(parseLanguageList(["Polish", "German"])).toEqual(["pl", "de"]);
  });

  test("system locale first, then English", () => {
    expect(systemLanguages("pl_PL.UTF-8")).toEqual(["pl", "en"]);
    expect(systemLanguages("en-US")).toEqual(["en"]);
  });

  test("label", () => {
    expect(languageLabel("pl")).toBe("🇵🇱 PL");
    expect(languageLabel(null)).toBe("");
  });
});
