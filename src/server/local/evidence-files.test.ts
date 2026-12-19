import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createLocalEvidence } from "./evidence-files.ts";

let tmp: string;
let repo: string;
let outside: string;

const evDir = (n: number) => join(repo, ".factory", "evidence", `pr-${n}`);

beforeEach(() => {
  tmp = mkdtempSync(join(tmpdir(), "evfiles-"));
  repo = join(tmp, "repo");
  outside = join(tmp, "outside");
  mkdirSync(repo);
  mkdirSync(outside);
  writeFileSync(join(outside, "secret.png"), "SECRET");
});

afterEach(() => {
  rmSync(tmp, { recursive: true, force: true });
});

function seed(n: number): void {
  mkdirSync(join(evDir(n), "shots"), { recursive: true });
  mkdirSync(join(evDir(n), "run1"), { recursive: true });
  mkdirSync(join(evDir(n), "other"), { recursive: true });
  writeFileSync(join(evDir(n), "shots", "a.png"), Buffer.from([1, 2, 3]));
  writeFileSync(join(evDir(n), "shots", "a-diff.png"), "d");
  writeFileSync(join(evDir(n), "run1", "v.webm"), "vv");
  writeFileSync(join(evDir(n), "other", "x.png"), "x");
  writeFileSync(join(evDir(n), "top.png"), "t");
}

describe("本機證據讀取", () => {
  it("讀得到正常檔", () => {
    seed(7);
    const ev = createLocalEvidence({ localPath: repo });
    expect([...(ev.read(7, "shots/a.png")?.data ?? [])]).toEqual([1, 2, 3]);
    expect(ev.read(7, "shots/a.png")?.name).toBe("a.png");
  });

  it("列表只含 shots 與 run1 底下的檔案", () => {
    seed(7);
    const names = createLocalEvidence({ localPath: repo })
      .list(7)
      .map((f) => f.name)
      .sort();
    expect(names).toEqual(["run1/v.webm", "shots/a-diff.png", "shots/a.png"]);
  });

  it("列出 <commit 前七碼>/ 底下的 shots、run1、run2、script，帶修改時間；其他資料夾不列", () => {
    const d = join(evDir(7), "abc1234");
    for (const sub of ["shots", "run1", "run2", "script", "other"]) mkdirSync(join(d, sub), { recursive: true });
    writeFileSync(join(d, "shots", "a.png"), "a");
    writeFileSync(join(d, "run1", "v.webm"), "v");
    writeFileSync(join(d, "run2", "v.webm"), "v");
    writeFileSync(join(d, "script", "s.cjs"), "s");
    writeFileSync(join(d, "other", "x.png"), "x");
    mkdirSync(join(evDir(7), "notcommit", "shots"), { recursive: true });
    writeFileSync(join(evDir(7), "notcommit", "shots", "y.png"), "y");
    const list = createLocalEvidence({ localPath: repo }).list(7);
    expect(list.map((f) => f.name).sort()).toEqual([
      "abc1234/run1/v.webm",
      "abc1234/run2/v.webm",
      "abc1234/script/s.cjs",
      "abc1234/shots/a.png",
    ]);
    expect(list.every((f) => typeof f.mtime === "number")).toBe(true);
    expect(createLocalEvidence({ localPath: repo }).read(7, "abc1234/shots/a.png")?.name).toBe("a.png");
  });

  it("老形狀與新形狀並存都能列", () => {
    seed(7);
    mkdirSync(join(evDir(7), "abc1234", "shots"), { recursive: true });
    writeFileSync(join(evDir(7), "abc1234", "shots", "n.png"), "n");
    const names = createLocalEvidence({ localPath: repo }).list(7).map((f) => f.name);
    expect(names).toContain("shots/a.png");
    expect(names).toContain("abc1234/shots/n.png");
  });

  it("列出 run1 再下一層的子資料夾檔案，新舊放法都有；資料夾本身不列、不遞迴", () => {
    const d = join(evDir(7), "abc1234");
    mkdirSync(join(d, "run1", "sub", "deep"), { recursive: true });
    writeFileSync(join(d, "run1", "sub", "video.webm"), "v");
    writeFileSync(join(d, "run1", "sub", "deep", "x.webm"), "x");
    mkdirSync(join(evDir(7), "run1", "old"), { recursive: true });
    writeFileSync(join(evDir(7), "run1", "old", "video.webm"), "o");
    const names = createLocalEvidence({ localPath: repo })
      .list(7)
      .map((f) => f.name)
      .sort();
    expect(names).toEqual(["abc1234/run1/sub/video.webm", "run1/old/video.webm"]);
  });

  it("run1 底下指到證據資料夾外的 symlink 子資料夾與檔案都不列", () => {
    const d = join(evDir(7), "abc1234");
    mkdirSync(join(d, "run1", "sub"), { recursive: true });
    mkdirSync(join(outside, "dir"));
    writeFileSync(join(outside, "dir", "v.webm"), "V");
    symlinkSync(join(outside, "dir"), join(d, "run1", "linkdir"));
    symlinkSync(join(outside, "secret.png"), join(d, "run1", "sub", "link.png"));
    writeFileSync(join(d, "run1", "sub", "ok.webm"), "k");
    const ev = createLocalEvidence({ localPath: repo });
    expect(ev.list(7).map((f) => f.name)).toEqual(["abc1234/run1/sub/ok.webm"]);
    expect(ev.read(7, "abc1234/run1/sub/ok.webm")?.name).toBe("ok.webm");
  });

  it("證據資料夾不存在：列表空、讀取 undefined", () => {
    const ev = createLocalEvidence({ localPath: repo });
    expect(ev.list(7)).toEqual([]);
    expect(ev.read(7, "shots/a.png")).toBeUndefined();
  });

  it("編號不是正整數、路徑含 .. 都回 undefined", () => {
    seed(7);
    const ev = createLocalEvidence({ localPath: repo });
    expect(ev.read(0, "shots/a.png")).toBeUndefined();
    expect(ev.read(1.5, "shots/a.png")).toBeUndefined();
    expect(ev.list(-1)).toEqual([]);
    expect(ev.read(7, "../pr-7/shots/a.png")).toBeUndefined();
    expect(ev.read(7, "shots//a.png")).toBeUndefined();
  });

  it("目錄回 undefined", () => {
    seed(7);
    expect(createLocalEvidence({ localPath: repo }).read(7, "shots")).toBeUndefined();
  });

  it("指到資料夾外的 symlink 檔回 undefined，列表也不含", () => {
    seed(7);
    symlinkSync(join(outside, "secret.png"), join(evDir(7), "shots", "link.png"));
    const ev = createLocalEvidence({ localPath: repo });
    expect(ev.read(7, "shots/link.png")).toBeUndefined();
    expect(ev.list(7).map((f) => f.name)).not.toContain("shots/link.png");
  });

  it("上層是 symlink（子資料夾指到外面）回 undefined", () => {
    mkdirSync(evDir(7), { recursive: true });
    mkdirSync(join(outside, "shots"));
    writeFileSync(join(outside, "shots", "b.png"), "B");
    symlinkSync(join(outside, "shots"), join(evDir(7), "shots"));
    const ev = createLocalEvidence({ localPath: repo });
    expect(ev.read(7, "shots/b.png")).toBeUndefined();
    expect(ev.list(7)).toEqual([]);
  });

  it("證據資料夾本身是 symlink 回空", () => {
    mkdirSync(join(repo, ".factory", "evidence"), { recursive: true });
    mkdirSync(join(outside, "shots"));
    writeFileSync(join(outside, "shots", "b.png"), "B");
    symlinkSync(outside, evDir(7));
    const ev = createLocalEvidence({ localPath: repo });
    expect(ev.list(7)).toEqual([]);
    expect(ev.read(7, "shots/b.png")).toBeUndefined();
  });

  it(".factory 是 symlink 回空", () => {
    mkdirSync(join(outside, "evidence", "pr-7", "shots"), { recursive: true });
    writeFileSync(join(outside, "evidence", "pr-7", "shots", "b.png"), "B");
    symlinkSync(outside, join(repo, ".factory"));
    const ev = createLocalEvidence({ localPath: repo });
    expect(ev.list(7)).toEqual([]);
    expect(ev.read(7, "shots/b.png")).toBeUndefined();
  });

  it("不丟例外，所以訊息不會帶本機絕對路徑", () => {
    const ev = createLocalEvidence({ localPath: join(tmp, "nope") });
    expect(() => ev.list(7)).not.toThrow();
    expect(() => ev.read(7, "shots/a.png")).not.toThrow();
  });
});
