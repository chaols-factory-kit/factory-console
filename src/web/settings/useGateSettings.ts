import { useEffect, useState } from "react";
import type { GateSettings } from "../../shared/model.ts";
import { fetchSettings } from "./SettingsContent.tsx";

// 讀一次設定給任務頁、新任務視窗、決定頁用。讀不到就是 null，由各元件當成「不給改」。
// failed 分得出「還沒讀到」與「讀不到」。enabled 是 false 時不讀（呼叫端已經自己帶了設定）。
export function useGateSettingsLoad(enabled = true): { settings: GateSettings | null; failed: boolean } {
  const [state, setState] = useState<{ settings: GateSettings | null; failed: boolean }>({ settings: null, failed: false });
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    fetchSettings().then(
      (settings) => {
        if (alive) setState({ settings, failed: false });
      },
      () => {
        if (alive) setState({ settings: null, failed: true });
      },
    );
    return () => {
      alive = false;
    };
  }, [enabled]);
  return state;
}

export function useGateSettings(enabled = true): GateSettings | null {
  return useGateSettingsLoad(enabled).settings;
}
