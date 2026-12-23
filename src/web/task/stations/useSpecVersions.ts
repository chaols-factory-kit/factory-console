import { useEffect, useRef, useState } from "react";
import type { SpecVersion } from "../../../shared/model.ts";
import { fetchSpecVersions } from "../../api.ts";

// idle：還沒展開，沒讀。unavailable：讀不到，reason 是原因；畫面只對那一輪寫「讀不到這一版」，不擋其他步驟。
export type SpecVersionsState =
  | { phase: "idle" }
  | { phase: "loading" }
  | { phase: "loaded"; versions: SpecVersion[] }
  | { phase: "unavailable"; reason: string };

// 只在廠主展開某一輪的文件步驟（enabled 為 true）時才讀。一份檔案一次，讀過就留著，不輪詢。
// 讀到一半換了別的檔案，那一次照樣讀完、存起來；只有卸載之後晚到的回應丟掉。
export function useSpecVersions(feature: string, file: string, enabled: boolean): SpecVersionsState {
  const key = `${feature}/${file}`;
  const [held, setHeld] = useState<Record<string, SpecVersionsState>>({});
  const started = useRef(new Set<string>());
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (!enabled || started.current.has(key)) return;
    started.current.add(key);
    const settle = (state: SpecVersionsState): void => {
      if (mounted.current) setHeld((h) => ({ ...h, [key]: state }));
    };
    settle({ phase: "loading" });
    fetchSpecVersions(feature, file).then(
      (r) => settle(r.versions.length === 0 ? { phase: "unavailable", reason: r.reason ?? "沒有歷史版本" } : { phase: "loaded", versions: r.versions }),
      (e: unknown) => settle({ phase: "unavailable", reason: e instanceof Error ? e.message : String(e) }),
    );
  }, [enabled, key, feature, file]);

  return held[key] ?? { phase: "idle" };
}
