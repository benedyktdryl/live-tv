/**
 * Minimal two-step @clack prompt used by scripts/tty-smoke.py to check that the
 * Bun runtime does not write anything between a keypress and clack's redraw.
 */
import * as p from "@clack/prompts";

p.intro("tty-smoke");
await p.select({
  message: "First:",
  options: [
    { value: 1, label: "one" },
    { value: 2, label: "two" },
  ],
});
await p.select({
  message: "Second:",
  options: [
    { value: 1, label: "one" },
    { value: 2, label: "two" },
  ],
});
p.outro("ok");
