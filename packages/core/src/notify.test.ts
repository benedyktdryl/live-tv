import { describe, expect, test } from "bun:test";
import { notificationCommand } from "./notify.js";

describe("notificationCommand", () => {
  test("macOS escapes quotes for AppleScript", () => {
    const cmd = notificationCommand('★ "A" – B', "Starts in 10 min", "darwin")!;
    expect(cmd[0]).toBe("osascript");
    expect(cmd[2]).toContain('with title "★ \\"A\\" – B"');
  });

  test("Linux uses notify-send, Windows PowerShell", () => {
    expect(notificationCommand("t", "b", "linux")).toEqual([
      "notify-send",
      "--app-name=livetv",
      "t",
      "b",
    ]);
    const win = notificationCommand("it's", "b", "win32")!;
    expect(win[0]).toBe("powershell");
    expect(win[3]).toContain("'it''s'");
  });
});
