// 對照 .factory/dispatch.py（只讀）。停派原因的 key 與文字，兩邊要同一組。
// 不寫死幾個：派工多一種原因而這邊還沒跟上，這一支要紅。
// 取不出來也是紅：不默默通過。
//
// 原本這條檢查在 scripts/seed-verify.mjs。驗證站會把 PR 分支裡的共用零件換成 main 那一版，
// 新舊混在一起，預覽重置初始資料就失敗；放在單元測試，只有 CI 看它。

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { HALT_REASON_TEXT } from "./timeline.ts";

const HINT = "派工的規則改了，要對照更新";

// 從 dispatch.py 的原始碼取出 HALT_REASONS，回 "key=字" 的陣列（排序過）。取不出來就丟錯。
export function extractHaltReasons(src: string): string[] {
  const m = /^HALT_REASONS\s*=\s*\{([^}]*)\}/m.exec(src);
  if (!m) throw new Error(`取不出 HALT_REASONS。${HINT}`);
  const pairs = [...m[1]!.matchAll(/"([a-z-]+)":\s*"([^"]*)"/g)].map((x) => `${x[1]}=${x[2]}`);
  if (pairs.length === 0) throw new Error(`HALT_REASONS 是空的。${HINT}`);
  return pairs.sort();
}

const ours = (): string[] =>
  Object.entries(HALT_REASON_TEXT)
    .map(([k, v]) => `${k}=${v}`)
    .sort();

const real = readFileSync(resolve(import.meta.dirname, "..", "..", ".factory", "dispatch.py"), "utf8");

describe("對照 .factory/dispatch.py：停派原因", () => {
  it("HALT_REASONS 與 timeline.ts 的 HALT_REASON_TEXT 同一組 key、同一組字", () => {
    expect(extractHaltReasons(real)).toEqual(ours());
  });

  it("比對的一側改掉就紅：派工多一種原因", () => {
    const fake = real.replace('    "github-app": "設了 GitHub App 卻換不到權杖",\n', '    "github-app": "設了 GitHub App 卻換不到權杖",\n    "new-reason": "新的原因",\n');
    expect(fake).not.toBe(real);
    expect(extractHaltReasons(fake)).not.toEqual(ours());
  });

  it("比對的一側改掉就紅：派工改了某一個原因的字", () => {
    const fake = real.replace("Docker 連不到，工人起不來", "Docker 連不上");
    expect(fake).not.toBe(real);
    expect(extractHaltReasons(fake)).not.toEqual(ours());
  });

  it("取不出來就紅，並寫明要對照更新", () => {
    expect(() => extractHaltReasons(real.replace("HALT_REASONS = {", "HALT_CAUSES = {"))).toThrow(HINT);
  });
});
