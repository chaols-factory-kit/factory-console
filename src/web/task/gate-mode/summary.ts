// 「決定模式」那一列寫什麼。只用畫面已經有的資料：任務標籤、工廠設定、主任務。純函式。
import { effective } from "../../../shared/effective.ts";
import { parseGateLabel } from "../../../shared/gate-labels.ts";
import type { EffectiveGates, GateSettings } from "../../../shared/model.ts";
import type { ParentGate } from "../parentGate.ts";

export type GateModeSummary = { state: "loading" } | { state: "unreadable" } | { state: "ok"; name: string; source: string };

// 五格的逐關標籤都在這一筆身上：不靠主任務也知道停在哪幾關。
export function ownsEveryGate(labels: string[], settings: GateSettings): boolean {
  const owned = new Set(
    labels.flatMap((l) => {
      const hit = parseGateLabel(l, settings);
      return hit === null || hit === "bad" ? [] : [hit.gate];
    }),
  );
  return settings.gates.every((g) => owned.has(g.id));
}

export function modeName(gates: EffectiveGates, settings: GateSettings): string {
  return settings.presets.find((p) => settings.gates.every((g) => p.gates[g.id] === gates.cells[g.id]))?.name ?? "自訂";
}

export function gateModeSummary(
  labels: string[],
  settings: GateSettings | null,
  failed: boolean,
  parent: ParentGate,
): GateModeSummary {
  if (settings === null) return { state: failed ? "unreadable" : "loading" };
  if (settings.status !== "ok") return { state: "unreadable" };
  if (parent.state !== "known" && !ownsEveryGate(labels, settings)) {
    return { state: parent.state === "loading" ? "loading" : "unreadable" };
  }
  const known = parent.state === "known" ? parent.parent : null;
  const gates = effective({ gate_labels: labels }, settings, known);
  const source = gates.source === "own" ? "這筆另外設" : gates.source === "parent" ? `沿用 #${known!.number}` : "照預設";
  return { state: "ok", name: modeName(gates, settings), source };
}
