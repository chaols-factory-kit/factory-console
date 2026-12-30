import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Task, TaskLoadEvent } from "../../shared/model.ts";
import { initialLoad, readEvents, reduceLoad, type LoadState } from "../load/useLoad.ts";
import { readTaskOnce } from "./readTaskOnce.ts";

export interface FullTask {
  task: Task | undefined;
  state: "ready" | "loading" | "failed" | "not-found";
  // failed 時是回應文字或例外訊息的原文，其餘是 null。
  reason: string | null;
  // loading 時有值（讀取畫面用），其餘 null。
  load: LoadState | null;
  retry: () => void;
  // 單筆重讀，換掉讀過的那一份。失敗不換、不報錯。
  refresh: () => Promise<void>;
}

// 預覽參數：seed-task-slow 只放行整數（server 再夾 0 到 5000），seed-task-fail 只放行四個 key。
export const SEED_TASK_FAIL_VALUES: readonly string[] = ["tasks", "pulls", "specs", "timeline"];

export function taskLoadUrl(number: number, search: string): string {
  const params = new URLSearchParams(search);
  const parts: string[] = [];
  const slow = params.get("seed-task-slow") ?? "";
  if (/^\d{1,5}$/.test(slow)) parts.push(`seed-task-slow=${slow}`);
  const fail = params.get("seed-task-fail") ?? "";
  if (SEED_TASK_FAIL_VALUES.includes(fail)) parts.push(`seed-task-fail=${fail}`);
  // 預覽情境：seed-cache 只放行整數。server 只在 seed 模式才讀它。
  const cache = params.get("seed-cache") ?? "";
  if (/^\d{1,9}$/.test(cache)) parts.push(`seed-cache=${cache}`);
  // 預覽情境：seed-action 只有 queued 影響單筆讀取（讀到的 PR 在合併佇列裡）。
  if (params.get("seed-action") === "queued") parts.push("seed-action=queued");
  const base = `/api/tasks/${number}/load`;
  return parts.length === 0 ? base : `${base}?${parts.join("&")}`;
}

interface Progress {
  number: number;
  load: LoadState;
  failure: string | null;
  notFound: boolean;
}

// 精簡版（slim）的任務換成完整版：向 /api/tasks/:n/load 讀一次，進度事件交給 reduceLoad。
// 不是精簡版就原樣回傳，不發請求。讀過的記在這個 hook 裡，同一次打開期間 poll 換了新的精簡版也不重讀。
// 離開那一筆就中止進行中的請求。
export function useFullTask(task: Task | undefined): FullTask {
  const cache = useRef(new Map<number, Task>());
  const [, bump] = useState(0);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [attempt, setAttempt] = useState(0);
  const number = task?.number;
  const needs = task?.slim === true && number !== undefined && !cache.current.has(number);

  useEffect(() => {
    if (!needs || number === undefined) return;
    const ctl = new AbortController();
    let terminal = false;
    setProgress({ number, load: initialLoad(performance.now()), failure: null, notFound: false });
    const update = (f: (p: Progress) => Progress): void => {
      setProgress((p) => (p === null || p.number !== number ? p : f(p)));
    };
    const fail = (reason: string): void => {
      terminal = true;
      update((p) => ({ ...p, failure: reason }));
    };
    void readEvents<TaskLoadEvent>(
      fetch,
      taskLoadUrl(number, globalThis.location?.search ?? ""),
      (a) => {
        if (ctl.signal.aborted) return;
        switch (a.type) {
          case "task":
            terminal = true;
            cache.current.set(number, a.task);
            bump((n) => n + 1);
            return;
          case "not-found":
            terminal = true;
            update((p) => ({ ...p, notFound: true }));
            return;
          case "fail":
            // 關係讀失敗不擋 task，後面還會有 task 事件。
            if (a.key === "relations") return;
            fail(a.reason);
            return;
          case "http-fail":
          case "broken":
            // 正常結束時 readEvents 還會補一個 broken：已經收尾的不理它。
            if (!terminal) fail(a.reason);
            return;
          default:
            update((p) => ({ ...p, load: reduceLoad(p.load, a, performance.now()) }));
        }
      },
      ctl.signal,
    );
    return () => ctl.abort();
  }, [needs, number, attempt]);

  const retry = useCallback(() => {
    setProgress(null);
    setAttempt((n) => n + 1);
  }, []);

  // 動作成功之後單筆重讀：換掉讀過的那一份。失敗不換、不報錯。
  const refresh = useCallback(async (): Promise<void> => {
    if (number === undefined) return;
    const got = await readTaskOnce(number);
    if (got === null) return;
    cache.current.set(number, got.task);
    bump((n) => n + 1);
  }, [number]);

  const full = task === undefined ? undefined : cache.current.get(task.number);
  // 只換 line、body、label_events、cached_at；其餘用清單裡最新的。換完就不是精簡版。
  const merged = useMemo(() => {
    if (task === undefined || task.slim !== true || full === undefined) return undefined;
    const { slim: _slim, cached_at: _cached, ...rest } = task;
    return { ...rest, line: full.line, body: full.body, label_events: full.label_events, ...(full.cached_at === undefined ? {} : { cached_at: full.cached_at }) } as Task;
  }, [task, full]);

  if (task === undefined || task.slim !== true) return { task, state: "ready", reason: null, load: null, retry, refresh };
  if (merged !== undefined) return { task: merged, state: "ready", reason: null, load: null, retry, refresh };
  const mine = progress !== null && progress.number === task.number ? progress : null;
  if (mine?.notFound === true) return { task, state: "not-found", reason: null, load: null, retry, refresh };
  if (mine?.failure != null) return { task, state: "failed", reason: mine.failure, load: null, retry, refresh };
  // 效果還沒跑的那一拍沒有進度，load 是 null，畫面照舊畫占位。
  const load = mine?.load ?? null;
  return { task, state: "loading", reason: null, load, retry, refresh };
}
