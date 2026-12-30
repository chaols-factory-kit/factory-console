// 一筆任務實際生效的五格，與「改鬆」的判斷。前後端同一份，純函式。
// 判法照 .factory/dispatch.py 的 gates_for。模式與格的名字都從 GateSettings 讀（它來自 gates.json）。
// 寫死的只有 id：派工也是照這幾個 id 判。
import { gateSettingLabels, LOOSENESS, parseGateLabel, REQUIREMENTS_GATE } from "./gate-labels.ts";
import type { EffectiveGates, GateCell, GateSettings, GateValue, Task } from "./model.ts";

export { REQUIREMENTS_GATE };
export const REVIEW_GATE = "review";
export const VERIFY_GATE = "verify";

type Labelled = Pick<Task, "gate_labels">;
type From = EffectiveGates["source"];

const labelsOf = (t: Labelled): string[] => t.gate_labels ?? [];

// 一筆任務自己的標籤定了哪幾格：逐關的蓋過模式的；兩個模式每一格取嚴的。
function readLevel(labels: string[], settings: GateSettings): { cells: Record<string, GateValue>; unread: string | null } {
  const each = new Map<string, { value: GateValue; name: string }>();
  for (const name of labels) {
    const hit = parseGateLabel(name, settings);
    if (hit === null) continue;
    if (hit === "bad") return { cells: {}, unread: `讀不懂的關卡標籤 ${name}` };
    const seen = each.get(hit.gate);
    if (seen && seen.value !== hit.value) return { cells: {}, unread: `同一格有兩個值：${seen.name}、${name}` };
    each.set(hit.gate, { value: hit.value, name });
  }
  const cells: Record<string, GateValue> = {};
  for (const mode of settings.presets.filter((p) => labels.includes(p.label))) {
    for (const [id, v] of Object.entries(mode.gates)) {
      const had = cells[id];
      if (had === undefined || LOOSENESS[v]! < LOOSENESS[had]!) cells[id] = v;
    }
  }
  for (const [id, { value }] of each) cells[id] = value;
  return { cells, unread: null };
}

// 每一格分開找：任務自己的、主任務的、任務用的預設。讀不懂就五格全停。
export function effective(task: Labelled, settings: GateSettings, parent?: Labelled | null): EffectiveGates {
  // 一筆任務沒有任何標籤時派工用的五格。部分的設定物件沒有 task_default，照 cells。
  const base: Record<string, GateCell> = settings.task_default ?? settings.cells;
  const ids = Object.keys(base);
  const marked = (t: Labelled): boolean => gateSettingLabels(labelsOf(t), settings).length > 0;
  const source: From = marked(task) ? "own" : parent && marked(parent) ? "parent" : "default";
  const every = <T,>(v: T): Record<string, T> => Object.fromEntries(ids.map((id) => [id, v]));

  const found: Record<string, GateValue> = {};
  const from: Record<string, From> = every<From>("default");
  const levels: [From, Labelled | null | undefined][] = [["own", task], ["parent", parent]];
  for (const [who, level] of levels) {
    if (!level) continue;
    const read = readLevel(labelsOf(level), settings);
    if (read.unread !== null) {
      const unread = who === "parent" ? `主任務：${read.unread}` : read.unread;
      return { cells: every<GateCell>("stop"), source, from: every(who), unread };
    }
    for (const [id, v] of Object.entries(read.cells)) {
      if (found[id] !== undefined) continue;
      found[id] = v;
      from[id] = who;
    }
    // 這一層就找齊了，不看下一層：主任務寫壞不影響它。
    if (ids.length > 0 && ids.every((id) => found[id] !== undefined)) break;
  }
  return { cells: { ...base, ...found }, source, from, unread: null };
}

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
