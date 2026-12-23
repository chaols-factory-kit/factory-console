import { useCallback, useEffect, useRef, useState } from "react";
import type { Relations, Task, TaskLoadEvent, TaskNeighbor, TaskRawRelations, TaskRelationsRead } from "../../shared/model.ts";
import { initialLoad, readEvents, reduceLoad, type LoadState } from "../load/useLoad.ts";
import { TASK_LOAD_KEYS } from "../load/pageNeeds.ts";
import type { RelationsState } from "../relations/useRelations.ts";
import type { Route } from "../route.ts";
import { taskLoadUrl } from "./useFullTask.ts";
import { readTaskOnce, type TaskOnce } from "./readTaskOnce.ts";

// 直接開任務網址（開著或已關）時，先讀單筆，讀完就畫任務頁，不等整座工廠的 ready。
// 規格見 specs/task-direct-open/design.md 6.4。

export interface DirectTask {
  // idle：不是直接開任務網址，或進頁時 ready 已經有了。
  phase: "idle" | "loading" | "ready" | "failed" | "not-found";
  task: Task | undefined;
  // 別筆卡片的最小資料。
  neighbors: TaskNeighbor[];
  // 由單筆讀到的關係組成，與 /api/load 的 relations 同一個形狀。讀完之前是 loading。
  relations: RelationsState;
  // loading 時有值（讀取畫面用），其餘 null。
  load: LoadState | null;
  // failed 時是回應文字或例外訊息的原文，其餘 null。
  reason: string | null;
  retry: () => void;
  // 動作成功之後單筆重讀，換掉手上這一筆。失敗不換、不報錯。
  // 已經讀到的（App 同一次重抓）可以直接帶進來，不再讀第二次。
  refresh: (number: number, already?: TaskOnce | null) => Promise<void>;
  // 單筆讀取結束（成功、失敗、找不到都算）。useLoad 的 start 用它。
  settled: boolean;
}

interface Progress {
  number: number;
  load: LoadState;
  task: Task | null;
  neighbors: TaskNeighbor[];
  relationsRead: TaskRelationsRead | null;
  failure: string | null;
  notFound: boolean;
}

// 這一筆的原始關係（只有編號）換成畫面用的 Relations。
export function toRelations(raw: TaskRawRelations): Relations {
  return {
    status: "ok",
    parent: raw.parent ?? null,
    children: raw.sub_issues,
    blocked_by: raw.blocked_by,
    blocked_by_unlisted: [],
    blocks: raw.blocking,
    mentioned_by: raw.mentioned_by,
  };
}

function relationsStateOf(number: number, read: TaskRelationsRead | null): RelationsState {
  if (read === null) return { phase: "loading" };
  if (read.status === "unreadable") return { phase: "failed", reason: read.reason };
  return { phase: "loaded", status: "ok", relations: { [number]: toRelations(read.raw) } };
}

// 別筆卡片先只有標題與狀態：畫成沒有站資料的任務，其餘欄位用卡片現有的「沒有資料」寫法。
// 沒讀到標題的不給（卡片先顯示 #編號），整座工廠讀完再補。
export function neighborTasks(neighbors: readonly TaskNeighbor[]): Task[] {
  return neighbors.flatMap((n) =>
    n.title === undefined || n.state === undefined
      ? []
      : [
          {
            number: n.number,
            title: n.title,
            body: "",
            state: n.state,
            status_labels: [],
            kind_labels: [],
            severity: { level: null, labels: [], conflict: false },
            line: { stations: [], edges: [], current: null, previous_state: null, anomaly: false, anomaly_reasons: [], unknown_labels: [], waiting: [], waiting_items: [] },
            label_events: [],
            place: null,
            pulls: [],
          } as unknown as Task,
        ],
  );
}

const NONE: DirectTask = {
  phase: "idle",
  task: undefined,
  neighbors: [],
  relations: { phase: "loading" },
  load: null,
  reason: null,
  retry: () => {},
  refresh: () => Promise.resolve(),
  settled: false,
};

// ready 還沒有、而且路由是任務頁（桌面 task 或手機 m-task）有編號時讀一次。
// 同一筆一次進入只讀一次；離開那一筆就中止。
export function useDirectTask(route: Route, hasReady: boolean): DirectTask {
  const number = (route.page === "task" || route.page === "m-task") && route.number !== null ? route.number : null;
  const [progress, setProgress] = useState<Progress | null>(null);
  const [attempt, setAttempt] = useState(0);
  // 進頁那一刻 ready 有沒有：只在效果開始時看，ready 後來到手不重跑也不中止。
  const readyNow = useRef(hasReady);
  readyNow.current = hasReady;

  useEffect(() => {
    if (number === null || readyNow.current) return;
    const ctl = new AbortController();
    let terminal = false;
    setProgress({ number, load: initialLoad(performance.now(), TASK_LOAD_KEYS), task: null, neighbors: [], relationsRead: null, failure: null, notFound: false });
    const update = (f: (p: Progress) => Progress): void => {
      setProgress((p) => (p === null || p.number !== number ? p : f(p)));
    };
    void readEvents<TaskLoadEvent>(
      fetch,
      taskLoadUrl(number, globalThis.location?.search ?? ""),
      (a) => {
        if (ctl.signal.aborted) return;
        switch (a.type) {
          case "task":
            terminal = true;
            update((p) => ({ ...p, task: a.task, neighbors: a.neighbors, relationsRead: a.relations }));
            return;
          case "not-found":
            terminal = true;
            update((p) => ({ ...p, notFound: true }));
            return;
          case "fail":
            // 關係讀失敗不擋 task，後面還會有 task 事件。
            if (a.key === "relations") return;
            terminal = true;
            update((p) => ({ ...p, failure: a.reason }));
            return;
          case "http-fail":
          case "broken":
            // 正常結束時 readEvents 還會補一個 broken：已經收尾的不理它。
            if (!terminal) {
              terminal = true;
              update((p) => ({ ...p, failure: a.reason }));
            }
            return;
          default:
            update((p) => ({ ...p, load: reduceLoad(p.load, a, performance.now()) }));
        }
      },
      ctl.signal,
    );
    return () => ctl.abort();
  }, [number, attempt]);

  const retry = useCallback(() => {
    setProgress(null);
    setAttempt((n) => n + 1);
  }, []);

  // 動作成功之後單筆重讀：只換手上這一筆。不是這一筆、讀失敗都不動、不報錯。
  const refresh = useCallback(
    async (n: number, already?: TaskOnce | null): Promise<void> => {
      const got = already === undefined ? await readTaskOnce(n) : already;
      if (got === null) return;
      setProgress((p) => (p === null || p.number !== n || p.task === null ? p : { ...p, task: got.task, neighbors: got.neighbors, relationsRead: got.relations }));
    },
    [],
  );

  if (number === null) return { ...NONE, retry, refresh };
  const mine = progress !== null && progress.number === number ? progress : null;
  // 沒有這一筆的進度而且進頁時 ready 已有：不是直接開網址。
  if (mine === null && hasReady) return { ...NONE, retry, refresh };
  const relations = relationsStateOf(number, mine?.relationsRead ?? null);
  if (mine?.notFound === true) return { ...NONE, phase: "not-found", relations, retry, refresh, settled: true };
  if (mine?.failure != null) return { ...NONE, phase: "failed", reason: mine.failure, relations, retry, refresh, settled: true };
  if (mine?.task != null) return { ...NONE, phase: "ready", task: mine.task, neighbors: mine.neighbors, relations, retry, refresh, settled: true };
  // 效果還沒跑的那一拍沒有進度，load 是 null。
  return { ...NONE, phase: "loading", load: mine?.load ?? null, relations, retry, refresh };
}
