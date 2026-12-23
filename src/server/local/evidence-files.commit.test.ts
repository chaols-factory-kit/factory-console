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
  tmp = mkdtempSync(join(tmpdir(), "evcommit-"));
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
  for (const c of ["aaaaaaa", "bbbbbbb"]) {
    mkdirSync(join(evDir(n), c, "shots"), { recursive: true });
    writeFileSync(join(evDir(n), c, "shots", `${c}.png`), "x");
  }
  mkdirSync(join(evDir(n), "shots"), { recursive: true });
  writeFileSync(join(evDir(n), "shots", "old.png"), "o");
}

describe("本機證據讀取：指定 commit", () => {
  it("指定其一只回它的檔案，不列老形狀", () => {
    seed(7);
    const ev = createLocalEvidence({ localPath: repo });
    expect(ev.list(7, "aaaaaaa").map((f) => f.name)).toEqual(["aaaaaaa/shots/aaaaaaa.png"]);
  });

  it("不存在的 commit 回空", () => {
    seed(7);
    expect(createLocalEvidence({ localPath: repo }).list(7, "ccccccc")).toEqual([]);
  });

  it("大小寫不分，互為開頭算同一輪", () => {
    seed(7);
    const ev = createLocalEvidence({ localPath: repo });
    expect(ev.list(7, "AAAAAAA").map((f) => f.name)).toEqual(["aaaaaaa/shots/aaaaaaa.png"]);
    expect(ev.list(7, "aaaaaaa1234567890").map((f) => f.name)).toEqual(["aaaaaaa/shots/aaaaaaa.png"]);
  });

  it("沒指定與改動前結果相同（含老形狀與全部 commit）", () => {
    seed(7);
    const names = createLocalEvidence({ localPath: repo })
      .list(7)
      .map((f) => f.name)
      .sort();
    expect(names).toEqual(["aaaaaaa/shots/aaaaaaa.png", "bbbbbbb/shots/bbbbbbb.png", "shots/old.png"]);
  });

  it("commit 資料夾是指到外面的 symlink 當沒有", () => {
    mkdirSync(evDir(7), { recursive: true });
    symlinkSync(outside, join(evDir(7), "ddddddd"));
    expect(createLocalEvidence({ localPath: repo }).list(7, "ddddddd")).toEqual([]);
  });

  it("證據資料夾不存在回空，不丟錯", () => {
    expect(createLocalEvidence({ localPath: join(tmp, "nope") }).list(7, "aaaaaaa")).toEqual([]);
  });
});
