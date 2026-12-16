import { readJsonCached } from "./fs-cache.ts";
import type { StandingRuns } from "../../shared/model.ts";
import { STATION_SKILL, stationOfSkill } from "../line/table.ts";

// 站內時間的來源：派工記的 .factory/dispatch-running.json（腳手架 #145）。
// 形狀 {"<任務編號>": {"skill", "signature", "started"}}，started 是 UTC。只讀，不寫入。
// 監控站的鍵是 monitor，不是任務編號，略過。

// 每一次呼叫重讀，不快取。檔案不在是沒有人在跑（ok: true）；讀得到但壞掉、或讀不了，回 ok: false。
export function readRuns(path: string): Pick<StandingRuns, "ok" | "runs"> {
  let data: unknown;
  try {
    data = readJsonCached(path);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return { ok: true, runs: [] };
    return { ok: false, runs: [] };
  }
  if (typeof data !== "object" || data === null || Array.isArray(data)) return { ok: false, runs: [] };

  const runs: StandingRuns["runs"] = [];
  for (const [key, value] of Object.entries(data)) {
    if (!/^\d+$/.test(key) || typeof value !== "object" || value === null) continue;
    const task = Number(key);
    if (!Number.isSafeInteger(task)) continue;
    const { skill, started } = value as { skill?: unknown; started?: unknown };
    if (typeof skill !== "string" || typeof started !== "string") continue;
    const station = stationOfSkill(skill);
    if (station === null) continue;
    const at = Date.parse(started);
    if (Number.isNaN(at)) continue;
    runs.push({ task, station, started_at: new Date(at).toISOString() });
  }

  const order = Object.keys(STATION_SKILL);
  runs.sort((a, b) => a.task - b.task || order.indexOf(a.station) - order.indexOf(b.station));
  return { ok: true, runs };
}
