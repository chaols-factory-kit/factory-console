import { useSyncExternalStore } from "react";
import type { SpecFeature } from "../../shared/model.ts";

// 規格決定紀錄：這一版已經決定過，按鈕不回到可以按（specs/stay-after-decision B2）。
// 鍵是功能名稱加 spec.json 的 sha：版本一換，紀錄自然不適用。
// 只在記憶體裡，不存任何狀態；重新整理就沒有，以 GitHub 讀到的為準。
// 失敗就刪掉那一筆。成功的留到分頁關掉。
export interface SpecDecision {
  action: "approve" | "return";
  phase: "sent" | "ok";
}

const decisions = new Map<string, SpecDecision>();
const writes = new Map<number, number>();
const listeners = new Set<() => void>();

const keyOf = (feature: SpecFeature): string => `${feature.name}@${feature.spec_json.sha}`;

function emit(): void {
  for (const l of listeners) l();
}

function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

// 按下那一刻。
export function beginSpecDecision(feature: SpecFeature, action: SpecDecision["action"]): void {
  decisions.set(keyOf(feature), { action, phase: "sent" });
  emit();
}

// 結果回來。feature 要傳按下那一刻的那一版。
export function settleSpecDecision(feature: SpecFeature, ok: boolean): void {
  const key = keyOf(feature);
  const cur = decisions.get(key);
  if (cur === undefined) return;
  if (ok) {
    decisions.set(key, { ...cur, phase: "ok" });
    if (feature.issue !== null) writes.set(feature.issue, (writes.get(feature.issue) ?? 0) + 1);
  } else {
    decisions.delete(key);
  }
  emit();
}

// feature 是 null：規格還沒讀到，沒有紀錄。
export function useSpecDecision(feature: SpecFeature | null): SpecDecision | null {
  const get = (): SpecDecision | null => (feature === null ? null : (decisions.get(keyOf(feature)) ?? null));
  return useSyncExternalStore(subscribe, get, get);
}

// 這一筆任務的規格成功寫過幾次。任務頁用它重讀。
export function useSpecWrites(issue: number | null): number {
  const get = (): number => (issue === null ? 0 : (writes.get(issue) ?? 0));
  return useSyncExternalStore(subscribe, get, get);
}

// 測試用。
export function clearSpecDecisions(): void {
  decisions.clear();
  writes.clear();
  emit();
}
