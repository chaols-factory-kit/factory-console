import { afterEach, describe, expect, it } from "vitest";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { writeManifestVersion } from "./manifest.mjs";

const dirs = [];
function factory(manifestText) {
  const d = mkdtempSync(join(tmpdir(), "manifest-"));
  dirs.push(d);
  if (manifestText !== undefined) {
    mkdirSync(join(d, ".factory"), { recursive: true });
    writeFileSync(join(d, ".factory", "manifest.json"), manifestText);
  }
  return d;
}
afterEach(() => {
  while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true });
});
const read = (d) => readFileSync(join(d, ".factory", "manifest.json"), "utf8");

describe("writeManifestVersion", () => {
  it("沒有 manifest.json 就丟錯，也不建", () => {
    const d = factory();
    expect(() => writeManifestVersion(d, "1.0.0")).toThrow(/manifest/);
    expect(existsSync(join(d, ".factory", "manifest.json"))).toBe(false);
  });

  it("只改 console.version，其餘位元組不變（原本有 version）", () => {
    const before = `{\n  "a": {"version": "keep"},\n    "console": { "version": "0.9.0", "x": 1 },\n  "z": [1,  2]\n}\n`;
    const d = factory(before);
    writeManifestVersion(d, "1.2.3");
    expect(read(d)).toBe(before.replace('"0.9.0"', '"1.2.3"'));
  });

  it("沒有 console 欄位：加上，其餘欄位保留", () => {
    const d = factory(JSON.stringify({ name: "f", product_form: "web" }, null, 2) + "\n");
    writeManifestVersion(d, "1.0.0");
    expect(JSON.parse(read(d))).toEqual({ name: "f", product_form: "web", console: { version: "1.0.0" } });
  });

  it("console 有別的欄位但沒有 version：保留別的欄位", () => {
    const d = factory(JSON.stringify({ console: { channel: "x" } }, null, 2) + "\n");
    writeManifestVersion(d, "1.0.0");
    expect(JSON.parse(read(d))).toEqual({ console: { channel: "x", version: "1.0.0" } });
  });

  it("JSON 壞掉就丟錯，不改檔", () => {
    const d = factory("{壞");
    expect(() => writeManifestVersion(d, "1.0.0")).toThrow();
    expect(read(d)).toBe("{壞");
  });

  it("版本格式不對就丟錯", () => {
    const d = factory("{}\n");
    expect(() => writeManifestVersion(d, '1"}')).toThrow();
  });
});
