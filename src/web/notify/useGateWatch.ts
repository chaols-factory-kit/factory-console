import { useEffect, useMemo, useRef, useState } from "react";
import { arrivals, pendingGates, type PendingGate } from "../../shared/gate-notify.ts";
import { type HandlingCtx, isParked, NO_HANDLING_CTX, taskHandling } from "../../shared/handling.ts";
import type { Console, PollResponse, Task } from "../../shared/model.ts";
import { parseSeedPollMs, parseSeedPollScript, POLL_INTERVAL_MS } from "../../shared/poll.ts";
import { mergePoll, openNumbers } from "../poll/mergePoll.ts";
import { SHOWCASE } from "../showcase/flag.ts";
import { sendDesktop } from "./desktop.ts";
import type { ToastBatch } from "./matchToast.ts";

export interface GateWatch {
  pendingCount: number;
  // 分頁標題用：親自決定與自動決定各幾筆，合計等於 pendingCount。
  pendingByHandling: { owner: number; parked: number; auto: number };
  batch: PendingGate[];
  // 頁內提示用：這一批新到的關卡加新進異常的任務。每一批一個新物件；還沒有新批是 null。
  toast: ToastBatch | null;
  // 非首頁自己讀成功的次數。首頁不算（首頁有 usePoll）。手機版的版本靠它判斷該重讀了。
  reads: number;
}

// 觀察者。首頁用 usePoll 的輸出（homeTasks）；非首頁自己每 10 秒讀 /api/poll，
// 結果只拿來算標題與提示，不換掉頁面的 tasks。已知集合只在這個 ref 裡，頁面重載就沒了。
export function useGateWatch(input: {
  info: Console | null;
  onHome: boolean;
  homeTasks: Task[] | null;
  search?: string;
  // /api/load 的完整版，瘦的任務換回去時的起點（mergeSlim）。
  tasks?: Task[] | null;
  // 判處理方式用的設定與關係。沒給就全當親自決定。
  handling?: HandlingCtx;
}): GateWatch {
  const { info, onHome, homeTasks } = input;
  const initialRef = useRef<Task[] | null>(null);
  initialRef.current = input.tasks ?? null;
  const knownTasks = useRef<Map<number, Task> | null>(null);
  const search = input.search ?? globalThis.location?.search ?? "";
  const seed = info?.source === "seed";
  const intervalMs = seed ? parseSeedPollMs(search) : POLL_INTERVAL_MS;
  const script = seed ? parseSeedPollScript(search) : null;
  const ready = info !== null;

  const [own, setOwn] = useState<Task[] | null>(null);
  const [reads, setReads] = useState(0);
  const [batch, setBatch] = useState<PendingGate[]>([]);
  const [toast, setToast] = useState<ToastBatch | null>(null);
  const known = useRef<Set<string> | null>(null);
  const knownProblems = useRef<Set<string> | null>(null);
  const step = useRef(0);

  useEffect(() => {
    if (SHOWCASE || onHome || !ready) return;
    let stopped = false;
    let timer: number | undefined;
    let ctl: AbortController | null = null;

    const schedule = (): void => {
      timer = window.setTimeout(() => void run(), intervalMs);
    };
    const run = async (): Promise<void> => {
      if (ctl !== null || stopped) return;
      const mine = new AbortController();
      ctl = mine;
      step.current += 1;
      try {
        knownTasks.current ??= new Map((initialRef.current ?? []).map((t) => [t.number, t]));
        const seedQ = seed ? `&step=${step.current}${script === null ? "" : `&seed-script=${encodeURIComponent(script)}`}` : "";
        const url = `/api/poll?open=${openNumbers(knownTasks.current).join(",")}${seedQ}`;
        const res = await fetch(url, { signal: mine.signal });
        if (!res.ok) return;
        const body = (await res.json()) as Partial<PollResponse> | null;
        if (stopped || body === null || !Array.isArray(body.tasks)) return;
        setOwn(mergePoll({ tasks: body.tasks, gone: Array.isArray(body.gone) ? body.gone : [] }, knownTasks.current));
        setReads((n) => n + 1);
      } catch {
        // 讀取失敗：不通知，標題與提示照舊，下一輪再試。
      } finally {
        if (ctl === mine) ctl = null;
        if (!stopped) schedule();
      }
    };

    schedule();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      ctl?.abort();
    };
  }, [onHome, ready, seed, script, intervalMs]);

  // 首頁讀到的也記下來，離開首頁之後筆數不退回打開時的舊值。
  useEffect(() => {
    if (onHome && homeTasks !== null) setOwn(homeTasks);
  }, [onHome, homeTasks]);

  const tasks = onHome ? homeTasks : (own ?? homeTasks);
  const handlingCtx = input.handling ?? NO_HANDLING_CTX;
  const pending = useMemo(() => (tasks === null ? [] : pendingGates(tasks, handlingCtx)), [tasks, handlingCtx]);
  // 分頁標題的三個數字：親自決定與自動決定照關卡項目數，合計等於 pending.length；待開工不進 pending，另外照任務算。
  const pendingByHandling = useMemo(() => {
    const byNumber = new Map((tasks ?? []).map((t) => [t.number, t]));
    const out = { owner: 0, parked: 0, auto: 0 };
    for (const g of pending) {
      const t = byNumber.get(g.number);
      if (t !== undefined && taskHandling(t, handlingCtx) === "auto") out.auto += 1;
      else out.owner += 1;
    }
    for (const t of tasks ?? []) if (t.state === "open" && isParked(t)) out.parked += 1;
    return out;
  }, [tasks, pending, handlingCtx]);

  useEffect(() => {
    if (tasks === null) return;
    // 出問題：任務開著而且在異常框。已知集合與關卡的分開，離開異常框就拿掉，再進來算新到。
    const brokenKeys = new Map<string, number>();
    for (const t of tasks) if (t.state === "open" && t.place?.box === "異常") brokenKeys.set(`${t.number}:異常`, t.number);
    if (known.current === null || knownProblems.current === null) {
      known.current = new Set(pending.map((g) => g.key));
      knownProblems.current = new Set(brokenKeys.keys());
      return;
    }
    for (const k of knownProblems.current) if (!brokenKeys.has(k)) knownProblems.current.delete(k);
    const freshProblems: number[] = [];
    for (const [k, n] of brokenKeys) {
      if (knownProblems.current.has(k)) continue;
      knownProblems.current.add(k);
      freshProblems.push(n);
    }
    const fresh = arrivals(pending, known.current);
    if (fresh.length === 0 && freshProblems.length === 0) return;
    if (fresh.length > 0) {
      for (const g of fresh) known.current.add(g.key);
      setBatch(fresh);
      sendDesktop(fresh);
    }
    setToast({ gates: fresh, problems: freshProblems });
  }, [tasks, pending]);

  return { pendingCount: pending.length, pendingByHandling, batch, toast, reads };
}
