import { join } from "node:path";
import { listDirCached, readJsonCached } from "../local/fs-cache.ts";

// 讀派工寫的外迴圈狀態檔：<目錄>/<任務編號>.json。只讀。
// 目錄由 main.ts 給，瀏覽器不能指定。同一個目錄的 declined.json 與 log.jsonl 不是狀態檔，不讀。

export type OuterStates = { ok: true; states: { issue: number; raw: unknown }[] } | { ok: false; reason: string };

const STATE_FILE = /^([1-9]\d*)\.json$/;
const codeOf = (e: unknown): string => (e as NodeJS.ErrnoException).code ?? "未知";

// 只讀這一筆任務自己的那一份，別筆的檔案壞掉不影響它。沒有這一份是 null；有而讀不了是 ok: false。
export function readOuterState(dir: string, issue: number): { ok: true; raw: unknown } | { ok: false } | null {
  try {
    return { ok: true, raw: readJsonCached(join(dir, `${issue}.json`)) };
  } catch (e) {
    return codeOf(e) === "ENOENT" ? null : { ok: false };
  }
}

export function readOuterStates(dir: string): OuterStates {
  let names: readonly string[];
  try {
    names = listDirCached(dir, { suffix: ".json" }).names;
  } catch (e) {
    // 目錄不存在是還沒跑過，不算壞。原始訊息帶本機的完整路徑，只回代號。
    return codeOf(e) === "ENOENT" ? { ok: true, states: [] } : { ok: false, reason: `外迴圈狀態讀取失敗（${codeOf(e)}）` };
  }
  const states: { issue: number; raw: unknown }[] = [];
  for (const name of names) {
    const m = STATE_FILE.exec(name);
    if (!m) continue;
    try {
      states.push({ issue: Number(m[1]), raw: readJsonCached(join(dir, name)) });
    } catch (e) {
      // 列完才被刪掉的當作沒有它。
      if (codeOf(e) !== "ENOENT") return { ok: false, reason: `狀態檔 ${name} 讀不了` };
    }
  }
  return { ok: true, states };
}
