import { describe, expect, test } from "bun:test";
import { displayWidth, fitLabel, sanitizeLabel, truncateToWidth } from "./text.js";

describe("sanitizeLabel", () => {
  test("strips flag emoji and variation selectors, collapses whitespace", () => {
    expect(sanitizeLabel("⚽🇶🇦 FIFA U-17   World Cup")).toBe("⚽ FIFA U-17 World Cup");
    expect(sanitizeLabel("❤️ Love")).toBe("❤ Love");
  });
});

describe("truncateToWidth", () => {
  test("leaves short strings untouched", () => {
    expect(truncateToWidth("abc", 10)).toBe("abc");
  });

  test("cuts long strings and appends an ellipsis within the width", () => {
    const out = truncateToWidth("Manchester United vs Liverpool", 12);
    expect(out.endsWith("…")).toBe(true);
    expect(displayWidth(out)).toBeLessThanOrEqual(12);
  });

  test("counts wide characters by column width", () => {
    const out = truncateToWidth("🔴🔴🔴🔴🔴", 5);
    expect(displayWidth(out)).toBeLessThanOrEqual(5);
  });

  test("handles tiny widths", () => {
    expect(truncateToWidth("abcdef", 0)).toBe("");
    expect(truncateToWidth("abcdef", 1)).toBe("…");
  });
});

describe("fitLabel", () => {
  test("every label fits on one row", () => {
    const label =
      "[DaddyLive (DLHD)]  Tomorrow  12:30  ⚽🇶🇦 FIFA U-17 World Cup | Qatar | 19 November – 13 December 2026  (Soccer)";
    expect(displayWidth(fitLabel(label, 80))).toBeLessThanOrEqual(80);
  });
});
