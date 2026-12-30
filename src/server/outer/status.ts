import { buildOuterView, OUTER_LABEL, outerStatus, type OuterLoopResponse, type OuterStatus, type OuterTaskRef } from "../../shared/outer-loop.ts";
import type { IssueRef, ReadSource } from "../source/types.ts";
import type { StartedOuter } from "./started.ts";
import { readOuterStates } from "./state.ts";

// 頁首 icon 的狀況，跟通知那一支一起回。規則見 specs/outer-loop-entry/design.md 第 6 節 A。

// 只用來併同一刻的讀取。
export const OPEN_REUSE_MS = 1_000;

// 狀態檔加 buildOuterView。/api/outer-loop 與 status 共用。
export function outerViewOf(open: readonly OuterTaskRef[], dir: string | undefined): OuterLoopResponse {
  const files = dir === undefined ? { ok: true as const, states: [] } : readOuterStates(dir);
  return files.ok ? buildOuterView({ open, states: files.states }) : files;
}

export function createOuterStatus(deps: {
  reader: ReadSource;
  started: StartedOuter | undefined;
  // 狀態檔目錄。
  dir: string | undefined;
  now: () => string;
}): {
  // listOpenTasks 共用的那一份讀取來源。其他方法原樣。
  shared: ReadSource;
  // 不丟例外。任何一步讀不到回 { ok: false }。給 reader 就直接讀它，不併。
  status(reader?: ReadSource): Promise<OuterStatus>;
} {
  let inflight: Promise<IssueRef[]> | null = null;
  // 上一次成功的讀取。at 是那一次開始的時間。
  let last: { at: number; list: IssueRef[] } | null = null;

  async function listOpen(): Promise<IssueRef[]> {
    if (inflight === null) {
      const at = Date.parse(deps.now());
      if (last !== null && at - last.at < OPEN_REUSE_MS) return structuredClone(last.list);
      inflight = deps.reader
        .listOpenTasks()
        .then((list) => {
          last = { at, list };
          return list;
        })
        .finally(() => {
          inflight = null;
        });
    }
    return structuredClone(await inflight);
  }

  const shared: ReadSource = { ...deps.reader, listOpenTasks: listOpen };

  return {
    shared,
    async status(reader = shared) {
      try {
        let open: OuterTaskRef[] = (await reader.listOpenTasks()).filter((t) => t.labels.includes(OUTER_LABEL));
        // 剛啟動的那一筆清單裡可能還沒有，補進來。
        const just = await deps.started?.missing(open);
        if (just) open = [...open, just];
        const built = outerViewOf(open, deps.dir);
        return built.ok ? outerStatus(built.view) : { ok: false };
      } catch {
        return { ok: false };
      }
    },
  };
}
