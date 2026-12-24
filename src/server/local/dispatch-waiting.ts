import { existsSync } from "node:fs";
import { join } from "node:path";
import { readJsonCached } from "./fs-cache.ts";

// 對到 design 6.1 的檔案格式：派工整份覆寫 `.factory/dispatch-waiting.json`。
export interface WaitingRecord {
  label: string | null;
  code: string;
  human: boolean;
  reason: string;
  // 派工給的原因代號。只收字串，其他型別當作沒有。
  cause?: string;
  // 派工寫這一筆的時間。只收字串，其他型別當作沒有。
  at?: string;
}

// seed 模式讀 seed/ 底下的對應檔案，其他讀 local_path 底下的。
export function dispatchWaitingPath(o: { source: "github" | "seed"; local_path: string; seedDir: string }): string {
  return o.source === "seed"
    ? join(o.seedDir, "dispatch-waiting.json")
    : join(o.local_path, ".factory", "dispatch-waiting.json");
}

// 以任務編號為鍵。檔案不存在、讀不出來、形狀不對回空；形狀不對的那一筆略過。不丟例外。
export function readDispatchWaiting(path: string): Record<number, WaitingRecord> {
  if (!existsSync(path)) return {};
  let data: unknown;
  try {
    data = readJsonCached(path);
  } catch {
    return {};
  }
  if (typeof data !== "object" || data === null || Array.isArray(data)) return {};
  const tasks = (data as { tasks?: unknown }).tasks;
  if (!Array.isArray(tasks)) return {};
  const out: Record<number, WaitingRecord> = {};
  for (const t of tasks as unknown[]) {
    if (typeof t !== "object" || t === null || Array.isArray(t)) continue;
    const r = t as Record<string, unknown>;
    if (typeof r.number !== "number" || !Number.isInteger(r.number)) continue;
    if (typeof r.code !== "string" || typeof r.human !== "boolean") continue;
    if (r.label !== null && typeof r.label !== "string") continue;
    out[r.number] = {
      label: r.label,
      code: r.code,
      human: r.human,
      reason: typeof r.reason === "string" ? r.reason : "",
      ...(typeof r.cause === "string" ? { cause: r.cause } : {}),
      ...(typeof r.at === "string" ? { at: r.at } : {}),
    };
  }
  return out;
}
