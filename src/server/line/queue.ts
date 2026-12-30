import type { WaitingItem } from "../../shared/model.ts";
import { kickedWithoutOwner, typicalMinutes, type QueueEvent, type QueueState } from "../../shared/queue.ts";
import type { IssueRef, PullInfo, ReadSource } from "../source/types.ts";
import { matchPulls } from "./pull.ts";

// 組 Task 要用的佇列資料。state 一次讀一份；trails 只有「停在驗證關卡、PR 開著、沒排在佇列裡」的那幾個 PR 才讀。
export interface QueueInput {
  // pending：還在讀，清單先組出來。readQueueInput 不回它。QueueState 本身不加：writer.ts 把它以外的值當成可以直接合併。
  state: QueueState | { status: "pending" };
  // PR 編號 → 經過的事件。沒讀到（或讀失敗）的 PR 不在裡面。
  trails: Map<number, QueueEvent[]>;
  // PR 編號 → 合併時間。讀經過時已經合併的那幾個；PR 清單比佇列先讀，可能還寫開著。
  merged?: Map<number, string>;
  now: number;
}

export const KICKED_TEXT = "合併佇列把它移出來了，沒有人接手";

// 佇列清單每一次呼叫讀一次。讀不到整份是 unreadable（不是 off）。
// 經過讀失敗：那個 PR 當作沒有被移出，不新增等待項目，也不丟例外。
export async function readQueueInput(
  reader: ReadSource,
  issues: IssueRef[],
  pulls: PullInfo[],
  now: number = Date.now(),
): Promise<QueueInput | undefined> {
  if (typeof reader.getMergeQueue !== "function") return undefined;
  let state: QueueState;
  try {
    state = await reader.getMergeQueue();
  } catch (e) {
    state = { status: "unreadable", reason: e instanceof Error ? e.message : String(e) };
  }
  // 只有開著的 PR 排在佇列裡時才讀檢查用時。讀不到就是沒有，不影響佇列本身。
  if (state.status === "ok" && typeof reader.getMergeCheckDurations === "function") {
    const queued = new Set(state.entries.map((e) => e.pull));
    if (pulls.some((p) => p.state === "open" && queued.has(p.number))) {
      try {
        const typical = typicalMinutes(await reader.getMergeCheckDurations());
        if (typical) state = { ...state, typical };
      } catch {
        // 不猜平常多久。
      }
    }
  }
  const trails = new Map<number, QueueEvent[]>();
  const merged = new Map<number, string>();
  if (state.status === "ok" && typeof reader.getQueueTrail === "function") {
    const inQueue = new Set(state.entries.map((e) => e.pull));
    const wanted = new Set<number>();
    for (const issue of issues) {
      if (issue.state !== "open" || !issue.labels.includes("fac-evidence")) continue;
      for (const p of matchPulls(issue.number, pulls)) {
        if (p.state === "open" && !inQueue.has(p.number)) wanted.add(p.number);
      }
    }
    // 有要讀經過的 PR 才讀執行清單，只讀一次，共用給每個 PR。
    const runs = wanted.size > 0 && typeof reader.getMergeGroupRuns === "function" ? reader.getMergeGroupRuns() : undefined;
    runs?.catch(() => {});
    await Promise.all(
      [...wanted].map(async (n) => {
        try {
          const trail = runs ? await reader.getQueueTrail(n, runs) : await reader.getQueueTrail(n);
          if (trail.status === "ok") {
            trails.set(n, trail.events);
            if (trail.merged_at !== undefined) merged.set(n, trail.merged_at);
          }
        } catch {
          // 讀不到經過：不猜它被踢過。
        }
      }),
    );
  }
  return { state, trails, merged, now };
}

// 讀經過時已經合併的，不管清單寫什麼都當成已合併。合併不會倒退。
export function withMerged(pulls: PullInfo[], queue: QueueInput | undefined): PullInfo[] {
  return pulls.map((p) => {
    const at = queue?.merged?.get(p.number);
    return at === undefined ? p : { ...p, state: "merged", merged_at: at };
  });
}

// 這一筆任務有沒有 PR 被移出、超過一輪沒人接手。
export function kickedItem(matched: PullInfo[], queue: QueueInput | undefined): WaitingItem | undefined {
  if (!queue) return undefined;
  for (const p of matched) {
    const events = queue.trails.get(p.number);
    if (events && kickedWithoutOwner({ pullOpen: p.state === "open", events }, queue.now)) {
      return { kind: "other", text: KICKED_TEXT, cell: "verify", hold: true };
    }
  }
  return undefined;
}
