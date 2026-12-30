// 外迴圈的狀況：整個前端共用一份。specs/outer-loop-entry/design.md 第 6 節 B。
// 定時的那一份跟著 useGateWatch 讀的 /api/notify-watch 回來，這裡不另起計時器。
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { Console } from "../../shared/model.ts";
import type { OuterStatus } from "../../shared/outer-loop.ts";
import { SHOWCASE } from "../showcase/flag.ts";

export interface OuterStatusStore {
  // null 是還沒讀到。
  status: OuterStatus | null;
  // 讀取開始時呼叫，回傳的函式在讀完時呼叫。比它晚開始的讀取已經套用，就丟掉。
  take(): (status: OuterStatus) => void;
  // 馬上讀一次 ?only=outer。
  refresh(): void;
}

export const OuterStatusContext = createContext<OuterStatusStore>({ status: null, take: () => () => {}, refresh: () => {} });
export const useOuterStatusContext = (): OuterStatusStore => useContext(OuterStatusContext);

const TONES: readonly unknown[] = ["queue", "station", "wait", "error"];
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function isStatus(v: unknown): v is OuterStatus {
  if (!isObj(v)) return false;
  if (v.ok === false) return true;
  if (v.ok !== true || typeof v.ran !== "boolean") return false;
  const b = v.badge;
  return b === null || (isObj(b) && TONES.includes(b.tone) && (b.mark === null || typeof b.mark === "string") && typeof b.text === "string");
}

// 通知那一支的回應裡的狀況。沒有 outer 欄位回 undefined（不動）；讀不懂回「讀不到」。
export function outerOf(body: unknown): OuterStatus | undefined {
  if (!isObj(body)) return { ok: false };
  if (body.outer === undefined) return undefined;
  return isStatus(body.outer) ? body.outer : { ok: false };
}

async function readOuterOnly(): Promise<OuterStatus | undefined> {
  try {
    const res = await fetch("/api/notify-watch?only=outer");
    return res.ok ? outerOf(await res.json()) : { ok: false };
  } catch {
    return { ok: false };
  }
}

// info 到手讀一次，icon 不用等第一個 10 秒。展示版不讀，永遠是 null。
export function useOuterStatus(info: Console | null): OuterStatusStore {
  const [status, setStatus] = useState<OuterStatus | null>(null);
  // 讀取照開始的順序編號；applied 是已經套用的那一次。
  const started = useRef(0);
  const applied = useRef(0);
  const take = useCallback(() => {
    const mine = ++started.current;
    return (next: OuterStatus): void => {
      if (mine < applied.current) return;
      applied.current = mine;
      setStatus(next);
    };
  }, []);
  const refresh = useCallback(() => {
    if (SHOWCASE) return;
    const done = take();
    void readOuterOnly().then((next) => {
      if (next !== undefined) done(next);
    });
  }, [take]);
  const ready = info !== null;
  useEffect(() => {
    if (ready) refresh();
  }, [ready, refresh]);
  return useMemo(() => ({ status, take, refresh }), [status, take, refresh]);
}
