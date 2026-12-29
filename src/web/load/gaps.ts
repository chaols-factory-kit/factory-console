import { TEXT } from "./Details.tsx";
import { LOAD_KEYS, type LoadLine } from "./useLoad.ts";

export type GapKey = "specs" | "traces" | "queue";
export interface LoadGap {
  key: GapKey;
  name: string;
  reason: string;
  effect: string;
}

// 影響首頁哪一塊。寫死在畫面，跟 TEXT 同一種做法。見 specs/home-load-failed/design.md 6.1。
export const GAP_EFFECT: Record<GapKey, string> = {
  specs: "可能少列「待核准規格」的任務",
  traces: "任務走過哪幾站可能不完整",
  queue: "卡片可能少標「合併中」",
};

const isGapKey = (k: string): k is GapKey => k in GAP_EFFECT;

// 重讀回來的缺口（key 與 reason），補上名稱與影響，畫成跟打開那一次同一種標示。
// "gone" 是 poll 才有的缺口，這裡不畫（第 2 塊接用戶端）。
export function pollGaps(gaps: { key: GapKey | "gone"; reason: string }[]): LoadGap[] {
  return gaps.filter((g): g is { key: GapKey; reason: string } => g.key !== "gone").map((g) => ({ key: g.key, name: TEXT[g.key].name, reason: g.reason, effect: GAP_EFFECT[g.key] }));
}

// 那三類打開那一次都收尾了（成功或失敗）：loadGaps 的內容定了，首頁的就緒標記不用等第一次重讀。
export function loadGapsSettled(lines: LoadLine[]): boolean {
  return lines.every((l) => !isGapKey(l.key) || l.state === "done" || l.state === "fail");
}

// 合併佇列、規格檔案、動作紀錄裡讀失敗的那幾類，照 LOAD_KEYS 的順序。其他類與其他狀態都不算。
export function loadGaps(lines: LoadLine[]): LoadGap[] {
  return LOAD_KEYS.flatMap((key) => {
    const line = lines.find((l) => l.key === key);
    if (!isGapKey(key) || line?.state !== "fail") return [];
    return [{ key, name: TEXT[key].name, reason: line.reason ?? "沒有原因文字", effect: GAP_EFFECT[key] }];
  });
}
