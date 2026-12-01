/**
 * Terminal-safe label helpers.
 *
 * Interactive prompts redraw by moving the cursor up N lines. If a label wraps
 * (too wide) or its width is miscounted (flag emoji, variation selectors), the
 * redraw drifts and old frames stay on screen as duplicated lists. Keeping every
 * label on exactly one terminal row avoids that.
 */

const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });

/** Regional-indicator flag pairs (🇶🇦) and emoji variation selectors render inconsistently. */
const FLAG_RE = /[\u{1F1E6}-\u{1F1FF}]{2}/gu;
const VARIATION_SELECTOR_RE = /[︎️]/g;

/** Display width of a string in terminal columns. */
export function displayWidth(text: string): number {
  return Bun.stringWidth(text);
}

/** Remove characters whose terminal width is unreliable and collapse whitespace. */
export function sanitizeLabel(text: string): string {
  return text.replace(FLAG_RE, "").replace(VARIATION_SELECTOR_RE, "").replace(/\s+/g, " ").trim();
}

/** Truncate to at most `maxWidth` columns, appending "…" when cut. */
export function truncateToWidth(text: string, maxWidth: number): string {
  if (maxWidth <= 0) return "";
  if (displayWidth(text) <= maxWidth) return text;
  if (maxWidth === 1) return "…";

  let out = "";
  let width = 0;
  for (const { segment } of segmenter.segment(text)) {
    const w = displayWidth(segment);
    if (width + w > maxWidth - 1) break;
    out += segment;
    width += w;
  }
  return `${out.trimEnd()}…`;
}

/** Sanitize and fit a label onto a single terminal row. */
export function fitLabel(text: string, maxWidth: number): string {
  return truncateToWidth(sanitizeLabel(text), maxWidth);
}
