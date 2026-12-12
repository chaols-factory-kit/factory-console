import { useCallback, useEffect, useRef, useState } from "react";
import type { Relations, RelationsResponse } from "../../shared/model.ts";
import type { RelationsRetry } from "./RelationsRetryContext.ts";

// loading：請求還沒回來。loaded：回來了，status 是最上層的。
// failed：整個請求失敗（網路、502、回應讀不懂），每一筆都當 unreadable。
export type RelationsState =
  | { phase: "loading" }
  | { phase: "loaded"; status: RelationsResponse["status"]; relations: Record<number, Relations>; refreshFailed?: boolean }
  | { phase: "failed"; reason: string };

// 畫面上一筆任務的關係：讀取中，或一份 Relations。
export type RelationView = { status: "loading" } | Relations;

// 失敗時其他欄位一律是空的，與 server 的 Relations 一致。
function empty(status: "unreadable" | "no-credential", reason?: string): Relations {
  return { status, parent: null, children: [], blocked_by: [], blocked_by_unlisted: [], blocks: [], mentioned_by: [], ...(reason === undefined ? {} : { reason }) };
}

function isResponse(x: unknown): x is RelationsResponse {
  if (typeof x !== "object" || x === null) return false;
  const r = x as Record<string, unknown>;
  return (r.status === "ok" || r.status === "no-credential") && typeof r.relations === "object" && r.relations !== null;
}

// /api/relations 的回應（或 /api/load 的 relations 事件）轉成畫面用的狀態。
export function toRelationsState(body: RelationsResponse): RelationsState {
  return { phase: "loaded", status: body.status, relations: body.relations };
}

// 預覽情境：網址的 seed-fail 含 relations（不是 relations-once）才帶開關，重試一樣失敗。
export function relationsUrl(search: string = globalThis.location?.search ?? ""): string {
  const values = (new URLSearchParams(search).get("seed-fail") ?? "").split(",");
  return values.includes("relations") ? "/api/relations?seed-fail=relations" : "/api/relations";
}

export async function loadRelations(doFetch: typeof fetch = fetch): Promise<RelationsState> {
  try {
    const res = await doFetch(relationsUrl());
    const text = await res.text();
    if (!res.ok) return { phase: "failed", reason: `${res.status} ${text.slice(0, 500)}` };
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      return { phase: "failed", reason: `回應不是 JSON：${text.slice(0, 500)}` };
    }
    if (!isResponse(parsed)) return { phase: "failed", reason: `回應讀不懂：${text.slice(0, 500)}` };
    return toRelationsState(parsed);
  } catch (e) {
    return { phase: "failed", reason: e instanceof Error ? e.message : String(e) };
  }
}

// 任務載入之後才要，不跟任務放在同一個 Promise.all。enabled 為 false 時不發請求。
export function useRelations(enabled: boolean): RelationsState {
  const [state, setState] = useState<RelationsState>({ phase: "loading" });
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    void loadRelations().then((s) => {
      if (alive) setState(s);
    });
    return () => {
      alive = false;
    };
  }, [enabled]);
  return state;
}

// 首頁每次自動重讀成功（stamp 換了），關係也跟著重讀一次，換掉打開頁面時那一份。
// 重讀失敗就留著手上那一份，不降成讀不到。見 specs/blocked-by-who/design.md 的「輪詢更新任務」。
// 回傳 retry：廠主按重試時重讀一次。成功換掉手上那一份，失敗留著現在的狀態。進行中再按不重送。
export function useRelationsFollowPoll(base: RelationsState, stamp: string | null): { state: RelationsState; retry: RelationsRetry } {
  const [latest, setLatest] = useState<RelationsState | null>(null);
  const [retrying, setRetrying] = useState(false);
  // 最近一次輪詢重讀失敗：手上那一份是舊的。沒有的那一筆要回到「讀取失敗」，不能一直停在「讀取中」。
  const [refreshFailed, setRefreshFailed] = useState(false);
  const busy = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    if (stamp === null) return;
    let alive = true;
    void loadRelations().then((s) => {
      if (!alive) return;
      if (s.phase === "loaded") {
        setLatest(s);
        setRefreshFailed(false);
      } else {
        setRefreshFailed(true);
      }
    });
    return () => {
      alive = false;
    };
  }, [stamp]);
  const retry = useCallback((): void => {
    if (busy.current) return;
    busy.current = true;
    setRetrying(true);
    void loadRelations().then((s) => {
      busy.current = false;
      if (!mounted.current) return;
      if (s.phase === "loaded") {
        setLatest(s);
        setRefreshFailed(false);
      }
      setRetrying(false);
    });
  }, []);
  const held = latest ?? base;
  const state: RelationsState = refreshFailed && held.phase === "loaded" ? { ...held, refreshFailed: true } : held;
  return { state, retry: { failed: state.phase === "failed" || refreshFailed, retrying, retry } };
}

// 取某一筆任務的關係。整個請求失敗，或最上層 ok 卻沒有這一筆，都是 unreadable。
export function relationOf(state: RelationsState, number: number): RelationView {
  if (state.phase === "loading") return { status: "loading" };
  if (state.phase === "failed") return empty("unreadable", state.reason);
  if (state.status === "no-credential") return empty("no-credential");
  // 沒有這一筆：關聯比任務舊（還沒讀到）。重讀失敗過才算讀不到。
  return state.relations[number] ?? (state.refreshFailed ? empty("unreadable", "回應裡沒有這一筆") : { status: "loading" });
}
