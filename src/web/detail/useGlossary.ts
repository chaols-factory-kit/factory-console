import { useEffect, useState } from "react";
import type { GlossaryEntry, GlossaryResponse } from "../../shared/model.ts";

export type GlossaryState =
  | { phase: "idle" }
  | { phase: "loading" }
  | { phase: "ok"; entries: GlossaryEntry[]; missing: string[]; tipOrder?: "fixed" }
  | { phase: "unreadable"; reason: string };

// 詳細頁載入時讀一次。點 i 只查這一次的結果，不再打請求。
// 網址有 seed-tip-order 就原樣帶給 server，值對不對由 server 判斷。
export function useGlossary(): GlossaryState {
  const [state, setState] = useState<GlossaryState>({ phase: "loading" });
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const tipOrder = new URLSearchParams(window.location.search).get("seed-tip-order");
        const res = await fetch(
          tipOrder === null ? "/api/glossary" : `/api/glossary?seed-tip-order=${encodeURIComponent(tipOrder)}`,
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const body = (await res.json()) as GlossaryResponse;
        if (!alive) return;
        setState(
          body.status === "ok"
            ? {
                phase: "ok",
                entries: body.entries,
                missing: body.missing,
                ...(body.tip_order === "fixed" ? { tipOrder: "fixed" as const } : {}),
              }
            : { phase: "unreadable", reason: body.reason },
        );
      } catch (e) {
        if (alive) setState({ phase: "unreadable", reason: e instanceof Error ? e.message : String(e) });
      }
    })();
    return () => {
      alive = false;
    };
  }, []);
  return state;
}
