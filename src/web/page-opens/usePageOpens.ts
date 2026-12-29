import { useEffect, useRef, useState } from "react";
import { SEED_PAGE_OPENS_VALUES, type PageOpensResponse } from "../../shared/page-opens.ts";

// 讀開頁次數。用量頁那一區與手機次數頁共用。見 specs/page-opens/design.md 6.2。

// 預覽情境開關：網址的 seed-page-opens 只放行固定的值，其餘丟掉。
export function pageOpensUrl(search: string): string {
  const base = "/api/usage/page-opens";
  const want = new URLSearchParams(search).get("seed-page-opens");
  return want !== null && (SEED_PAGE_OPENS_VALUES as readonly string[]).includes(want) ? `${base}?seed-page-opens=${want}` : base;
}

function isPageOpens(x: unknown): x is PageOpensResponse {
  if (typeof x !== "object" || x === null) return false;
  const r = x as Record<string, unknown>;
  if (r.ok === false) return true;
  return r.ok === true && typeof r.counts === "object" && r.counts !== null;
}

// 讀不到、讀不懂一律回 null。
export async function fetchPageOpens(
  opts: { fetch?: typeof fetch; search?: string; signal?: AbortSignal } = {},
): Promise<PageOpensResponse | null> {
  const doFetch = opts.fetch ?? fetch;
  const search = opts.search ?? globalThis.location?.search ?? "";
  try {
    const res = await doFetch(pageOpensUrl(search), opts.signal ? { signal: opts.signal } : undefined);
    if (!res.ok) return null;
    const body: unknown = await res.json();
    return isPageOpens(body) ? body : null;
  } catch {
    return null;
  }
}

export interface PageOpensState {
  // 最後一次讀到的結果。還沒有任何結果是 null；一次都沒讀成功是 { ok: false }。
  data: PageOpensResponse | null;
  // 最近一次重讀失敗了：data 是上一次的。
  stale: boolean;
}

// 打開時讀一次，之後 tick 變了而且 active 才重讀。沒有自己的計時器。
export function usePageOpens(active: boolean, tick: unknown, fetcher: typeof fetchPageOpens = fetchPageOpens): PageOpensState {
  const [state, setState] = useState<PageOpensState>({ data: null, stale: false });
  // 第一次的結果（成功或失敗）出來了沒。沒出來之前 active 為假也讀。
  const first = useRef(false);
  useEffect(() => {
    if (!active && first.current) return;
    const ctl = new AbortController();
    void fetcher({ signal: ctl.signal }).then((body) => {
      if (ctl.signal.aborted) return;
      first.current = true;
      if (body?.ok) setState({ data: body, stale: false });
      else setState((prev) => (prev.data?.ok ? { data: prev.data, stale: true } : { data: { ok: false }, stale: false }));
    });
    return () => ctl.abort();
  }, [active, tick, fetcher]);
  return state;
}
