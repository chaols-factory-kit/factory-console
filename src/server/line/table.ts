import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { Station } from "../../shared/model.ts";

// 派工表：標籤 → [skill 或 null, 備註]。唯一的來源是 .factory/dispatch.py 的 DISPATCH。
export type DispatchEntries = Record<string, [string | null, string]>;

export type LabelNode =
  | { kind: "station"; station: Station }
  | { kind: "stop"; label: string; in_table: boolean };

export interface DispatchTable {
  entries: DispatchEntries;
  // 狀態標籤：DISPATCH 的鍵，去掉「沒有 fac- 標籤」那一列。
  statusLabels: Set<string>;
  nodeOf(label: string): LabelNode;
}

// design B3：skill 對站。
const SKILL_STATION: Record<string, Station> = {
  "fac-triage": "分辨",
  "fac-spec": "規格",
  "fac-implement": "實作",
  "fac-review": "審查",
  "fac-verify": "驗證",
};

// 站對 skill。上線與監控不由標籤觸發，所以不在 DISPATCH 裡。
export const STATION_SKILL: Record<Station, string> = {
  分辨: "fac-triage",
  規格: "fac-spec",
  實作: "fac-implement",
  審查: "fac-review",
  驗證: "fac-verify",
  上線: "fac-ship",
  監控: "fac-monitor",
};

// 舊紀錄的 skill 名：fac-intake 已經不是一站，它的輪次併進分辨。
const LEGACY_SKILL_STATION: Record<string, Station> = { "fac-intake": "分辨" };

// skill 名對站。認不得回 null。
export function stationOfSkill(skill: string): Station | null {
  const legacy = LEGACY_SKILL_STATION[skill];
  if (legacy) return legacy;
  const hit = (Object.keys(STATION_SKILL) as Station[]).find((s) => STATION_SKILL[s] === skill);
  return hit ?? null;
}

// 不派工，但它是驗證站的產出。
const EVIDENCE_LABEL = "fac-evidence";
// 分辨站後面的三個停靠點。
export const KNOWN_STOPS = ["fac-needs-info", "fac-needs-decision", "fac-wont-do"];

export function tableFromEntries(entries: DispatchEntries): DispatchTable {
  const statusLabels = new Set(Object.keys(entries).filter((k) => k !== ""));
  return {
    entries,
    statusLabels,
    nodeOf(label) {
      if (label === EVIDENCE_LABEL) return { kind: "station", station: "驗證" };
      const skill = entries[label]?.[0];
      const station = skill ? SKILL_STATION[skill] : undefined;
      if (station) return { kind: "station", station };
      return { kind: "stop", label, in_table: KNOWN_STOPS.includes(label) };
    },
  };
}

// 標籤歸哪一站。分辨站後面的三個停靠點歸分辨；表外的標籤歸不到站。
export function labelStation(table: DispatchTable, label: string): Station | null {
  const node = table.nodeOf(label);
  if (node.kind === "station") return node.station;
  return node.in_table ? "分辨" : null;
}

// 不寫 __pycache__，不吃環境的 PYTHON* 變數。None 這個鍵印成空字串。
const LOADER = [
  "import sys, json, importlib.util",
  "sys.dont_write_bytecode = True",
  'spec = importlib.util.spec_from_file_location("factory_dispatch", sys.argv[1])',
  "mod = importlib.util.module_from_spec(spec)",
  "spec.loader.exec_module(mod)",
  'print(json.dumps({("" if k is None else k): [v[0], v[1]] for k, v in mod.DISPATCH.items()}, ensure_ascii=False))',
].join("\n");

// 啟動時讀一次。讀不到就丟錯，讓啟動失敗。
export function loadDispatchTable(localPath: string): DispatchTable {
  const file = join(localPath, ".factory", "dispatch.py");
  if (!existsSync(file)) throw new Error(`讀不到派工表：${file} 不存在`);
  let out: string;
  try {
    out = execFileSync("python3", ["-I", "-c", LOADER, file], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (e) {
    throw new Error(`讀不到派工表：python3 載入 ${file} 失敗。${e instanceof Error ? e.message : String(e)}`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(out);
  } catch {
    throw new Error(`讀不到派工表：${file} 的 DISPATCH 印不成 JSON`);
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error(`讀不到派工表：${file} 的 DISPATCH 不是字典`);
  }
  return tableFromEntries(parsed as DispatchEntries);
}
