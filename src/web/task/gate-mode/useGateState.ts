import { useEffect, useState } from "react";
import type { GateStateResponse } from "../../../shared/model.ts";

export type GateLoad =
  | { phase: "loading" }
  | { phase: "loaded"; response: GateStateResponse }
  | { phase: "failed"; reason: string };

// 讀狀態與儲存的網址。seed 模式照頁面網址的 seed-factory 讀設定，跟 /api/settings 同一套；github 模式 server 不看。
export function gateUrl(number: number, route: "gate-state" | "gate", search: string): string {
  const variant = new URLSearchParams(search).get("seed-factory");
  const url = `/api/tasks/${number}/${route}`;
  return variant ? `${url}?seed-factory=${encodeURIComponent(variant)}` : url;
}

// key 是 null 就不讀（視窗沒開）。key 是畫面上看得到的任務事實：變了才重讀，不定時重讀。
// 重讀的時候留著上一次的結果，畫面不閃。
export function useGateState(number: number, key: string | null): GateLoad {
  const [state, setState] = useState<GateLoad>({ phase: "loading" });
  useEffect(() => {
    if (key === null) {
      setState({ phase: "loading" });
      return;
    }
    let alive = true;
    const read = async (): Promise<GateStateResponse> => {
      const res = await fetch(gateUrl(number, "gate-state", window.location.search));
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return (await res.json()) as GateStateResponse;
    };
    read().then(
      (response) => {
        if (alive) setState({ phase: "loaded", response });
      },
      (e: unknown) => {
        if (alive) setState({ phase: "failed", reason: e instanceof Error ? e.message : String(e) });
      },
    );
    return () => {
      alive = false;
    };
  }, [number, key]);
  return state;
}
