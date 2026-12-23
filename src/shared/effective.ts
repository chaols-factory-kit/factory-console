// 一筆任務實際生效的五格，與「改鬆」的判斷。前後端同一份，純函式。
// 模式與格的名字都從 GateSettings 讀（它來自 gates.json）。
// 唯一寫死的是「審查」那一格的 id：派工也是照這個 id 判。
import type { EffectiveGates, GateCell, GateSettings, Task } from "./model.ts";

export const REVIEW_GATE = "review";
export const VERIFY_GATE = "verify";
// stop-if-ui 只對這一格有意思。
export const REQUIREMENTS_GATE = "requirements";

const labelsOf = (t: Pick<Task, "gate_labels"> | undefined): string[] => t?.gate_labels ?? [];

// 任務身上的模式標籤，照 gates.json 的順序。不是模式標籤的（例如看過了）不算。
function presetsOn(task: Pick<Task, "gate_labels"> | undefined, settings: GateSettings) {
  const on = labelsOf(task);
  return settings.presets.filter((p) => on.includes(p.label));
}

// 順序：任務自己帶的、主任務帶的、整座工廠的預設。
// 帶兩個以上的模式標籤（不該發生）取 gates.json 順序的第一個，multiple 記下來。
export function effective(
  task: Pick<Task, "gate_labels">,
  settings: GateSettings,
  parent?: Pick<Task, "gate_labels"> | null,
): EffectiveGates {
  const own = presetsOn(task, settings);
  if (own[0]) return { cells: { ...own[0].gates }, source: "own", multiple: own.length > 1 };
  const inherited = presetsOn(parent ?? undefined, settings);
  if (inherited[0]) return { cells: { ...inherited[0].gates }, source: "parent", multiple: inherited.length > 1 };
  return { cells: { ...settings.cells }, source: "default", multiple: false };
}

// 鬆緊：stop < stop-if-ui < auto。unreadable 不在比較裡。
const LOOSENESS: Record<string, number> = { stop: 0, "stop-if-ui": 1, auto: 2 };

function looser(from: GateCell | undefined, to: GateCell | undefined): boolean {
  if (from === undefined || to === undefined) return false;
  const a = LOOSENESS[from];
  const b = LOOSENESS[to];
  return a !== undefined && b !== undefined && b > a;
}

// 任何一格比原來鬆就是改鬆。from 沒有的格、unreadable 都不算。
// 單一任務與新任務的 from 是該任務現在實際生效的五格（新任務是整座工廠的預設）。
export function isLoosening(from: Record<string, GateCell>, to: Record<string, GateCell>): boolean {
  return Object.keys(to).some((id) => looser(from[id], to[id]));
}

// 被放掉的格，照 to 的順序。
export function releasedGates(from: Record<string, GateCell>, to: Record<string, GateCell>): string[] {
  return Object.keys(to).filter((id) => looser(from[id], to[id]));
}
