import type { LoadKey, PageLoadEvent } from "../../shared/model.ts";
import type { OnProgress } from "../source/types.ts";

// 設定、規格、用量每週與在哪的 /load 共用的串流器。見 specs/loading-screen-slow-pages/design.md 6.1。
// 任務頁的 /api/tasks/:number/load 有自己的一份，不改用這個。

// 一項失敗或找不到之後丟這個，讓其他項停手。事件已經送出，不再有第二個。
const STOP = Symbol("stop");

export const SEED_PAGE_SLOW_MAX_MS = 5000;
export const SIM_PAGE_FAIL = "預覽模擬的讀取失敗";

// 只認純整數，夾在 0 到上限。其他值當作沒有。
export function pageSlowMs(raw: string | undefined): number {
  if (raw === undefined || !/^-?\d+$/.test(raw)) return 0;
  return Math.min(SEED_PAGE_SLOW_MAX_MS, Math.max(0, Number(raw)));
}

export interface PageSeed {
  slowMs: number;
  failKey?: LoadKey;
}

// 呼叫端只在 seed 模式才算它。GitHub 模式回 undefined，參數連看都不看。
export function pageSeed(
  source: string | undefined,
  query: (name: string) => string | undefined,
  failKeys: readonly LoadKey[],
): PageSeed | undefined {
  if (source !== "seed") return undefined;
  const fail = query("seed-page-fail");
  return { slowMs: pageSlowMs(query("seed-page-slow")), failKey: failKeys.find((k) => k === fail) };
}

export interface Stage<T> {
  key: LoadKey;
  read: (progress: OnProgress | undefined) => Promise<T> | T;
  // 筆數。回 null 表示沒有筆數。
  total: (r: T) => number | null;
  // 這一項會回報進度。慢速情境下為它多送幾段 count。
  counted?: boolean;
}

export type RunStage = <T>(s: Stage<T>) => Promise<T>;

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
// 每一項之間讓出事件迴圈。同步讀檔的項目不讓出，事件要到整段讀完才一起送。
const yieldLoop = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

// plan 決定哪幾項同時開始、哪幾項要等前面的（用 Promise.all 或依序 await），
// 回傳 body；回 undefined 表示找不到。
export function streamLoad<B>(plan: (stage: RunStage) => Promise<B | undefined>, seed?: PageSeed): Response {
  const enc = new TextEncoder();
  const slowMs = seed?.slowMs ?? 0;
  let stopped = false;
  let lastKey: LoadKey | undefined;
  let controller: ReadableStreamDefaultController<Uint8Array>;

  const emit = (e: PageLoadEvent<B>): void => {
    if (!stopped) controller.enqueue(enc.encode(`${JSON.stringify(e)}\n`));
  };

  const stage: RunStage = async (s) => {
    if (stopped) throw STOP;
    lastKey = s.key;
    emit({ type: "run", key: s.key });
    let result;
    try {
      if (slowMs > 0) await sleep(slowMs);
      if (seed?.failKey === s.key) throw new Error(SIM_PAGE_FAIL);
      if (!s.counted) {
        result = await s.read(undefined);
      } else if (slowMs > 0) {
        emit({ type: "count", key: s.key, done: 0, total: 2 });
        await sleep(slowMs);
        emit({ type: "count", key: s.key, done: 1, total: 2 });
        result = await s.read(undefined);
        emit({ type: "count", key: s.key, done: 2, total: 2 });
      } else {
        result = await s.read((done, total) => emit({ type: "count", key: s.key, done, total }));
      }
    } catch (e) {
      if (e !== STOP && !stopped) emit({ type: "fail", key: s.key, reason: message(e) });
      stopped = true;
      throw STOP;
    }
    // 已經在飛的項目回來時，別的項目已經失敗或對方取消了：結果丟掉。
    if (stopped) throw STOP;
    emit({ type: "done", key: s.key, total: s.total(result) });
    await yieldLoop();
    return result;
  };

  async function run(): Promise<void> {
    const body = await plan(stage);
    if (body === undefined) {
      emit({ type: "not-found" });
      return;
    }
    emit({ type: "result", body });
  }

  const stream = new ReadableStream<Uint8Array>({
    start(ctl) {
      controller = ctl;
      run()
        .catch((e: unknown) => {
          // 組結果時丟的例外：算在最後開始的那一項上。
          if (e !== STOP && lastKey !== undefined) emit({ type: "fail", key: lastKey, reason: message(e) });
        })
        .finally(() => {
          stopped = true;
          try {
            ctl.close();
          } catch {
            // 對方已經取消
          }
        });
    },
    cancel() {
      stopped = true;
    },
  });

  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" },
  });
}
