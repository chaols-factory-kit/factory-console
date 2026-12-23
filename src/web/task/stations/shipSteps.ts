import type { Task } from "../../../shared/model.ts";
import type { RunRow } from "../../../shared/run-rows.ts";
import { prStuck } from "../InfoRail.tsx";

// 上線站的輪與步驟。純函式，不碰網路。（specs/ship-stepper/design.md 6.1）
// 上線站不會被退回，所以只有第 1 輪，或沒有輪（還沒上線）。

export type ShipStepTitle = "合併佇列" | "待派工" | "執行紀錄" | "部署結果";

export interface ShipStep {
  // 輪號加步驟名。資料更新之間要穩定。
  key: string;
  title: ShipStepTitle;
  state: "done" | "current";
  // 執行紀錄那一步才有：最後一次起工人的輪號。正在跑、輪列還沒讀到是 null。
  runN?: number | null;
}

export interface ShipRound {
  n: number;
  steps: ShipStep[];
}

export interface ShipSteps {
  rounds: ShipRound[];
}

function ms(iso: string | null | undefined): number | null {
  if (iso === null || iso === undefined) return null;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : null;
}

export function shipSteps(task: Task, rows: RunRow[]): ShipSteps {
  const station = task.line?.stations.find((s) => s.station === "上線");
  if (station === undefined || station.visited !== true) return { rounds: [] };

  const stuck = (task.pulls ?? []).some((p) => prStuck(task, p));
  const steps: ShipStep[] = [];
  const push = (title: ShipStepTitle, state: "done" | "current", runN?: number | null): void => {
    steps.push(runN === undefined ? { key: `1-${title}`, title, state } : { key: `1-${title}`, title, state, runN });
  };

  push("合併佇列", stuck ? "current" : "done");
  if (stuck) return { rounds: [{ n: 1, steps }] };

  const mine: { t: number; row: RunRow }[] = [];
  for (const r of rows) {
    if (r.station !== "上線") continue;
    const t = ms(r.started_at);
    if (t !== null) mine.push({ t, row: r });
  }
  mine.sort((a, b) => a.t - b.t);
  const latest = mine.at(-1)?.row;

  const eventTimes = (station.label_events ?? []).map((e) => ms(e.at)).filter((t): t is number => t !== null);
  const firstEvent = eventTimes.length > 0 ? Math.min(...eventTimes) : null;
  const firstRun = mine[0];

  const here = task.place?.box === "上線";
  const running = here && task.place?.state === "running";
  const failed = here && !running && (task.waiting_note?.code === "worker-failed" || latest?.result === "failure");
  const waitingNow = here && !running && !failed && mine.length === 0;
  const gap = firstRun !== undefined && firstEvent !== null && firstEvent < firstRun.t;

  if (waitingNow) push("待派工", "current");
  else if (gap) push("待派工", "done");

  if (mine.length > 0 || running || failed) {
    push("執行紀錄", running || failed ? "current" : "done", latest?.n ?? null);
  }

  const hasDeploy = (station.comments ?? []).some((c) => !c.impersonated);
  if (hasDeploy) push("部署結果", "done");

  return { rounds: [{ n: 1, steps }] };
}
