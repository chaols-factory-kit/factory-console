import { afterEach, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { download, extract, verify } from "./fetch.mjs";

const dirs = [];
function tmp() {
  const d = mkdtempSync(join(tmpdir(), "fetch-"));
  dirs.push(d);
  return d;
}
afterEach(() => {
  while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true });
});

function makeArchive() {
  const d = tmp();
  const src = join(d, "src");
  mkdirSync(join(src, "dist"), { recursive: true });
  writeFileSync(join(src, "dist", "a.txt"), "hello");
  const archive = join(d, "factory-console-1.0.0.tgz");
  execFileSync("tar", ["-czf", archive, "-C", src, "."]);
  const hash = createHash("sha256").update(readFileSync(archive)).digest("hex");
  const sha256File = `${archive}.sha256`;
  writeFileSync(sha256File, `${hash}  factory-console-1.0.0.tgz\n`);
  return { archive, sha256File, hash };
}

describe("verify", () => {
  it("雜湊一致就通過", () => {
    const { archive, sha256File } = makeArchive();
    expect(() => verify(archive, sha256File)).not.toThrow();
  });
  it("對不上丟 hash-mismatch", () => {
    const { archive, sha256File } = makeArchive();
    writeFileSync(archive, "被竄改");
    try {
      verify(archive, sha256File);
      expect.unreachable();
    } catch (e) {
      expect(e.code).toBe("hash-mismatch");
    }
  });
  it("雜湊檔格式壞掉也丟 hash-mismatch", () => {
    const { archive, sha256File } = makeArchive();
    writeFileSync(sha256File, "不是雜湊\n");
    expect(() => verify(archive, sha256File)).toThrow(/hash-mismatch|雜湊/);
  });
});

describe("download", () => {
  it("用 gh release download，標籤 v<版本>，不帶任何憑證", () => {
    const calls = [];
    const gh = (args) => {
      calls.push(args);
      return "";
    };
    const dest = tmp();
    const r = download({ gh, repo: "o/r", version: "1.2.3", dest });
    expect(calls).toHaveLength(1);
    expect(calls[0].slice(0, 3)).toEqual(["release", "download", "v1.2.3"]);
    expect(calls[0]).toContain("o/r");
    expect(calls[0].join(" ")).not.toMatch(/token|password/i);
    expect(r.archive).toBe(join(dest, "factory-console-1.2.3.tgz"));
    expect(r.sha256File).toBe(`${r.archive}.sha256`);
  });
});

describe("extract", () => {
  it("先解到 .partial，成功才改名", () => {
    const { archive } = makeArchive();
    const dest = join(tmp(), "releases", "1.0.0");
    extract(archive, dest);
    expect(readFileSync(join(dest, "dist", "a.txt"), "utf8")).toBe("hello");
    expect(existsSync(`${dest}.partial`)).toBe(false);
  });
  it("失敗時 .partial 與目標都不留", () => {
    const d = tmp();
    const bad = join(d, "bad.tgz");
    writeFileSync(bad, "不是 tar");
    const dest = join(d, "releases", "1.0.0");
    expect(() => extract(bad, dest)).toThrow();
    expect(existsSync(`${dest}.partial`)).toBe(false);
    expect(existsSync(dest)).toBe(false);
  });
});
