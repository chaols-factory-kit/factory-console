import type { HistoryRef, HistorySource } from "../../shared/history.ts";

// 一筆原始紀錄。先全部收起來，再由 build.ts 把 source 與 cause 相同的併成一行。
// cause：同一個起因的記號。要併的來源把「秒」或「run id」放進去；不該併的給獨一無二的值。
export interface RawRecord {
  at: string;
  source: HistorySource;
  text: string;
  ref: HistoryRef;
  cause: string;
  run?: number;
}

export function githubRef(href: string | null): HistoryRef {
  return href === null ? { kind: "none" } : { kind: "github", href };
}
