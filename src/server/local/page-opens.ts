import { PAGE_OPEN_PREFIX, parsePageOpenPath, type PageOpensResponse } from "../../shared/page-opens.ts";
import { checkLine } from "../monitor-log/record.ts";
import { readTextCached } from "./fs-cache.ts";
import { inRange, iso, windowOf } from "./weekly-common.ts";

// 從日誌數過去 7 天的開頁次數。見 specs/page-opens/design.md 6.2。

// 不是開頁行回 undefined。只有控制台自己寫的那一種算：204，而且認得出裝置與頁。
function openOf(raw: string) {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return undefined;
  }
  const line = checkLine(parsed);
  if (!line || line.status !== 204) return undefined;
  const open = parsePageOpenPath(line.path);
  return open ? { ...open, at: Date.parse(line.t) } : undefined;
}

// 沒有檔案是還沒記過；其他讀檔錯誤回 ok: false，原因與路徑不帶出去。
export function readPageOpens(file: string, nowMs: number): PageOpensResponse {
  let text = "";
  try {
    text = readTextCached(file);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") return { ok: false };
  }
  // 窗口跟每週結論同一個。
  const { from, to } = windowOf(nowMs);
  const counts: Extract<PageOpensResponse, { ok: true }>["counts"] = {};
  let first: number | null = null;
  for (const raw of text.split("\n")) {
    // 日誌大多是別的請求，先篩字串再解析。
    if (!raw.includes(PAGE_OPEN_PREFIX)) continue;
    const open = openOf(raw);
    if (!open) continue;
    if (first === null || open.at < first) first = open.at;
    if (!inRange(open.at, from, to)) continue;
    const count = (counts[open.kind] ??= { desktop: 0, mobile: 0 });
    count[open.device] += 1;
  }
  return { ok: true, from: iso(from), to: iso(to), since: first !== null && first > from ? iso(first) : null, counts };
}
