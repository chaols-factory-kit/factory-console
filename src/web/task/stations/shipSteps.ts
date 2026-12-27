import type { Task } from "../../../shared/model.ts";
import type { RunRow } from "../../../shared/run-rows.ts";
import { shipText } from "../../../shared/ship.ts";
import { prStuck } from "../InfoRail.tsx";
import type { RoundTime, StepTime } from "../stepper/stepTime.ts";
import { parse, roundTime, runEnd, runTime, sinceTime, waitedTime } from "./stepClock.ts";

// 上線站的輪與步驟。純函式，不碰網路。（specs/ship-stepper/design.md 6.1）
// 上線站不會被退回，所以只有第 1 輪，或沒有輪（還沒上線）。

export type ShipStepTitle = "合併佇列" | "待派工" | "執行紀錄" | "部署結果";

export interface ShipStep {
  // 輪號加步驟名。資料更新之間要穩定。
  key: string;
  title: ShipStepTitle;
  // 畫面上的標題。合併過的任務，目前那一步寫上線到哪；沒有就寫 title。
  label?: string;
  state: "done" | "current";
  // 執行紀錄那一步才有：最後一次起工人的輪號。正在跑、輪列還沒讀到是 null。
  runN?: number | null;
  // 開始時間與經過多久。讀不到的格是 null。
  time: StepTime;
}

export interface ShipRound {
  n: number;
  steps: ShipStep[];
  time: RoundTime;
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
  const push = (title: ShipStepTitle, state: "done" | "current", time: StepTime, runN?: number | null, label: string | null = null): void => {
    const step: ShipStep = { key: `1-${title}`, title, state, time };
    if (runN !== undefined) step.runN = runN;
    if (label !== null) step.label = label;
    steps.push(step);
  };

  // 上線站沒有輪的開頭標籤：第一個標籤事件當開頭，讀不到就空著。
  const eventTimes = (station.label_events ?? []).map((e) => parse(e.at)).filter((t): t is number => t !== null);
  const firstEvent = eventTimes.length > 0 ? Math.min(...eventTimes) : null;
  const start = firstEvent ?? Number.NaN;

  push("合併佇列", stuck ? "current" : "done", stuck ? sinceTime(firstEvent, "已等") : { at: firstEvent, note: null });
  if (stuck) return { rounds: [{ n: 1, steps, time: roundTime(start, [], true) }] };

  const mine: { t: number; row: RunRow }[] = [];
  for (const r of rows) {
    if (r.station !== "上線") continue;
    const t = ms(r.started_at);
    if (t !== null) mine.push({ t, row: r });
  }
  mine.sort((a, b) => a.t - b.t);
  const latest = mine.at(-1)?.row;

  const firstRun = mine[0];

  const here = task.place?.box === "上線";
  // 合併過、還沒關的：等上線、上線中、上線沒成功是 server 判的，不從輪列猜。
  const ship = task.place?.ship;
  const running = ship !== undefined ? ship === "running" : here && task.place?.state === "running";
  const failed =
    ship !== undefined ? ship === "failed" : here && !running && (task.waiting_note?.code === "worker-failed" || latest?.result === "failure");
  // 上線沒成功而一次工人都沒起過（例如主 checkout 分岔）：停在派工那一步。
  const waitingNow = ship !== undefined ? ship === "waiting" || (failed && mine.length === 0) : here && !running && !failed && mine.length === 0;
  const gap = firstRun !== undefined && firstEvent !== null && firstEvent < firstRun.t;
  // 目前那一步的標題，合併過的才換。
  const now = shipText(task.place);
  // 已等多久：合併過的從合併時間（Place.since）算。
  const waitedFrom = ship !== undefined ? parse(task.place?.since ?? "") : firstEvent;

  if (waitingNow && mine.length === 0) push("待派工", "current", sinceTime(waitedFrom, "已等"), undefined, now);

  // 做完的「待派工」不畫，等了多久放在執行紀錄的時間上。
  if (mine.length > 0 || running || (failed && !waitingNow)) {
    const run = runTime(latest, running);
    const current = running || (failed && !waitingNow);
    push("執行紀錄", current ? "current" : "done", gap ? waitedTime(firstEvent, firstRun?.t ?? null, run) : run, latest?.n ?? null, current ? now : null);
  }
  // 跑過了、現在又在等上線：排在執行紀錄後面。
  if (waitingNow && mine.length > 0) push("待派工", "current", sinceTime(waitedFrom, "已等"), undefined, now);

  // 部署結果：最新一則非冒充留言的時間。
  const deployTimes = (station.comments ?? []).filter((c) => !c.impersonated).map((c) => parse(c.at));
  if (deployTimes.length > 0) {
    const seen = deployTimes.filter((t): t is number => t !== null);
    push("部署結果", "done", { at: seen.length === 0 ? null : Math.max(...seen), note: null });
  }

  const stamps = [...mine.map((m) => runEnd(m.row)), ...deployTimes];
  return { rounds: [{ n: 1, steps, time: roundTime(start, stamps, steps.some((s) => s.state === "current")) }] };
}
