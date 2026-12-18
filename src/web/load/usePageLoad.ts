import { useCallback, useEffect, useState } from "react";
import type { LoadKey, PageLoadEvent } from "../../shared/model.ts";
import { initialLoad, readEvents, reduceLoad, type LoadState } from "./useLoad.ts";

export type PageLoadStatus = "idle" | "loading" | "ready" | "failed" | "not-found";

export interface PageLoad<T> {
  status: PageLoadStatus;
  body: T | undefined;
  reason: string | null;
  load: LoadState | null; // loading 與 failed 時有值
  // loading 且已過 delayMs；失敗不論秒數都是真。畫面看這一格決定畫讀取畫面還是占位塊。
  visible: boolean;
  retry: () => void;
}

interface Inner<T> {
  status: PageLoadStatus;
  body: T | undefined;
  reason: string | null;
  load: LoadState | null;
  late: boolean; // 已過 delayMs。這是畫面上的現在，不是進度。
}

const IDLE = { status: "idle", body: undefined, reason: null, load: null, late: false } as const;

// 第一次讀專用。url 是 null 時不發請求。見 specs/loading-screen-slow-pages/design.md 6.1。
export function usePageLoad<T>(url: string | null, keys: readonly LoadKey[], delayMs = 1000): PageLoad<T> {
  const [s, setS] = useState<Inner<T>>(IDLE as Inner<T>);
  const [attempt, setAttempt] = useState(0);
  const keysKey = keys.join(",");

  useEffect(() => {
    if (url === null) {
      setS(IDLE as Inner<T>);
      return;
    }
    const ctl = new AbortController();
    let finished = false;
    setS({ status: "loading", body: undefined, reason: null, load: initialLoad(performance.now(), keys), late: false });
    const timer = setTimeout(() => {
      if (!finished) setS((p) => (p.status === "loading" ? { ...p, late: true } : p));
    }, delayMs);
    const end = (): void => {
      finished = true;
      clearTimeout(timer);
    };
    // 失敗標在指定那一項；沒指定（斷線）標正在讀的、沒有就標第一個沒讀完的。failed 一律設真，不擋類的 key 也一樣。
    const fail = (reason: string, key?: LoadKey): void => {
      end();
      setS((p) => {
        if (p.load === null) return { ...p, status: "failed", reason };
        const target =
          key ?? (p.load.lines.find((l) => l.state === "run") ?? p.load.lines.find((l) => l.state !== "done") ?? p.load.lines[0])?.key;
        const next = target === undefined ? p.load : reduceLoad(p.load, { type: "fail", key: target, reason }, performance.now());
        return { ...p, status: "failed", reason, load: { ...next, failed: true } };
      });
    };
    void readEvents<PageLoadEvent<T>>(
      fetch,
      url,
      (a) => {
        if (finished || ctl.signal.aborted) return;
        switch (a.type) {
          case "result":
            end();
            setS((p) => ({ ...p, status: "ready", body: a.body }));
            return;
          case "not-found":
            end();
            setS((p) => ({ ...p, status: "not-found" }));
            return;
          case "fail":
            fail(a.reason, a.key);
            return;
          case "http-fail":
          case "broken":
            fail(a.reason);
            return;
          case "run":
          case "count":
          case "done":
            setS((p) => (p.load === null ? p : { ...p, load: reduceLoad(p.load, a, performance.now()) }));
        }
      },
      ctl.signal,
    );
    return () => {
      ctl.abort();
      end();
    };
    // keys 用 keysKey 比，免得每次 render 都是新陣列
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, keysKey, delayMs, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return {
    status: s.status,
    body: s.body,
    reason: s.reason,
    load: s.load,
    visible: s.status === "failed" || (s.status === "loading" && s.late),
    retry,
  };
}
