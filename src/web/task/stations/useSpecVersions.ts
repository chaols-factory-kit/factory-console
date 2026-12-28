import { useEffect, useMemo, useReducer, useState } from "react";
import type { SpecVersion } from "../../../shared/model.ts";
import { fetchSpecVersions } from "../../api.ts";

// idle：還沒展開，沒讀。unavailable：讀不到，reason 是原因；畫面只對那一輪寫「讀不到這一版」，不擋其他步驟。
// previous 只有重讀（檔案變了）才帶：上一次讀到的版本，上一次沒讀到是空陣列。
export type SpecVersionsState =
  | { phase: "idle" }
  | { phase: "loading"; previous?: SpecVersion[] }
  | { phase: "loaded"; versions: SpecVersion[] }
  | { phase: "unavailable"; reason: string; previous?: SpecVersion[] };

// 讀到的歷史，一個任務一份。由 TaskPage 持有（跟 queueCache、detailCache 同一個做法），
// 換任務整頁重掛就丟。切站再切回，規格站重掛，從這裡拿，不再打請求。
// rev 是讀的當下那個檔案的 sha。
export interface SpecVersionsCache {
  states: Map<string, { rev: string; state: SpecVersionsState }>;
  listeners: Set<() => void>;
}

function readBefore(state: SpecVersionsState): SpecVersion[] {
  if (state.phase === "loaded") return state.versions;
  if (state.phase === "idle") return [];
  return state.previous ?? [];
}

export function newSpecVersionsCache(): SpecVersionsCache {
  return { states: new Map(), listeners: new Set() };
}

// 只在廠主展開某一輪的文件步驟（enabled 為 true）時才讀。自己不輪詢：rev 沒變就用讀過的，變了才重讀一次。
// 讀到一半換了別的檔案或卸載，那一次照樣讀完、存進快取；只是不再叫已卸載的畫面重畫。
// 沒給 cache 時快取只活在這個元件裡。
export function useSpecVersions(feature: string, file: string, enabled: boolean, cache?: SpecVersionsCache, rev = ""): SpecVersionsState {
  const key = `${feature}/${file}`;
  const own = useState<SpecVersionsCache>(newSpecVersionsCache)[0];
  const store = cache ?? own;
  const [, redraw] = useReducer((n: number) => n + 1, 0);

  useEffect(() => {
    store.listeners.add(redraw);
    return () => {
      store.listeners.delete(redraw);
    };
  }, [store]);

  useEffect(() => {
    const held = store.states.get(key);
    if (!enabled || held?.rev === rev) return;
    const again = held === undefined ? {} : { previous: readBefore(held.state) };
    const mine = { rev, state: { phase: "loading", ...again } as SpecVersionsState };
    let current = mine;
    const settle = (state: SpecVersionsState): void => {
      // 讀到一半檔案又變了：舊的回應不蓋新的。
      if (store.states.get(key) !== current) return;
      current = { rev, state };
      store.states.set(key, current);
      for (const l of store.listeners) l();
    };
    store.states.set(key, mine);
    for (const l of store.listeners) l();
    fetchSpecVersions(feature, file).then(
      (r) => settle(r.versions.length === 0 ? { phase: "unavailable", reason: r.reason ?? "沒有歷史版本", ...again } : { phase: "loaded", versions: r.versions }),
      (e: unknown) => settle({ phase: "unavailable", reason: e instanceof Error ? e.message : String(e), ...again }),
    );
  }, [enabled, key, rev, feature, file, store]);

  const held = store.states.get(key);
  return useMemo((): SpecVersionsState => {
    if (held === undefined) return { phase: "idle" };
    // 檔案剛變、重讀還沒開始的那一次畫面：舊的結果不能當成現在的。
    return held.rev === rev ? held.state : { phase: "loading", previous: readBefore(held.state) };
  }, [held, rev]);
}
