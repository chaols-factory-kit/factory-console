import { useEffect, useState } from "react";
import type { Console, LoadEvent, LoadKey, Task } from "../../shared/model.ts";
import { toRelationsState, type RelationsState } from "../relations/useRelations.ts";

// 八行，順序照 specs/load-queue-late/design.md B。
export const LOAD_KEYS: LoadKey[] = ["console", "tasks", "pulls", "timeline", "queue", "specs", "traces", "relations"];

// 擋住進入的四類。其餘四類（queue、specs、traces、relations）進去之後再讀。見 specs/console-loading-lazy/design.md 6.1。
export const BLOCKING: Set<LoadKey> = new Set<LoadKey>(["console", "tasks", "pulls", "timeline"]);

export interface LoadLine {
  key: LoadKey;
  state: "wait" | "run" | "done" | "fail";
  done: number | null;
  total: number | null;
  runAt: number | null; // performance.now()
  endAt: number | null;
  reason: string | null;
}

export interface LoadState {
  lines: LoadLine[];
  failed: boolean;
  repo: string | null; // console 那一類的 done 帶來的，不等 ready
  ready: { info: Console; tasks: Task[] } | null;
  relations: RelationsState;
  startedAt: number; // performance.now()
}

// 串流事件，加上前端自己看到的兩種失敗。
export type LoadAction =
  | LoadEvent
  | { type: "http-fail"; reason: string }
  | { type: "broken"; reason: string };

// keys 不給就是首頁那七項。設定、規格、用量只帶自己那幾項。
export function initialLoad(startedAt: number, keys: readonly LoadKey[] = LOAD_KEYS): LoadState {
  return {
    lines: keys.map((key) => ({ key, state: "wait", done: null, total: null, runAt: null, endAt: null, reason: null })),
    failed: false,
    repo: null,
    ready: null,
    relations: { phase: "loading" },
    startedAt,
  };
}

function patch(s: LoadState, key: LoadKey, f: (l: LoadLine) => LoadLine): LoadState {
  return { ...s, lines: s.lines.map((l) => (l.key === key ? f(l) : l)) };
}

function failLines(s: LoadState, pick: (l: LoadLine) => boolean, reason: string, at: number): LoadState {
  // failed 只在擋住進入的一類失敗時為真。不擋類的失敗只標那一行。
  return {
    ...s,
    failed: s.failed || s.lines.some((l) => pick(l) && BLOCKING.has(l.key)),
    lines: s.lines.map((l) => (pick(l) ? { ...l, state: "fail", reason, endAt: at, runAt: l.runAt ?? at } : l)),
  };
}

// 合併佇列不會再回來了：手上清單的「還沒讀到」改成讀不到。不改的話，沒有重讀的手機頁會一直鎖著。
function giveUpQueue(s: LoadState, reason: string): LoadState {
  if (s.ready === null || !s.ready.tasks.some((t) => t.queue_check?.status === "pending")) return s;
  const tasks = s.ready.tasks.map((t): Task => (t.queue_check?.status === "pending" ? { ...t, queue_check: { status: "unreadable", reason } } : t));
  return { ...s, ready: { ...s.ready, tasks } };
}

export function reduceLoad(s: LoadState, a: LoadAction, at: number): LoadState {
  switch (a.type) {
    case "run":
      return patch(s, a.key, (l) => (l.state === "wait" ? { ...l, state: "run", runAt: at } : l));
    case "count":
      return patch(s, a.key, (l) => ({ ...l, state: l.state === "wait" ? "run" : l.state, runAt: l.runAt ?? at, done: a.done, total: a.total }));
    case "done": {
      const next = patch(s, a.key, (l) => ({
        ...l,
        state: "done",
        runAt: l.runAt ?? at,
        endAt: at,
        total: a.total ?? l.total,
        done: a.total === null ? l.done : a.total,
      }));
      return a.repo === undefined ? next : { ...next, repo: a.repo };
    }
    case "fail": {
      const next = failLines(s, (l) => l.key === a.key, a.reason, at);
      // ready 之後任務清單組不出來：不會有下一份清單帶佇列的結果了。
      if (a.key === "tasks") return giveUpQueue(next, a.reason);
      return a.key === "relations" && s.relations.phase === "loading"
        ? { ...next, relations: { phase: "failed", reason: a.reason } }
        : next;
    }
    case "ready":
      return { ...s, ready: { info: a.info, tasks: a.tasks } };
    case "tasks":
      return s.ready === null ? s : { ...s, ready: { ...s.ready, tasks: a.tasks } };
    case "relations":
      return { ...s, relations: toRelationsState(a.body) };
    case "http-fail":
      return failLines(s, (l) => l.key === (s.lines.find((x) => x.state !== "done")?.key ?? "console"), a.reason, at);
    case "broken": {
      // 進去之後才斷：還沒讀完的不擋類（合併佇列、規格檔案、動作紀錄、關係）標失敗，不停下來。
      // 只動還沒結束的行，已經失敗的原因不會被蓋掉。
      if (s.ready !== null) {
        const queue = s.lines.find((l) => l.key === "queue")?.state;
        const next = failLines(s, (l) => l.state !== "done" && l.state !== "fail" && !BLOCKING.has(l.key), a.reason, at);
        const withQueue = queue === "wait" || queue === "run" ? giveUpQueue(next, a.reason) : next;
        return s.relations.phase === "loading" ? { ...withQueue, relations: { phase: "failed", reason: a.reason } } : withQueue;
      }
      // 已經有一行失敗（server 送了 fail 再關串流）：原因已經在那一行，不再蓋掉。
      if (s.failed) return s;
      const running = s.lines.filter((l) => l.state === "run");
      if (running.some((l) => BLOCKING.has(l.key))) return failLines(s, (l) => l.state === "run", a.reason, at);
      // 在讀的都是不擋類（或沒有在讀的）：擋住進入的第一個沒讀完的也標失敗，不然畫面不知道停在哪。
      const first = s.lines.find((l) => l.state !== "done" && BLOCKING.has(l.key));
      return failLines(s, (l) => l.state === "run" || l.key === (first?.key ?? "console"), a.reason, at);
    }
  }
}

const errorText = (e: unknown): string => (e instanceof Error ? e.message : String(e));

// 預覽造失敗的開關：網址的 seed-fail 只放行清單裡的值，其餘丟掉。沒有就跟今天一樣。
// 見 specs/home-load-failed/design.md 6.3、specs/gate-related-tasks/design.md R3。
// 與 server 的 SEED_FAIL_KEYS、contract.json 的登記要同一組，有測試守。
export const SEED_FAIL_VALUES: readonly string[] = ["specs", "traces", "relations-no-credential", "relations", "relations-once", "queue", "pull-detail", "account", "tasks"];

// seed-severity 只放行 no-major（specs/task-severity/design.md B2）。
export function loadUrl(search: string): string {
  const params = new URLSearchParams(search);
  const keep = (params.get("seed-fail") ?? "").split(",").filter((v) => SEED_FAIL_VALUES.includes(v));
  const parts: string[] = [];
  if (keep.length > 0) parts.push(`seed-fail=${keep.join(",")}`);
  if (params.get("seed-severity") === "no-major") parts.push("seed-severity=no-major");
  // seed-board 只放行 empty、bottom-empty（specs/pipeline-map-empty-width/design.md 6.1）。
  const board = params.get("seed-board");
  if (board === "empty" || board === "bottom-empty") parts.push(`seed-board=${board}`);
  // seed-decision 只放行 last、only-wont-do（specs/next-decision/design.md F）。與 server 的 SEED_DECISION_MODES 同一組。
  const decision = params.get("seed-decision");
  if (decision === "last" || decision === "only-wont-do") parts.push(`seed-decision=${decision}`);
  // seed-credential 只放行 ok（specs/multi-machine 3.2）。
  if (params.get("seed-credential") === "ok") parts.push("seed-credential=ok");
  // seed-closed-relations 只放行 missing、fail（specs/list-loading/design.md 6.1）。
  const closed = params.get("seed-closed-relations");
  if (closed === "missing" || closed === "fail") parts.push(`seed-closed-relations=${closed}`);
  // seed-load-slow、seed-queue-slow 只放行整數，上限由 server 收。
  for (const name of ["seed-load-slow", "seed-queue-slow"]) {
    const ms = params.get(name);
    if (ms !== null && /^\d+$/.test(ms)) parts.push(`${name}=${ms}`);
  }
  return parts.length === 0 ? "/api/load" : `/api/load?${parts.join("&")}`;
}

// 讀一個一行一個 JSON 的串流。每個事件交給 emit，加上前端自己看到的兩種失敗。
export async function readEvents<E>(
  doFetch: typeof fetch,
  url: string,
  emit: (a: E | { type: "http-fail"; reason: string } | { type: "broken"; reason: string }) => void,
  signal?: AbortSignal,
): Promise<void> {
  try {
    const res = await doFetch(url, { signal });
    if (!res.ok) {
      emit({ type: "http-fail", reason: `讀取失敗：${res.status} ${await res.text()}` });
      return;
    }
    if (!res.body) {
      emit({ type: "broken", reason: "連線中斷：回應沒有內容" });
      return;
    }
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = "";
    const take = (text: string): boolean => {
      if (text.trim() === "") return true;
      try {
        emit(JSON.parse(text) as E);
        return true;
      } catch (e) {
        emit({ type: "broken", reason: `連線中斷：${errorText(e)}` });
        return false;
      }
    };
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let nl = buf.indexOf("\n");
      while (nl >= 0) {
        const one = buf.slice(0, nl);
        buf = buf.slice(nl + 1);
        if (!take(one)) {
          await reader.cancel().catch(() => undefined);
          return;
        }
        nl = buf.indexOf("\n");
      }
    }
    buf += dec.decode();
    if (!take(buf)) return;
    // 正常結束但事情沒做完（沒有 ready 也沒有 fail、或關係沒到）：當成斷線，由 reducer 判斷標哪幾行。
    emit({ type: "broken", reason: "連線中斷：串流在讀完之前結束" });
  } catch (e) {
    if (signal?.aborted) return;
    emit({ type: "broken", reason: `連線中斷：${errorText(e)}` });
  }
}

// 讀 /api/load，一行一個 JSON。每個事件交給 emit。search 預設取目前網址，測試才傳。
export async function runLoad(
  doFetch: typeof fetch,
  emit: (a: LoadAction) => void,
  signal?: AbortSignal,
  search: string = globalThis.location?.search ?? "",
): Promise<void> {
  await readEvents<LoadEvent>(doFetch, loadUrl(search), emit, signal);
}

// 打開控制台時讀一次。start 是 false 時不發請求（直接開任務網址，等單筆讀完才開始）；變成 true 才讀。
export function useLoad(start: boolean = true): LoadState {
  const [state, setState] = useState<LoadState>(() => initialLoad(performance.now()));
  useEffect(() => {
    if (!start) return;
    const ctl = new AbortController();
    void runLoad(fetch, (a) => setState((s) => reduceLoad(s, a, performance.now())), ctl.signal);
    return () => ctl.abort();
  }, [start]);
  return state;
}
