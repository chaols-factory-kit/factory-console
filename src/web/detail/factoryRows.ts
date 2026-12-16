import type { PathNode, Station, Task, TaskState } from "../../shared/model.ts";
import { REQUIRED_EDGES } from "../../server/line/paths.ts";

export interface FactoryRow {
  key: "狀態標籤" | "類型標籤" | "站" | "現在的 skill" | "下一個 skill" | "誰在動";
  value: string;
  // 這一列旁邊的 i 要查的詞。
  term: string;
}

// 派工表裡 skill 是 None 的標籤，與它的備註。前端拿不到派工表，所以抄在這裡；
// factoryRows.test.ts 拿 .factory/dispatch.py 對照，不一致時會紅。
export const NOTE_OF_NO_SKILL: Record<string, string> = {
  "fac-needs-info": "待補充",
  "fac-needs-decision": "待裁決",
  "fac-evidence": "待核准：看證據，然後合併或退回",
  "fac-wont-do": "待決定：不處理，等廠主關掉任務",
};

const NONE = "沒有";
// 站的先後。往前一步只看排在後面的站，回頭的路（審查→實作 等）不算。
const ORDER: Station[] = ["分辨", "規格", "實作", "審查", "驗證", "上線", "監控"];
const WHO: Record<TaskState, string> = { running: "工人", waiting: "廠主", queued: "派工" };

const isStation = (n: PathNode | null): n is Station => n !== null && (ORDER as string[]).includes(n);

function skillOf(task: Task, station: Station): string | null {
  return task.line.stations.find((s) => s.station === station)?.skill ?? null;
}

function nextSkills(task: Task, from: Station): string[] {
  const out: string[] = [];
  for (const [a, b] of REQUIRED_EDGES) {
    if (a !== from || !isStation(b) || ORDER.indexOf(b) <= ORDER.indexOf(from)) continue;
    const skill = skillOf(task, b);
    if (skill !== null && !out.includes(skill)) out.push(skill);
  }
  return out;
}

export function factoryRows(task: Task): FactoryRow[] {
  const label = task.status_labels[0];
  const current = task.line.current;
  const station = isStation(current) ? current : null;
  const note = label === undefined ? undefined : NOTE_OF_NO_SKILL[label];

  let now: string;
  if (note !== undefined) now = note;
  else if (station !== null) now = skillOf(task, station) ?? NONE;
  else now = NONE;

  // 停靠點沒有下一個 skill：它等廠主，往前的路是廠主決定之後才有的。
  const next = station === null ? [] : nextSkills(task, station);
  const nextText = next.length === 0 ? NONE : next.join(" 或 ");
  const who = task.place === null ? NONE : WHO[task.place.state];

  return [
    { key: "狀態標籤", value: label ?? NONE, term: label ?? "狀態標籤" },
    { key: "類型標籤", value: task.kind_labels.length === 0 ? NONE : task.kind_labels.join("　"), term: task.kind_labels[0] ?? "類型標籤" },
    { key: "站", value: task.place?.box ?? NONE, term: task.place?.box ?? "站" },
    { key: "現在的 skill", value: now, term: note !== undefined || station === null ? "skill" : now },
    { key: "下一個 skill", value: nextText, term: next[0] ?? "skill" },
    { key: "誰在動", value: who, term: task.place === null ? "工人" : who },
  ];
}
