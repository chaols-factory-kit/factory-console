// 解讀 gates.json 與 factory.json，算出現在實際的設定。
// 五格的名字與模式只從 gates.json 讀。這個檔案不寫死任何一格或任何一個模式的 id。
import { screenName } from "../../shared/check-note.ts";
import { REVIEW_GATE } from "../../shared/effective.ts";
import { isValue } from "../../shared/gate-labels.ts";
import { machineLabel } from "../../shared/machines.ts";
import type { GateCell, GateSettings, GateValue } from "../../shared/model.ts";
import { registered } from "../local/machines.ts";

export { isValue };

export type FileResult = { ok: true; content: string; sha: string } | { ok: false; error: string };

type Preset = GateSettings["presets"][number];
type Json = Record<string, unknown>;

const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);
const isStrings = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === "string");
interface GatesFile {
  gate_label: string;
  gates: GateSettings["gates"];
  presets: Preset[];
  always_stop: string[];
  reviewed_label: string;
  rerun_label: string;
}

function parseJson(content: string): unknown {
  try {
    return JSON.parse(content) as unknown;
  } catch (e) {
    throw new Error(`不是合法的 JSON：${e instanceof Error ? e.message : String(e)}`);
  }
}

// factory.json 專用：解析器的訊息會帶原文片段，裡面可能有輔機的名稱與帳號，不往外送。
function parseFactory(content: string): unknown {
  try {
    return JSON.parse(content) as unknown;
  } catch {
    throw new Error("不是合法的 JSON");
  }
}

export function parseGatesFile(content: string): GatesFile {
  const doc = parseJson(content);
  if (!isObject(doc)) throw new Error("不是物件");
  const rawGates = doc.gates;
  if (!Array.isArray(rawGates)) throw new Error("gates 不是清單");
  const gates = rawGates.map((g) => {
    if (!isObject(g) || typeof g.id !== "string" || typeof g.name !== "string") throw new Error("gates 的某一項沒有字串的 id 與 name");
    return { id: g.id, name: screenName(g.name) };
  });
  const rawPresets = doc.presets;
  if (!Array.isArray(rawPresets)) throw new Error("presets 不是清單");
  const presets = rawPresets.map((p): Preset => {
    if (!isObject(p) || typeof p.id !== "string" || typeof p.name !== "string" || typeof p.label !== "string" || !isObject(p.gates)) {
      throw new Error("presets 的某一項沒有字串的 id、name、label 與 gates");
    }
    const cells: Record<string, GateValue> = {};
    for (const g of gates) {
      const v = p.gates[g.id];
      if (!isValue(g.id, v)) throw new Error(`模式 ${p.id} 的 ${g.id} 不是 stop 或 auto`);
      cells[g.id] = v;
    }
    return { id: p.id, name: screenName(p.name), label: p.label, gates: cells };
  });
  if (!isStrings(doc.always_stop)) throw new Error("always_stop 不是字串清單");
  if (typeof doc.reviewed_label !== "string" || doc.reviewed_label === "") throw new Error("reviewed_label 不是字串");
  // 舊的 gates.json 可以沒有 rerun_label：少了它只是認不出「已重新派工」，不讓整份讀不懂。
  const rerun_label = typeof doc.rerun_label === "string" ? doc.rerun_label : "";
  // 舊的 gates.json 可以沒有 gate_label；缺洞的樣板拼不出標籤，當成沒有。
  const template = doc.gate_label;
  const gate_label = typeof template === "string" && template.includes("{gate}") && template.endsWith("{value}") ? template : "";
  return { gates, presets, always_stop: doc.always_stop.map(screenName), reviewed_label: doc.reviewed_label, rerun_label, gate_label };
}

// 舊的 dispatch.autopilot.when：「all」，或標籤清單（陣列，或 {labels: [...]}）。認不得的當成沒有標籤。
function legacyWhen(when: unknown): "all" | string[] {
  if (when === "all") return "all";
  if (isStrings(when)) return when;
  if (isObject(when) && isStrings(when.labels)) return when.labels;
  return [];
}

function unreadable(error: string, gates?: GatesFile): GateSettings {
  return {
    status: "unreadable",
    error,
    gates: gates?.gates ?? [],
    presets: gates?.presets ?? [],
    cells: {},
    task_default: {},
    gate_label: gates?.gate_label ?? "",
    preset: "unreadable",
    parallel: null,
    helpers: [],
    legacy: null,
    factory_sha: "",
    always_stop: gates?.always_stop ?? [],
    reviewed_label: gates?.reviewed_label ?? "",
    rerun_label: gates?.rerun_label ?? "",
    saveable: false,
  };
}

export function interpretSettings(gatesFile: FileResult, factoryFile: FileResult): GateSettings {
  let gates: GatesFile | undefined;
  const problems: string[] = [];
  if (!gatesFile.ok) problems.push(`讀不到 gates.json：${gatesFile.error}`);
  else {
    try {
      gates = parseGatesFile(gatesFile.content);
    } catch (e) {
      problems.push(`讀不懂 gates.json：${e instanceof Error ? e.message : String(e)}`);
    }
  }

  let dispatch: Json = {};
  if (!factoryFile.ok) problems.push(`讀不到 factory.json：${factoryFile.error}`);
  else {
    try {
      const doc = parseFactory(factoryFile.content);
      if (!isObject(doc)) throw new Error("不是物件");
      if (doc.dispatch !== undefined) {
        if (!isObject(doc.dispatch)) throw new Error("dispatch 不是物件");
        dispatch = doc.dispatch;
      }
    } catch (e) {
      problems.push(`讀不懂 factory.json：${e instanceof Error ? e.message : String(e)}`);
    }
  }
  if (problems.length > 0 || !gates || !factoryFile.ok) return unreadable(problems.join("；"), gates);

  const ids = gates.gates.map((g) => g.id);
  const cells: Record<string, GateCell> = {};
  let legacy: GateSettings["legacy"] = null;
  // 沒有任何標籤的任務照哪五格。null 是跟 cells 一樣。
  let taskDefault: Record<string, GateCell> | null = null;

  if (dispatch.gates !== undefined) {
    const raw = dispatch.gates;
    for (const id of ids) {
      const v = isObject(raw) ? raw[id] : undefined;
      cells[id] = isValue(id, v) ? v : "unreadable";
    }
  } else {
    // 沒有 dispatch.gates：模式是「全停」或「全自動」那一個，用值找，不用名字。
    const everyCell = (p: Preset, v: GateValue) => ids.every((id) => p.gates[id] === v);
    const autopilot = isObject(dispatch.autopilot) ? dispatch.autopilot : undefined;
    const wantAuto = autopilot !== undefined && autopilot.enabled === true && autopilot.when === "all";
    const picked = gates.presets.find((p) => everyCell(p, wantAuto ? "auto" : "stop"));
    if (!picked) return unreadable(`gates.json 找不到五格全部${wantAuto ? "自動" : "停"}的模式`, gates);
    for (const id of ids) cells[id] = picked.gates[id] as GateCell;
    if (autopilot !== undefined) legacy = { when: legacyWhen(autopilot.when) };
    // 派工的舊預設（dispatch.py 的 LEGACY_GATES）：審查不單獨停。
    if (!wantAuto && ids.includes(REVIEW_GATE)) taskDefault = { ...cells, [REVIEW_GATE]: "auto" };
  }

  const hasUnreadable = ids.some((id) => cells[id] === "unreadable");
  let preset: GateSettings["preset"] = "unreadable";
  if (!hasUnreadable) {
    preset = gates.presets.find((p) => ids.every((id) => p.gates[id] === cells[id]))?.id ?? "custom";
  }
  const parallel = dispatch.parallel;
  const helpers = registered(dispatch);

  return {
    status: "ok",
    gates: gates.gates,
    presets: gates.presets,
    cells,
    task_default: taskDefault ?? { ...cells },
    gate_label: gates.gate_label,
    preset,
    parallel: typeof parallel === "number" && Number.isInteger(parallel) && parallel >= 1 ? parallel : null,
    helpers: helpers.map((h, i) => ({ label: machineLabel(i, helpers.length), slots: h.slots })),
    legacy,
    factory_sha: factoryFile.sha,
    always_stop: gates.always_stop,
    reviewed_label: gates.reviewed_label,
    rerun_label: gates.rerun_label,
    saveable: !hasUnreadable,
  };
}
