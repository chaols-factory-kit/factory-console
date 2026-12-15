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
  // relations-no-credential：輪詢重讀也要是 no-credential，不然首頁的橫幅在第一次重讀就被換掉。
  if (values.includes("relations-no-credential")) return "/api/relations?seed-fail=relations-no-credential";
  return values.includes("relations") ? "/api/relations?seed-fail=relations" : "/api/relations";
}

// 帶編號時讀那幾筆（server 的 numbers 路徑，不讀清單）；不帶就是輪詢那一條。
export async function loadRelations(doFetch: typeof fetch = fetch, numbers?: number[]): Promise<RelationsState> {
  try {
    const res = await doFetch(numbers === undefined ? relationsUrl() : `/api/relations?numbers=${numbers.join(",")}`);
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
// 輪詢只回開著的任務：新的有的編號換掉手上那一筆，手上有、新的沒有的（已關）留著。
// 手上不是 loaded（讀取中或失敗）沒有東西可以留，直接用新的。最上層 no-credential 也直接用新的。
export function mergeRelations(held: RelationsState, incoming: RelationsState): RelationsState {
  if (incoming.phase !== "loaded" || incoming.status !== "ok") return incoming;
  if (held.phase !== "loaded" || held.status !== "ok") return incoming;
  return { phase: "loaded", status: "ok", relations: { ...held.relations, ...incoming.relations } };
}

export function useRelationsFollowPoll(base: RelationsState, stamp: string | null): { state: RelationsState; retry: RelationsRetry } {
  const [latest, setLatest] = useState<RelationsState | null>(null);
  const baseRef = useRef(base);
  baseRef.current = base;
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
        setLatest((prev) => mergeRelations(prev ?? baseRef.current, s));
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
        setLatest((prev) => mergeRelations(prev ?? baseRef.current, s));
        setRefreshFailed(false);
      }
      setRetrying(false);
    });
  }, []);
  const held = latest ?? base;
  const state: RelationsState = refreshFailed && held.phase === "loaded" ? { ...held, refreshFailed: true } : held;
  return { state, retry: { failed: state.phase === "failed" || refreshFailed, retrying, retry } };
}

// 一個 /api/relations?numbers= 請求最多收幾個編號，與 server 一致。
export const NUMBERS_BATCH = 200;

// 頁面打開時讀已關任務的關係。key 變成非 null 時讀一次（輪詢不觸發），編號每 200 個一批、依序發。
// 成功的換進手上那幾筆；blocks 保留手上原本的，因為 numbers 路徑算不出完整的 blocks。
// 失敗：手上沒有的那幾筆是讀不到（接重試），手上有的留著。讀取中手上沒有就照舊是 loading。
// settled：這一頁要讀的已經讀完（成功或失敗都算）。key 是 null 或編號是空的就是真；key 換了回到假。
export function useClosedRelations(
  base: RelationsState,
  numbers: number[],
  key: string | null,
): { state: RelationsState; retry: RelationsRetry; settled: boolean } {
  const [fetched, setFetched] = useState<Record<number, Relations>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [settledKey, setSettledKey] = useState<string | null>(null);
  const [retrying, setRetrying] = useState(false);
  const numbersRef = useRef(numbers);
  numbersRef.current = numbers;
  const mounted = useRef(true);
  const busy = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  // 讀完全部批次。回傳失敗的原因，全部成功是 null。
  const readAll = useCallback(async (): Promise<string | null> => {
    const all = numbersRef.current;
    let reason: string | null = null;
    for (let i = 0; i < all.length; i += NUMBERS_BATCH) {
      const s = await loadRelations(fetch, all.slice(i, i + NUMBERS_BATCH));
      if (s.phase !== "loaded") {
        if (s.phase === "failed") reason = s.reason;
        continue;
      }
      if (s.status !== "ok") continue;
      if (mounted.current) setFetched((prev) => ({ ...prev, ...s.relations }));
    }
    return reason;
  }, []);
  useEffect(() => {
    if (key === null || numbersRef.current.length === 0) return;
    let alive = true;
    setFailure(null);
    void readAll().then((reason) => {
      if (!alive) return;
      setFailure(reason);
      setSettledKey(key);
    });
    return () => {
      alive = false;
    };
  }, [key, readAll]);
  const retry = useCallback((): void => {
    if (busy.current) return;
    busy.current = true;
    setRetrying(true);
    void readAll().then((reason) => {
      busy.current = false;
      if (!mounted.current) return;
      setFailure(reason);
      setRetrying(false);
    });
  }, [readAll]);

  const asked = numbers.filter((n) => fetched[n] !== undefined || failure !== null);
  let state: RelationsState = base;
  const heldRelations: Record<number, Relations> = base.phase === "loaded" ? base.relations : {};
  const usable = base.phase === "failed" || (base.phase === "loaded" && base.status === "ok");
  if (asked.length > 0 && usable) {
    const held = heldRelations;
    const relations: Record<number, Relations> = { ...held };
    for (const n of asked) {
      const got = fetched[n];
      if (got !== undefined) relations[n] = { ...got, blocks: held[n]?.blocks ?? [] };
      else if (held[n] === undefined) relations[n] = empty("unreadable", failure ?? undefined);
    }
    state = { phase: "loaded", status: "ok", relations };
  }
  const failed = failure !== null && numbers.some((n) => fetched[n] === undefined && heldRelations[n] === undefined);
  const settled = key === null || numbers.length === 0 || settledKey === key;
  return { state, retry: { failed, retrying, retry }, settled };
}

// 取某一筆任務的關係。整個請求失敗，或最上層 ok 卻沒有這一筆，都是 unreadable。
export function relationOf(state: RelationsState, number: number): RelationView {
  if (state.phase === "loading") return { status: "loading" };
  if (state.phase === "failed") return empty("unreadable", state.reason);
  if (state.status === "no-credential") return empty("no-credential");
  // 沒有這一筆：關聯比任務舊（還沒讀到）。重讀失敗過才算讀不到。
  return state.relations[number] ?? (state.refreshFailed ? empty("unreadable", "回應裡沒有這一筆") : { status: "loading" });
}
