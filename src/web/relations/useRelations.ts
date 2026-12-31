import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Relations, RelationsResponse } from "../../shared/model.ts";
import { rereadDelayMs } from "./backoff.ts";

// 兩個 hook 共用的重讀參數：paused 為真不讀；baseMs 是正常輪詢的間隔，退避從它起算。
export type RereadOpts = { paused: boolean; baseMs: number };

// 頁面在前景才讀。不在前景當暫停。
function usePageVisible(): boolean {
  const [visible, setVisible] = useState(() => typeof document === "undefined" || document.visibilityState === "visible");
  useEffect(() => {
    const on = (): void => setVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", on);
    on();
    return () => document.removeEventListener("visibilitychange", on);
  }, []);
  return visible;
}

// 一次性的計時器，同時只有一個：設新的會先清掉舊的。
function useOneShot(): { set: (ms: number, fn: () => void) => void; clear: () => void } {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clear = useCallback((): void => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  }, []);
  const set = useCallback(
    (ms: number, fn: () => void): void => {
      clear();
      timer.current = setTimeout(() => {
        timer.current = null;
        fn();
      }, ms);
    },
    [clear],
  );
  return useMemo(() => ({ set, clear }), [set, clear]);
}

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

// 帶編號那一條的網址。預覽情境只放行 seed-closed-relations=fail 與整數的 seed-relations-slow（specs/list-loading/design.md 6.1）。
function numbersUrl(numbers: number[], fresh: boolean, search: string = globalThis.location?.search ?? ""): string {
  const params = new URLSearchParams(search);
  let url = `/api/relations?numbers=${numbers.join(",")}`;
  if (fresh && numbers.length === 1) url += "&fresh=1";
  if (params.get("seed-closed-relations") === "fail") url += "&seed-closed-relations=fail";
  const slow = params.get("seed-relations-slow");
  if (slow !== null && /^\d+$/.test(slow)) url += `&seed-relations-slow=${slow}`;
  return url;
}

// 帶編號時讀那幾筆（server 的 numbers 路徑，不讀清單）；不帶就是輪詢那一條。
// fresh 只對一個編號：server 讀線上，失敗才退回快取。
export async function loadRelations(doFetch: typeof fetch = fetch, numbers?: number[], fresh = false): Promise<RelationsState> {
  try {
    const res = await doFetch(numbers === undefined ? relationsUrl() : numbersUrl(numbers, fresh));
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
// 輪詢只回開著的任務：新的有的編號換掉手上那一筆，手上有、新的沒有的（已關）留著。
// 手上不是 loaded（讀取中或失敗）沒有東西可以留，直接用新的。最上層 no-credential 也直接用新的。
export function mergeRelations(held: RelationsState, incoming: RelationsState): RelationsState {
  if (incoming.phase !== "loaded" || incoming.status !== "ok") return incoming;
  if (held.phase !== "loaded" || held.status !== "ok") return incoming;
  return { phase: "loaded", status: "ok", relations: { ...held.relations, ...incoming.relations } };
}

// 重讀節奏見 specs/relations-auto-reread/design.md 6.1：
// 讀失敗就退避（10 秒起、加倍、5 分鐘封頂），自己的計時器到了就重讀，讀到歸零。
// 暫停（額度用完、頁面不在前景）不讀、不排計時器，回來之後從 baseMs 起算讀一次。
export function useRelationsFollowPoll(
  base: RelationsState,
  stamp: string | null,
  opts: RereadOpts,
): { state: RelationsState; failed: boolean } {
  const [latest, setLatest] = useState<RelationsState | null>(null);
  const baseRef = useRef(base);
  baseRef.current = base;
  // 最近一次輪詢重讀失敗：手上那一份是舊的。沒有的那一筆要回到「讀取失敗」，不能一直停在「讀取中」。
  const [refreshFailed, setRefreshFailed] = useState(false);
  const visible = usePageVisible();
  const active = !opts.paused && visible;
  const activeRef = useRef(active);
  activeRef.current = active;
  const baseMsRef = useRef(opts.baseMs);
  baseMsRef.current = opts.baseMs;
  const busy = useRef(false);
  const mounted = useRef(true);
  const failures = useRef(0);
  const nextAllowed = useRef(0);
  // 有一次該讀的沒讀到（失敗，或暫停時錯過）。暫停結束才需要補讀。
  const pending = useRef(false);
  const wasActive = useRef(true);
  const timer = useOneShot();
  const attemptRef = useRef<() => void>(() => {});
  const attempt = useCallback((): void => {
    if (busy.current) return;
    busy.current = true;
    void loadRelations().then((s) => {
      busy.current = false;
      if (!mounted.current) return;
      if (s.phase === "loaded") {
        failures.current = 0;
        nextAllowed.current = 0;
        pending.current = false;
        timer.clear();
        setLatest((prev) => mergeRelations(prev ?? baseRef.current, s));
        setRefreshFailed(false);
        return;
      }
      failures.current += 1;
      const delay = rereadDelayMs(failures.current, baseMsRef.current);
      nextAllowed.current = Date.now() + delay;
      pending.current = true;
      setRefreshFailed(true);
      if (!activeRef.current) {
        timer.clear();
        return;
      }
      timer.set(delay, () => {
        if (activeRef.current) attemptRef.current();
      });
    });
  }, [timer]);
  attemptRef.current = attempt;
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      timer.clear();
    };
  }, [timer]);
  useEffect(() => {
    if (stamp === null) return;
    if (!activeRef.current) {
      pending.current = true;
      return;
    }
    if (Date.now() < nextAllowed.current) return;
    attemptRef.current();
  }, [stamp]);
  useEffect(() => {
    const was = wasActive.current;
    wasActive.current = active;
    if (!active) {
      timer.clear();
      return;
    }
    if (!was && pending.current) {
      failures.current = 0;
      nextAllowed.current = 0;
      timer.set(baseMsRef.current, () => {
        if (activeRef.current) attemptRef.current();
      });
    }
  }, [active, timer]);
  // 打開頁面時就讀失敗了（base 是 failed），而這一頁沒有輪詢（手機首頁）就不會有 stamp。
  // 不能等 stamp：照第一次失敗起算，自己排計時器重讀。已經有重讀在跑（failures 不是 0）就不再排。
  const baseFailed = base.phase === "failed" && latest === null;
  useEffect(() => {
    if (!baseFailed || failures.current !== 0 || busy.current) return;
    pending.current = true;
    if (!active) return;
    failures.current = 1;
    const delay = rereadDelayMs(1, baseMsRef.current);
    nextAllowed.current = Date.now() + delay;
    timer.set(delay, () => {
      if (activeRef.current) attemptRef.current();
    });
  }, [baseFailed, active, timer]);
  // 輪詢可能比開站的關聯先回來，那一份只有開著的任務：開站的到了墊在底下，已關任務的才不會不見。
  const held = useMemo(() => (latest === null ? base : mergeRelations(base, latest)), [base, latest]);
  const state: RelationsState = refreshFailed && held.phase === "loaded" ? { ...held, refreshFailed: true } : held;
  const failed = state.phase === "failed" || refreshFailed;
  return { state, failed };
}

// 一個 /api/relations?numbers= 請求最多收幾個編號，與 server 一致。
export const NUMBERS_BATCH = 200;

// 手上沒有，或狀態不是 ok 的編號。
export function unheld(base: RelationsState, numbers: number[]): number[] {
  const held: Record<number, Relations> = base.phase === "loaded" ? base.relations : {};
  return numbers.filter((n) => held[n]?.status !== "ok");
}

// 頁面打開時讀已關任務的關係。key 變成非 null 時讀一次，編號每 200 個一批、依序發。
// key 沒換、編號多了（重讀帶回剛關掉的）就補讀沒試過的；試過沒成功的照舊走退避。
// 成功的換進手上那幾筆；blocks 保留手上原本的，因為 numbers 路徑算不出完整的 blocks。
// 失敗：手上沒有的那幾筆是讀不到（接重試），手上有的留著。讀取中手上沒有就照舊是 loading。
// settled：這一頁要讀的已經讀完（成功或失敗都算）。key 是 null 或編號是空的就是真；key 換了回到假。
// reuseHeld：手上（開站讀到的）是 ok 的不讀，只讀缺的。openPending：開站的關聯還在讀，先不讀也還沒讀完。
// 見 specs/list-loading/design.md 6.3。
export function useClosedRelations(
  base: RelationsState,
  numbers: number[],
  key: string | null,
  opts: RereadOpts,
  reuseHeld = false,
  openPending = false,
): { state: RelationsState; failed: boolean; settled: boolean } {
  const [fetched, setFetched] = useState<Record<number, Relations>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [settledKey, setSettledKey] = useState<string | null>(null);
  const waiting = reuseHeld && (openPending || base.phase === "loading");
  // 這一次要讀的編號。沒有憑證時讀了也沒有。
  const wanted = !reuseHeld
    ? numbers
    : waiting || (base.phase === "loaded" && base.status !== "ok")
      ? []
      : unheld(base, numbers).filter((n) => fetched[n]?.status !== "ok");
  const numbersRef = useRef(wanted);
  numbersRef.current = wanted;
  const keyRef = useRef(key);
  keyRef.current = key;
  const visible = usePageVisible();
  const active = !opts.paused && visible;
  const activeRef = useRef(active);
  activeRef.current = active;
  const baseMsRef = useRef(opts.baseMs);
  baseMsRef.current = opts.baseMs;
  const mounted = useRef(true);
  const busy = useRef(false);
  // key 換一次加一：舊 key 還在飛的請求回來，結果丟掉。
  const gen = useRef(0);
  // 單筆任務頁（key 是 task:<n>）讀線上；已完成頁、規格頁不帶。
  const fresh = key !== null && key.startsWith("task:");
  const freshRef = useRef(fresh);
  freshRef.current = fresh;
  // 這個 key 已經讀到的編號（整批回 ok 才算）。重讀只送不在裡面的。
  const done = useRef<Set<number>>(new Set());
  // 這個 key 試過的編號，與其中請求失敗、還沒讀到的。
  const tried = useRef<Set<number>>(new Set());
  const broken = useRef<Set<number>>(new Set());
  const failures = useRef(0);
  const pending = useRef(false);
  // 重試的時間到的時候正在讀別的，那一次沒讀到：這一輪讀完要補。
  const retryDue = useRef(false);
  const wasActive = useRef(true);
  const timer = useOneShot();
  const runRef = useRef<(onlyNew?: boolean) => Promise<void>>(async () => {});
  const untried = useCallback((): number[] => numbersRef.current.filter((n) => !tried.current.has(n)), []);
  // 讀還沒讀到的編號（onlyNew：只讀沒試過的），每 200 個一批。回傳失敗的原因，全部成功是 null。
  const readMissing = useCallback(async (myGen: number, onlyNew: boolean): Promise<string | null> => {
    const all = onlyNew ? untried() : numbersRef.current.filter((n) => !done.current.has(n));
    let reason: string | null = null;
    for (let i = 0; i < all.length; i += NUMBERS_BATCH) {
      if (gen.current !== myGen) return null;
      const batch = all.slice(i, i + NUMBERS_BATCH);
      const s = await loadRelations(fetch, batch, freshRef.current);
      if (gen.current !== myGen) return null;
      for (const n of batch) tried.current.add(n);
      if (s.phase !== "loaded") {
        if (s.phase === "failed") {
          reason = s.reason;
          for (const n of batch) broken.current.add(n);
        }
        continue;
      }
      for (const n of batch) broken.current.delete(n);
      if (s.status !== "ok") continue;
      for (const n of batch) done.current.add(n);
      if (mounted.current) setFetched((prev) => ({ ...prev, ...s.relations }));
    }
    return reason;
  }, [untried]);
  const run = useCallback(async (onlyNew = false): Promise<void> => {
    if (busy.current) {
      if (!onlyNew) retryDue.current = true;
      return;
    }
    busy.current = true;
    const myGen = gen.current;
    const reason = await readMissing(myGen, onlyNew);
    if (gen.current !== myGen) return;
    busy.current = false;
    if (!mounted.current) return;
    const due = retryDue.current;
    retryDue.current = false;
    setSettledKey(keyRef.current);
    // 只讀新的那一輪成功了，舊的失敗還在：原因與排著的重試都不動。
    const stillBroken = numbersRef.current.some((n) => broken.current.has(n));
    if (reason === null && !stillBroken) {
      setFailure(null);
      failures.current = 0;
      pending.current = false;
      timer.clear();
    } else if (reason !== null) {
      setFailure(reason);
      // 只讀新的那一輪失敗、舊的已經排著重試：不把它往後推。
      // 排著的那一次已經到期（due）就沒有計時器了，要重排。
      if (!(onlyNew && pending.current && !due)) {
        failures.current += 1;
        pending.current = true;
        if (!activeRef.current) timer.clear();
        else
          timer.set(rereadDelayMs(failures.current, baseMsRef.current), () => {
            if (activeRef.current) void runRef.current();
          });
      }
    } else if (due && activeRef.current) {
      // 新的讀到了，補上被擠掉的那一次重試。暫停中的話，回來那一段會補。
      void runRef.current();
      return;
    }
    // 讀的途中編號又多了：再讀一輪。
    if (activeRef.current && untried().length > 0) void runRef.current(true);
  }, [readMissing, timer, untried]);
  runRef.current = run;
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      gen.current += 1;
      timer.clear();
    };
  }, [timer]);
  useEffect(() => {
    gen.current += 1;
    busy.current = false;
    done.current = new Set();
    tried.current = new Set();
    broken.current = new Set();
    failures.current = 0;
    pending.current = false;
    retryDue.current = false;
    timer.clear();
    setFailure(null);
    if (key === null || numbersRef.current.length === 0) return;
    if (!activeRef.current) {
      pending.current = true;
      return;
    }
    void runRef.current();
  }, [key, timer]);
  // 編號多了。寫在換 key 的 effect 後面：換 key 那一次已經在讀，這裡不重複。
  const signature = wanted.join(",");
  useEffect(() => {
    if (keyRef.current === null || untried().length === 0) return;
    if (!activeRef.current) {
      pending.current = true;
      return;
    }
    void runRef.current(true);
  }, [signature, untried]);
  useEffect(() => {
    const was = wasActive.current;
    wasActive.current = active;
    if (!active) {
      timer.clear();
      return;
    }
    if (!was && pending.current) {
      failures.current = 0;
      timer.set(baseMsRef.current, () => {
        if (activeRef.current) void runRef.current();
      });
    }
  }, [active, timer]);
  // 還沒試過的（剛補進來的）不因為別筆失敗就寫成讀不到。
  const asked = numbers.filter((n) => fetched[n] !== undefined || (failure !== null && tried.current.has(n)));
  let state: RelationsState = base;
  const heldRelations: Record<number, Relations> = base.phase === "loaded" ? base.relations : {};
  const usable = base.phase === "failed" || (base.phase === "loaded" && base.status === "ok");
  if (asked.length > 0 && usable) {
    const held = heldRelations;
    const relations: Record<number, Relations> = { ...held };
    for (const n of asked) {
      const got = fetched[n];
      // reuseHeld：別處讀到的「讀不到」不蓋掉手上 ok 的那一筆。
      if (got !== undefined && !(reuseHeld && got.status !== "ok" && held[n]?.status === "ok")) relations[n] = { ...got, blocks: held[n]?.blocks ?? [] };
      else if (held[n] === undefined) relations[n] = empty("unreadable", failure ?? undefined);
    }
    state = { phase: "loaded", status: "ok", relations };
  }
  const failed = failure !== null && numbers.some((n) => fetched[n] === undefined && heldRelations[n] === undefined);
  // reuseHeld 而且沒有要讀的：也算讀完。記下來，之後多出編號是背景補讀，畫面留著內容。
  const idle = reuseHeld && !waiting && wanted.length === 0;
  useEffect(() => {
    if (idle && key !== null) setSettledKey(key);
  }, [idle, key]);
  const settled = key === null || numbers.length === 0 || settledKey === key || idle;
  return { state, failed, settled };
}

// 取某一筆任務的關係。整個請求失敗，或最上層 ok 卻沒有這一筆，都是 unreadable。
export function relationOf(state: RelationsState, number: number): RelationView {
  if (state.phase === "loading") return { status: "loading" };
  if (state.phase === "failed") return empty("unreadable", state.reason);
  if (state.status === "no-credential") return empty("no-credential");
  // 沒有這一筆：關聯比任務舊（還沒讀到）。重讀失敗過才算讀不到。
  return state.relations[number] ?? (state.refreshFailed ? empty("unreadable", "回應裡沒有這一筆") : { status: "loading" });
}
