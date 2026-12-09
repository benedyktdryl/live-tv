import { describe, expect, test } from "bun:test";
import {
  VERSION,
  compareVersions,
  expectedSha256,
  isDevRuntime,
  releaseAssetName,
} from "./update.js";

describe("VERSION", () => {
  test("comes from the root package.json", async () => {
    const pkg = await Bun.file(new URL("../../../package.json", import.meta.url)).json();
    expect(VERSION).toBe(pkg.version);
    expect(VERSION).toMatch(/^\d+\.\d+\.\d+/);
  });
});

describe("compareVersions", () => {
  test.each([
    ["0.3.0", "0.2.0", 1],
    ["v0.3.0", "0.3.0", 0],
    ["0.3.0", "0.10.0", -1],
    ["1.0.0", "0.99.99", 1],
    ["0.3.1-beta", "0.3.0", 1],
  ])("%s vs %s → %d", (a, b, expected) => {
    expect(compareVersions(a, b)).toBe(expected);
  });
});

describe("releaseAssetName", () => {
  test("matches the archives built by release.yml", () => {
    expect(releaseAssetName("darwin", "arm64")).toBe("livetv-darwin-arm64.tar.gz");
    expect(releaseAssetName("darwin", "x64")).toBe("livetv-darwin-x64.tar.gz");
    expect(releaseAssetName("linux", "x64")).toBe("livetv-linux-x64.tar.gz");
    expect(releaseAssetName("win32", "x64")).toBe("livetv-windows-x64.zip");
    expect(releaseAssetName("linux", "arm64")).toBeNull();
  });
});

describe("expectedSha256", () => {
  const sums = [
    `${"a".repeat(64)}  livetv-darwin-arm64.tar.gz`,
    `${"B".repeat(64)} *livetv-linux-x64.tar.gz`,
  ].join("\n");

  test("finds the hash for a file", () => {
    expect(expectedSha256(sums, "livetv-darwin-arm64.tar.gz")).toBe("a".repeat(64));
    expect(expectedSha256(sums, "livetv-linux-x64.tar.gz")).toBe("b".repeat(64));
    expect(expectedSha256(sums, "missing.zip")).toBeNull();
  });
});

describe("isDevRuntime", () => {
  test("detects running under bun vs a compiled binary", () => {
    expect(isDevRuntime("/Users/x/.bun/bin/bun")).toBe(true);
    expect(isDevRuntime("C:\\bun\\bun.exe")).toBe(true);
    expect(isDevRuntime("/Users/x/.local/share/livetv/bin/livetv-darwin-arm64")).toBe(false);
  });
});
