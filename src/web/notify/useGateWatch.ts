import { useEffect, useMemo, useRef, useState } from "react";
import { arrivals, pendingGates, type PendingGate } from "../../shared/gate-notify.ts";
import { type HandlingCtx, isParked, isQueueChecking, NO_HANDLING_CTX, taskHandling } from "../../shared/handling.ts";
import type { Console, Task } from "../../shared/model.ts";
import type { NotifyWatchResponse } from "../../shared/notify-watch.ts";
import type { OuterStatus } from "../../shared/outer-loop.ts";
import { parseSeedPollMs, parseSeedPollScript, POLL_INTERVAL_MS } from "../../shared/poll.ts";
import { outerOf } from "../outer/OuterStatusContext.tsx";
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
  // 自己讀成功的次數，首頁也算。版本靠它判斷該重讀了。
  reads: number;
  // 最近一次讀成功的任務（沒讀過就是 homeTasks）。手機不重讀的頁拿它算泡泡。
  tasks: Task[] | null;
}

// 觀察者。每一頁（含首頁）每 10 秒讀 /api/notify-watch，不看分頁看不看得見，
// 結果只拿來算標題與提示，不換掉頁面的 tasks。第一次讀到之前用 homeTasks 當起點。
// 已知集合只在這個 ref 裡，頁面重載就沒了。
export function useGateWatch(input: {
  info: Console | null;
  homeTasks: Task[] | null;
  search?: string;
  // 判處理方式用的設定與關係。沒給就全當親自決定。
  handling?: HandlingCtx;
  // 載入的那一份清單還在等合併佇列。背景讀取的清單不知道這件事，這段時間用 homeTasks。
  queuePending?: boolean;
  // 外迴圈的狀況交出去：每次讀取開始時叫它，讀完把 outer 或「讀不到」給它回的函式。
  takeOuter?: () => (status: OuterStatus) => void;
}): GateWatch {
  const { info, homeTasks } = input;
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
  const takeOuter = useRef(input.takeOuter);
  takeOuter.current = input.takeOuter;

  useEffect(() => {
    if (SHOWCASE || !ready) return;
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
      const giveOuter = takeOuter.current?.();
      try {
        const seedQ = seed ? `?step=${step.current}${script === null ? "" : `&seed-script=${encodeURIComponent(script)}`}` : "";
        const res = await fetch(`/api/notify-watch${seedQ}`, { signal: mine.signal });
        if (!res.ok) {
          giveOuter?.({ ok: false });
          return;
        }
        const body = (await res.json()) as Partial<NotifyWatchResponse> | null;
        if (stopped) return;
        if (body === null || !Array.isArray(body.tasks)) {
          giveOuter?.({ ok: false });
          return;
        }
        const outer = outerOf(body);
        if (outer !== undefined) giveOuter?.(outer);
        setOwn(body.tasks);
        setReads((n) => n + 1);
      } catch {
        // 讀取失敗：不通知，標題與提示照舊，下一輪再試。外迴圈的 icon 寫讀不到。
        if (!stopped) giveOuter?.({ ok: false });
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
  }, [ready, seed, script, intervalMs]);

  const tasks = input.queuePending === true ? homeTasks : (own ?? homeTasks);
  const handlingCtx = input.handling ?? NO_HANDLING_CTX;
  const pending = useMemo(() => (tasks === null ? [] : pendingGates(tasks, handlingCtx)), [tasks, handlingCtx]);
  // 合併佇列還沒定的：記成看過，不算進數字、不通知。
  const checking = useMemo(() => new Set((tasks ?? []).filter(isQueueChecking).map((t) => t.number)), [tasks]);
  const counted = useMemo(() => pending.filter((g) => !checking.has(g.number)), [pending, checking]);
  // 分頁標題的三個數字：親自決定與自動決定照關卡項目數，合計等於 counted.length；待開工不進 pending，另外照任務算。
  const pendingByHandling = useMemo(() => {
    const byNumber = new Map((tasks ?? []).map((t) => [t.number, t]));
    const out = { owner: 0, parked: 0, auto: 0 };
    for (const g of counted) {
      const t = byNumber.get(g.number);
      if (t !== undefined && taskHandling(t, handlingCtx) === "auto") out.auto += 1;
      else out.owner += 1;
    }
    for (const t of tasks ?? []) if (t.state === "open" && isParked(t)) out.parked += 1;
    return out;
  }, [tasks, counted, handlingCtx]);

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
    const arrived = arrivals(pending, known.current);
    for (const g of arrived) known.current.add(g.key);
    const fresh = arrived.filter((g) => !checking.has(g.number));
    if (fresh.length === 0 && freshProblems.length === 0) return;
    if (fresh.length > 0) {
      setBatch(fresh);
      sendDesktop(fresh);
    }
    setToast({ gates: fresh, problems: freshProblems });
  }, [tasks, pending, checking]);

  return { pendingCount: counted.length, pendingByHandling, batch, toast, reads, tasks };
}
