import { useCallback, useEffect, useMemo, useState } from "react";
import type { UpdateLogItem, UpdateLogResponse } from "../../shared/update-log.ts";
import { buildDays, isFiltering, listHref, parseQuery, type DayGroup, type KindFilter, type Query } from "./model.ts";

export interface UpdateLogState {
  // null：還在讀。
  items: UpdateLogItem[] | null;
  error: string | null;
  query: Query;
  setKind: (k: KindFilter) => void;
  setText: (q: string) => void;
  days: DayGroup[];
  filtering: boolean;
  // 各日小事的展開狀態。有字時一律展開，不看這裡。
  isMinorOpen: (day: string) => boolean;
  toggleMinor: (day: string) => void;
  // 各日「再看 N 則」的展開狀態。
  isAllOpen: (day: string) => boolean;
  openAll: (day: string) => void;
}

// 讀 /api/update-log 一次。不輪詢、不計時器。篩選、搜尋、展開都只是前端狀態；
// 篩選與搜尋同時寫進網址的查詢參數（replaceState，不加歷史），內頁返回時回到同一個網址。
export function useUpdateLogItems(): { items: UpdateLogItem[] | null; error: string | null } {
  const [items, setItems] = useState<UpdateLogItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const res = await fetch("/api/update-log");
        if (!res.ok) {
          let why = `HTTP ${res.status}`;
          try {
            // 502 的內文是原因（純文字）。讀不到內文就只寫狀態碼。
            const text = (await res.text()).trim();
            if (text !== "") why = `${why}：${text}`;
          } catch {
            // 只寫狀態碼
          }
          throw new Error(why);
        }
        const body = (await res.json()) as UpdateLogResponse;
        if (alive) setItems(body.items);
      } catch (e) {
        if (alive) setError(`讀不到：${e instanceof Error ? e.message : String(e)}`);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);
  return { items, error };
}

export function useUpdateLog(): UpdateLogState {
  const { items, error } = useUpdateLogItems();
  const [query, setQuery] = useState<Query>(() => parseQuery(window.location.hash));
  const [minorOpen, setMinorOpen] = useState<Record<string, boolean>>({});
  const [allOpen, setAllOpen] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const target = listHref(query);
    if (window.location.hash !== target && /^#\/(?:update-log|specs)\/?(?:\?|$)/.test(window.location.hash)) {
      window.history.replaceState(null, "", target);
    }
  }, [query]);

  const setKind = useCallback((kind: KindFilter) => setQuery((q) => ({ ...q, kind })), []);
  const setText = useCallback((q: string) => setQuery((o) => ({ ...o, q })), []);
  const days = useMemo(() => (items === null ? [] : buildDays(items, query)), [items, query]);
  const filtering = isFiltering(query);

  return {
    items,
    error,
    query,
    setKind,
    setText,
    days,
    filtering,
    isMinorOpen: (day) => filtering || minorOpen[day] === true,
    toggleMinor: (day) => setMinorOpen((m) => ({ ...m, [day]: !m[day] })),
    isAllOpen: (day) => allOpen[day] === true,
    openAll: (day) => setAllOpen((m) => ({ ...m, [day]: true })),
  };
}
