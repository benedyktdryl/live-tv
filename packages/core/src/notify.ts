/**
 * Desktop notifications for favourite matches (`livetv notify`).
 */
import { readJsonFile, statePath, writeJsonFile } from "./config.js";

/** AppleScript string literal. */
function osaString(s: string): string {
  return `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

/** PowerShell single-quoted literal. */
function psString(s: string): string {
  return `'${s.replace(/'/g, "''")}'`;
}

/** The command that shows a notification on this OS, or null if unsupported. */
export function notificationCommand(
  title: string,
  body: string,
  platform: NodeJS.Platform = process.platform,
): string[] | null {
  if (platform === "darwin") {
    return [
      "osascript",
      "-e",
      `display notification ${osaString(body)} with title ${osaString(title)} sound name "Glass"`,
    ];
  }
  if (platform === "win32") {
    const script = [
      "Add-Type -AssemblyName System.Windows.Forms",
      "$n = New-Object System.Windows.Forms.NotifyIcon",
      "$n.Icon = [System.Drawing.SystemIcons]::Information",
      "$n.Visible = $true",
      `$n.ShowBalloonTip(10000, ${psString(title)}, ${psString(body)}, 'Info')`,
      "Start-Sleep -Seconds 10",
      "$n.Dispose()",
    ].join("; ");
    return ["powershell", "-NoProfile", "-Command", script];
  }
  return ["notify-send", "--app-name=livetv", title, body];
}

/** Show a desktop notification; returns false when no notifier is available. */
export async function sendNotification(title: string, body: string): Promise<boolean> {
  const cmd = notificationCommand(title, body);
  if (!cmd) return false;
  try {
    const proc = Bun.spawn(cmd, { stdout: "ignore", stderr: "ignore", stdin: "ignore" });
    // Windows keeps the tray icon alive for a while; don't block on it.
    if (process.platform === "win32") return true;
    return (await proc.exited) === 0;
  } catch {
    return false;
  }
}

const NOTIFIED_FILE = "notified.json";
const KEEP_MS = 2 * 24 * 60 * 60 * 1000;

/** Event ids already announced, with when — survives restarts and `--once` runs. */
export function loadNotified(now = Date.now()): Map<string, number> {
  const raw = readJsonFile<Record<string, number>>(statePath(NOTIFIED_FILE)) ?? {};
  return new Map(Object.entries(raw).filter(([, at]) => now - at < KEEP_MS));
}

export function saveNotified(notified: Map<string, number>): void {
  try {
    writeJsonFile(statePath(NOTIFIED_FILE, true), Object.fromEntries(notified));
  } catch {
    // best effort
  }
}
