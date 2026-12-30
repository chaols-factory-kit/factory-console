// 關卡標籤：名稱的拼法與認法、要寫哪些、撕的順序。前後端同一份，純函式。
// 認法照 .factory/dispatch.py 的 gate_label_value 與 GATE_PREFIX_RE，樣板從 gates.json 的 gate_label 讀。
import type { GateCell, GateSettings, GateValue } from "./model.ts";

// stop-if-ui 只對這一格有意思。
export const REQUIREMENTS_GATE = "requirements";

// 鬆緊：stop < stop-if-ui < auto。unreadable 不在比較裡。
export const LOOSENESS: Record<string, number> = { stop: 0, "stop-if-ui": 1, auto: 2 };

export const isValue = (id: string, v: unknown): v is GateValue =>
  v === "stop" || v === "auto" || (v === "stop-if-ui" && id === REQUIREMENTS_GATE);

export interface GateLabel {
  gate: string;
  value: GateValue;
}

// 不是逐關標籤回 null；開頭像而值不認得回 "bad"。沒有 gate_label 就一律 null。
export function parseGateLabel(name: string, settings: GateSettings): GateLabel | "bad" | null {
  if (!settings.gate_label) return null;
  const head = settings.gate_label.replace("{value}", "");
  for (const { id } of settings.gates) {
    const prefix = head.replace("{gate}", id);
    if (!name.startsWith(prefix)) continue;
    const value = name.slice(prefix.length);
    return isValue(id, value) ? { gate: id, value } : "bad";
  }
  return null;
}

// 決定停不停的標籤：模式、逐關、寫錯的逐關。
export function gateSettingLabels(labels: string[], settings: GateSettings): string[] {
  return labels.filter((n) => settings.presets.some((p) => p.label === n) || parseGateLabel(n, settings) !== null);
}

// 要讓五格變成 cells，任務該帶哪幾張。null 是照預設。寫不出來回 null。
export function targetLabels(cells: Record<string, GateCell> | null, settings: GateSettings): string[] | null {
  if (cells === null) return [];
  const ids = settings.gates.map((g) => g.id);
  const preset = settings.presets.find((p) => ids.every((id) => p.gates[id] === cells[id]));
  if (preset) return [preset.label];
  if (!settings.gate_label) return null;
  const out: string[] = [];
  for (const id of ids) {
    const value = cells[id];
    if (!isValue(id, value)) return null;
    out.push(settings.gate_label.replace("{gate}", id).replace("{value}", value));
  }
  return out;
}

// 一次寫入要貼哪些、照什麼順序撕。now 是任務上現在的關卡設定標籤，target 是寫完該帶的。
// 同一格的舊值沒有 stop（需求的 stop-if-ui 加 auto）時，撕掉其中一張會讓那一格比「五格全停」鬆。
// 這時多貼一張那一格的 stop 撐著衝突，最後才撕。
export function planWrite(now: string[], target: string[], settings: GateSettings): { add: string[]; remove: string[] } {
  const stale = now.filter((l) => !target.includes(l));
  const hits = stale.map((l) => parseGateLabel(l, settings)).filter((h): h is GateLabel => h !== null && h !== "bad");
  const guards: string[] = [];
  for (const { id } of settings.gates) {
    const values = new Set(hits.filter((h) => h.gate === id).map((h) => h.value));
    if (values.size < 2 || values.has("stop")) continue;
    const guard = settings.gate_label.replace("{gate}", id).replace("{value}", "stop");
    if (!target.includes(guard)) guards.push(guard);
  }
  return { add: [...target.filter((l) => !now.includes(l)), ...guards], remove: [...planRemovals(stale, settings), ...guards] };
}

// 撕的順序：模式、逐關、寫錯的。兩組都由鬆到嚴。
// 逐關裡同一格有兩個值的排在沒衝突的後面：衝突一解開五格就不再全停，那時不能還留著別的鬆標籤。
export function planRemovals(remove: string[], settings: GateSettings): string[] {
  const values = new Map<string, Set<GateValue>>();
  for (const name of remove) {
    const hit = parseGateLabel(name, settings);
    if (hit === null || hit === "bad") continue;
    values.set(hit.gate, (values.get(hit.gate) ?? new Set()).add(hit.value));
  }
  // 依序比：組別、有沒有衝突、嚴的程度（越鬆越小）。
  const rank = (name: string): [number, number, number] => {
    const preset = settings.presets.find((p) => p.label === name);
    if (preset) return [0, 0, -Object.values(preset.gates).reduce((sum, v) => sum + LOOSENESS[v]!, 0)];
    const hit = parseGateLabel(name, settings);
    if (hit === null || hit === "bad") return [2, 0, 0];
    return [1, values.get(hit.gate)!.size > 1 ? 1 : 0, -LOOSENESS[hit.value]!];
  };
  return [...remove].sort((a, b) => {
    const [x, y] = [rank(a), rank(b)];
    return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
  });
}
