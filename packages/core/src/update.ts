/**
 * Version info and self-update support.
 *
 * The single source of truth for the version is the root package.json; the
 * release workflow refuses to publish a tag that does not match it.
 */
import fs from "fs";
import os from "os";
import path from "path";
import pkg from "../../../package.json" with { type: "json" };

export const VERSION: string = pkg.version;

/** GitHub repository releases are published to (same override as the install scripts). */
export function releaseRepo(): string {
  return process.env.LIVETV_INSTALL_REPO?.trim() || "benedyktdryl/live-tv";
}

export interface ReleaseInfo {
  /** Tag name, e.g. "v0.3.0" */
  tag: string;
  /** Version without the leading "v", e.g. "0.3.0" */
  version: string;
  url: string;
  /** asset file name → download URL */
  assets: Record<string, string>;
}

/** Parse "v1.2.3" / "1.2.3" into numbers; pre-release suffixes are ignored. */
function parseVersion(v: string): number[] {
  return v
    .replace(/^v/i, "")
    .split(/[.+-]/)
    .slice(0, 3)
    .map((n) => parseInt(n, 10) || 0);
}

/** -1 when a < b, 0 when equal, 1 when a > b. */
export function compareVersions(a: string, b: string): number {
  const pa = parseVersion(a);
  const pb = parseVersion(b);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) < (pb[i] ?? 0) ? -1 : 1;
  }
  return 0;
}

/** Release archive name for a platform, matching scripts/install-livetv.* and release.yml. */
export function releaseAssetName(
  platform: NodeJS.Platform = process.platform,
  arch: string = process.arch,
): string | null {
  if (platform === "darwin" && arch === "arm64") return "livetv-darwin-arm64.tar.gz";
  if (platform === "darwin" && arch === "x64") return "livetv-darwin-x64.tar.gz";
  if (platform === "linux" && arch === "x64") return "livetv-linux-x64.tar.gz";
  if (platform === "win32" && arch === "x64") return "livetv-windows-x64.zip";
  return null;
}

export async function fetchLatestRelease(timeoutMs = 5000): Promise<ReleaseInfo> {
  const res = await fetch(`https://api.github.com/repos/${releaseRepo()}/releases/latest`, {
    headers: { Accept: "application/vnd.github+json", "User-Agent": "livetv-cli" },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`GitHub API returned HTTP ${res.status}`);
  const data = (await res.json()) as {
    tag_name: string;
    html_url: string;
    assets?: { name: string; browser_download_url: string }[];
  };
  return {
    tag: data.tag_name,
    version: data.tag_name.replace(/^v/i, ""),
    url: data.html_url,
    assets: Object.fromEntries((data.assets ?? []).map((a) => [a.name, a.browser_download_url])),
  };
}

// ─── Background update check (cached) ─────────────────────────────────────────

const CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;

interface UpdateCache {
  checkedAt: number;
  latest: string;
}

function cachePath(): string {
  return path.join(os.homedir(), ".config", "live-tv", "update-check.json");
}

function readCache(): UpdateCache | null {
  try {
    const c = JSON.parse(fs.readFileSync(cachePath(), "utf8")) as UpdateCache;
    return typeof c.checkedAt === "number" && typeof c.latest === "string" ? c : null;
  } catch {
    return null;
  }
}

function writeCache(c: UpdateCache): void {
  try {
    fs.mkdirSync(path.dirname(cachePath()), { recursive: true });
    fs.writeFileSync(cachePath(), JSON.stringify(c));
  } catch {
    // best effort
  }
}

/**
 * Returns the newer version available on GitHub, or null. Hits the network at
 * most once a day (cached in ~/.config/live-tv/update-check.json), never throws,
 * and is disabled by LIVETV_NO_UPDATE_CHECK=1.
 */
export async function checkForUpdate(
  opts: { force?: boolean; now?: number } = {},
): Promise<string | null> {
  if (process.env.LIVETV_NO_UPDATE_CHECK === "1" && !opts.force) return null;
  const now = opts.now ?? Date.now();
  const cached = readCache();
  let latest = cached?.latest ?? null;
  if (opts.force || !cached || now - cached.checkedAt > CHECK_INTERVAL_MS) {
    try {
      latest = (await fetchLatestRelease(opts.force ? 8000 : 2500)).version;
      writeCache({ checkedAt: now, latest });
    } catch {
      if (opts.force) throw new Error("Could not reach GitHub to check for updates");
    }
  }
  return latest && compareVersions(latest, VERSION) > 0 ? latest : null;
}

// ─── Self-update ──────────────────────────────────────────────────────────────

/** SHA-256 hex of a file. */
async function sha256(file: string): Promise<string> {
  const hasher = new Bun.CryptoHasher("sha256");
  hasher.update(await Bun.file(file).arrayBuffer());
  return hasher.digest("hex");
}

/** Pick the expected hash for `name` out of a SHA256SUMS file. */
export function expectedSha256(sums: string, name: string): string | null {
  for (const line of sums.split("\n")) {
    const [hash, file] = line.trim().split(/\s+\*?/);
    if (file === name && /^[a-f0-9]{64}$/i.test(hash)) return hash.toLowerCase();
  }
  return null;
}

/** True when running from `bun src/index.ts` rather than a compiled release binary. */
export function isDevRuntime(execPath = process.execPath): boolean {
  return /(^|[\\/])bun(\.exe)?$/i.test(execPath);
}

export interface UpdateResult {
  from: string;
  to: string;
  installDir: string;
  replaced: string[];
}

async function download(url: string, dest: string): Promise<void> {
  const res = await fetch(url, {
    headers: { "User-Agent": "livetv-cli" },
    signal: AbortSignal.timeout(5 * 60_000),
  });
  if (!res.ok) throw new Error(`Download failed (HTTP ${res.status}): ${url}`);
  // Read fully first: Bun.write(dest, response) stalls on large bodies (Bun 1.3).
  await Bun.write(dest, new Uint8Array(await res.arrayBuffer()));
}

/**
 * Download the latest release for this platform, verify its SHA-256 and replace
 * the installed `livetv` and `livetv-supervisor` binaries in place (macOS/Linux).
 * Every name in the install dir that points at the old files is updated too
 * (installers create both `livetv-darwin-arm64` and a `livetv` hard link).
 */
export async function selfUpdate(release: ReleaseInfo): Promise<UpdateResult> {
  if (process.platform === "win32") {
    throw new Error(
      "Self-update is not supported on Windows yet — rerun the PowerShell installer.",
    );
  }
  const asset = releaseAssetName();
  if (!asset) throw new Error(`No release build for ${process.platform}/${process.arch}`);
  if (!release.assets[asset] || !release.assets.SHA256SUMS) {
    throw new Error(`Release ${release.tag} is missing ${asset} or SHA256SUMS`);
  }

  const installDir = path.dirname(fs.realpathSync(process.execPath));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "livetv-update-"));
  try {
    const archive = path.join(tmp, asset);
    await download(release.assets.SHA256SUMS, path.join(tmp, "SHA256SUMS"));
    await download(release.assets[asset], archive);

    const expected = expectedSha256(fs.readFileSync(path.join(tmp, "SHA256SUMS"), "utf8"), asset);
    if (!expected) throw new Error(`SHA256SUMS has no entry for ${asset}`);
    const actual = await sha256(archive);
    if (actual !== expected) throw new Error(`SHA-256 mismatch for ${asset} — aborting`);

    const extract = path.join(tmp, "extract");
    fs.mkdirSync(extract);
    const tar = Bun.spawnSync(["tar", "xzf", archive, "-C", extract]);
    if (tar.exitCode !== 0) throw new Error(`tar failed: ${tar.stderr.toString()}`);

    const files = fs
      .readdirSync(extract)
      .filter((f) => f.startsWith("livetv") && !f.endsWith(".txt"));
    const newCli = files.find((f) => !f.includes("supervisor"));
    const newSup = files.find((f) => f.includes("supervisor"));
    if (!newCli || !newSup)
      throw new Error("Archive does not contain livetv and livetv-supervisor");

    const replaced: string[] = [];
    const replace = (source: string, names: string[]) => {
      for (const name of names) {
        const target = path.join(installDir, name);
        let stat: fs.Stats;
        try {
          stat = fs.lstatSync(target);
        } catch {
          continue; // not installed under this name
        }
        if (stat.isSymbolicLink()) continue; // symlinks follow the renamed file
        const staged = `${target}.new`;
        fs.copyFileSync(path.join(extract, source), staged);
        fs.chmodSync(staged, 0o755);
        fs.renameSync(staged, target); // atomic; a running binary keeps its old inode
        replaced.push(target);
      }
    };
    replace(newCli, [newCli, "livetv"]);
    replace(newSup, [newSup, "livetv-supervisor"]);
    if (replaced.length === 0) {
      throw new Error(`No livetv binaries found in ${installDir} to replace`);
    }
    return { from: VERSION, to: release.version, installDir, replaced };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
