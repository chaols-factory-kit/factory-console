// 子任務那一邊的分批圖資料。純函式，不碰 React、不讀瀏覽器時鐘。
// 規則見 specs/task-split-order/design.md 的 B2。

import { relationOf, type RelationsState } from "../../relations/useRelations.ts";
import { sinceText, type SubtaskRow } from "../subtaskRows.ts";
import type { WaveTone } from "./WaveGraph.tsx";
import { buildWaves, CYCLE_NOTE, UNREADABLE_NOTE, type WaveNode, type Waves } from "./waves.ts";

const STATUS_TEXT = { running: "在跑", queued: "排隊中", waiting: "等你決定" } as const;

// 一筆子任務在哪（站、狀態）與多久以前。清單與分批圖的框寫同樣的字。
export function rowText(row: Extract<SubtaskRow, { missing: false }>, now: string): { where: string; time: string } {
  if (row.where.kind === "shipped") return { where: "已上線", time: sinceText(row.since, now) };
  if (row.where.kind === "waiting-prev") return { where: "等前一項", time: "" };
  return {
    where: row.where.ship ?? `${row.where.station}${row.status === null ? "" : `，${STATUS_TEXT[row.status]}`}`,
    time: sinceText(row.since, now),
  };
}

function toneOf(row: SubtaskRow): WaveTone {
  if (row.missing) return "plain";
  if (row.where.kind === "shipped") return "shipped";
  if (row.status === "running") return "running";
  if (row.status === "waiting") return "waiting";
  if (row.where.kind === "waiting-prev") return "blocked";
  return "plain";
}

function lineOf(row: SubtaskRow, now: string): string {
  // 讀不到的那一筆，名稱那一行已經寫了編號。
  if (row.missing) return "";
  // 還在等的只寫編號：它的狀態字是「等 …」那一行。
  if (row.where.kind === "waiting-prev") return `#${row.number}`;
  const { where, time } = rowText(row, now);
  return [`#${row.number}`, where, time].filter((s) => s !== "").join("　");
}

export type SubtaskGraph =
  | {
      kind: "waves";
      waves: Extract<Waves, { kind: "waves" }>["waves"];
      extra: (key: string) => { line: string; tone: WaveTone; href: string };
    }
  // 畫清單。note 是清單上面要寫的那句話，沒有就是 null。
  | { kind: "list"; note: string | null };

export function subtaskWaves(rows: readonly SubtaskRow[], relations: RelationsState, now: string, mobile: boolean): SubtaskGraph {
  if (rows.length < 2) return { kind: "list", note: null };
  const views = rows.map((row) => ({ row, relation: relationOf(relations, row.number) }));
  if (views.some((v) => v.relation.status === "loading")) return { kind: "list", note: null };

  const inside = new Set(rows.map((r) => r.number));
  const nodes: WaveNode[] = [];
  for (const { row, relation } of views) {
    if (relation.status !== "ok") return { kind: "list", note: UNREADABLE_NOTE };
    // 已關的照算。
    const waits = [...new Set([...relation.blocked_by, ...relation.blocked_by_unlisted])];
    nodes.push({
      key: String(row.number),
      order: row.missing ? null : row.block,
      name: row.missing ? `#${row.number} 讀不到` : row.name,
      after: waits.filter((n) => inside.has(n)).map(String),
      external: waits.filter((n) => !inside.has(n)),
    });
  }

  const built = buildWaves(nodes);
  if (built.kind === "cycle") return { kind: "list", note: CYCLE_NOTE };
  const byKey = new Map(rows.map((r) => [String(r.number), r]));
  return {
    kind: "waves",
    waves: built.waves,
    extra: (key) => {
      const row = byKey.get(key)!;
      return { line: lineOf(row, now), tone: toneOf(row), href: `${mobile ? "#/m/task/" : "#/task/"}${key}` };
    },
  };
}
