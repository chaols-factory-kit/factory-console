import { useEffect, useState } from "react";
import type { UpdateLogItem, UpdateLogResponse } from "../../shared/update-log.ts";

// 背景更新時每 2 秒再讀一次，最多 15 次（加第一次，開頁後最多 16 次 GET）。
export const POLL_MS = 2000;
export const POLL_MAX = 15;

export interface Feed {
  // null：還在讀
  items: UpdateLogItem[] | null;
  built_at: string | null;
  refreshing: boolean;
  refresh_error: { at: string; message: string } | null;
  // 第一次就讀不到。有舊資料之後的失敗不算，舊資料照舊顯示
  error: string | null;
  // 背景更新不會再有變化了：沒在更新、重讀到上限停了、或讀不到。讀完標記看它
  settled: boolean;
}

// 預覽情境開關：網址的 seed-update-log 只放行這些值，其餘丟掉。沒帶時網址不變。
export const SEED_UPDATE_LOG_VALUES = ["refreshing", "fail"] as const;

export function updateLogUrl(search: string): string {
  const params = new URLSearchParams(search);
  const parts: string[] = [];
  const raw = params.get("seed-update-log");
  if (raw !== null && (SEED_UPDATE_LOG_VALUES as readonly string[]).includes(raw)) parts.push(`seed-update-log=${raw}`);
  // seed-update-log-slow 只放行整數，上限由 server 收。
  const slow = params.get("seed-update-log-slow");
  if (slow !== null && /^\d+$/.test(slow)) parts.push(`seed-update-log-slow=${slow}`);
  return parts.length === 0 ? "/api/update-log" : `/api/update-log?${parts.join("&")}`;
}

async function readOnce(): Promise<UpdateLogResponse> {
  const res = await fetch(updateLogUrl(globalThis.location?.search ?? ""));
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
  return (await res.json()) as UpdateLogResponse;
}

// 讀 /api/update-log。回應說 refreshing 就每 2 秒再讀，最多 15 次，之後停，不無限輪詢。
// again 換了就再讀一次；舊內容留到新的回來。
export function useUpdateLogFeed(again = 0): Feed {
  const [feed, setFeed] = useState<Feed>({ items: null, built_at: null, refreshing: false, refresh_error: null, error: null, settled: false });
  useEffect(() => {
    let alive = true;
    let timer: number | undefined;
    let polls = 0;
    const run = async (): Promise<void> => {
      try {
        const body = await readOnce();
        if (!alive) return;
        setFeed({
          // 展示版的快照沒有 evidence 欄位，補成空陣列，其餘程式不用處理缺欄位。
          items: body.items.map((i) => (Array.isArray(i.evidence) ? i : { ...i, evidence: [] })),
          built_at: body.built_at ?? null,
          refreshing: body.refreshing === true,
          refresh_error: body.refresh_error ?? null,
          error: null,
          settled: body.refreshing !== true || polls >= POLL_MAX,
        });
        if (body.refreshing === true && polls < POLL_MAX) {
          polls += 1;
          timer = window.setTimeout(() => void run(), POLL_MS);
        }
      } catch (e) {
        if (!alive) return;
        // 已經有資料：留著舊的，不再輪詢。還沒有：寫原因。
        setFeed((f) => (f.items !== null ? { ...f, refreshing: false, settled: true } : { ...f, settled: true, error: `讀不到：${e instanceof Error ? e.message : String(e)}` }));
      }
    };
    void run();
    return () => {
      alive = false;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [again]);
  return feed;
}
