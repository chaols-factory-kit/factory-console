import { deriveDecisions } from "./decider.ts";
import { STATIONS, type Decision, type DispatchRecord, type Line, type LabelEvent, type PathNode, type Station, type StationView, type WaitingItem } from "../../shared/model.ts";
import { summarize } from "../local/trace-stats.ts";
import type { TraceIndex } from "../local/traces.ts";
import type { IssueRef, PullInfo, TimelineEvent } from "../source/types.ts";
import { attributeComments, PERIOD_GRACE_MS, type RawComment, type StateEntry, type StationPeriod } from "./comments.ts";
import { buildEdges } from "./paths.ts";
import { isMergedAwaiting } from "./ship.ts";
import { labelStation, STATION_SKILL, type DispatchTable } from "./table.ts";

export interface LineInput {
  task: IssueRef;
  timeline: TimelineEvent[];
  // 已經對好這筆任務的 PR（見 pull.ts 的 matchPulls）。
  pulls: PullInfo[];
  table: DispatchTable;
  dispatch: DispatchRecord | undefined;
  waiting: string[];
  waiting_items: WaitingItem[];
  // 工廠的工人留言用的帳號。認不出來就是 null，沒有人的留言算證據。
  account: string | null;
  // 這一次請求讀好的動作紀錄索引。同一次請求的每一筆任務共用一份。
  traces: TraceIndex;
  // owner/repo。留言連結要用。沒給就不產連結。
  repo?: string;
}

type LabelTimelineEvent = Extract<TimelineEvent, { type: "labeled" | "unlabeled" }>;

function labelEvents(timeline: TimelineEvent[], table: DispatchTable): LabelTimelineEvent[] {
  const events = timeline.filter(
    (e): e is LabelTimelineEvent => (e.type === "labeled" || e.type === "unlabeled") && table.statusLabels.has(e.label),
  );
  // Array.prototype.sort 是穩定的：同一秒的事件保留輸入順序。
  return events.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

// 這筆任務全部的標籤事件，由舊到新。各站的事件是它的子集。
export function taskLabelEvents(timeline: TimelineEvent[], table: DispatchTable): LabelEvent[] {
  return labelEvents(timeline, table).map((e) => ({ label: e.label, action: e.type, at: e.at, actor: e.actor }));
}

// 步驟 1：把狀態標籤的貼與撕壓成一串狀態。
// 只在貼撕之後剛好剩一個狀態標籤時才記一個狀態。B4 先貼後撕，兩步之間的兩個標籤因此不算。
export function stateChain(timeline: TimelineEvent[], table: DispatchTable): StateEntry[] {
  const held = new Set<string>();
  const chain: StateEntry[] = [];
  for (const e of labelEvents(timeline, table)) {
    if (e.type === "labeled") held.add(e.label);
    else held.delete(e.label);
    if (held.size !== 1) continue;
    const [label] = [...held] as [string];
    if (chain.at(-1)?.label === label) continue;
    chain.push({ label, at: e.at });
  }
  return chain;
}

const STATION_DOES: Record<Station, string> = {
  分辨: "判斷類型、該不該做、直接實作還是先寫規格",
  規格: "要先寫規格的任務寫三份規格，三道核准各是一個關卡",
  實作: "寫 code，開一個 PR",
  審查: "讀 PR 的 diff，產出程式檢查結果",
  驗證: "讓電腦操作預覽，產出證據",
  上線: "PR 合併之後觸發部署",
  監控: "盯產品有沒有壞、有沒有被用",
};

function notVisitedNote(
  station: Station,
  visited: Set<Station>,
  current: PathNode | null,
  anomaly: boolean,
  closed: boolean,
): string {
  const index = STATIONS.indexOf(station);
  const laterVisited = STATIONS.some((s, i) => i > index && visited.has(s));
  let why: string;
  if (laterVisited) {
    why = station === "規格" ? "這筆任務直接實作，跳過了規格關卡" : "這筆任務跳過了這一站";
  } else if (closed) {
    why = "這筆任務已經關掉，沒有走到這一站";
  } else if (anomaly) {
    why = "這筆任務的狀態標籤異常，還沒走到這一站";
  } else {
    why = `這筆任務現在在 ${current ?? "（沒有）"}，還沒走到這一站`;
  }
  return `${station}站：${STATION_DOES[station]}。${why}。`;
}

// 任務與 PR 上的留言。決定紀錄與完整歷史用同一份。PR 的留言沒有 id。
export function decisionComments(timeline: TimelineEvent[], pulls: PullInfo[]): RawComment[] {
  return [
    ...timeline.flatMap((e) =>
      e.type === "commented" ? [{ body: e.body, at: e.at, source: "issue" as const, actor: e.actor, ...(e.id !== undefined ? { id: e.id } : {}) }] : [],
    ),
    ...pulls.flatMap((p) => p.comments.map((c) => ({ body: c.body, at: c.at, source: "pull" as const, actor: c.actor }))),
  ];
}

// 這筆任務的決定紀錄：任務與 PR 上的留言，交給 decider 判誰決定的。
export function deriveTaskDecisions(timeline: TimelineEvent[], pulls: PullInfo[], table: DispatchTable): Decision[] {
  return deriveDecisions(decisionComments(timeline, pulls), stateChain(timeline, table), table);
}

export function deriveLine(input: LineInput): Line {
  const { task, timeline, pulls, table, dispatch, waiting } = input;
  const chain = stateChain(timeline, table);

  // 步驟 2、3：走過的節點依序排好，轉換就是路，同一條走兩次就計次。
  const walk: PathNode[] = ["分辨"];
  const unknown: string[] = [];
  for (const s of chain) {
    const node = table.nodeOf(s.label);
    if (node.kind === "station") walk.push(node.station);
    else {
      walk.push(node.label);
      if (!node.in_table && !unknown.includes(node.label)) unknown.push(node.label);
    }
  }
  const merged = pulls.some((p) => p.state === "merged");
  if (merged) walk.push("上線");
  const edges = buildEdges(walk);

  // 步驟 4：走過的站。
  const visited = new Set<Station>(["分辨"]);
  for (const s of chain) {
    const st = table.nodeOf(s.label);
    if (st.kind === "station") visited.add(st.station);
  }
  if (merged) visited.add("上線");

  // 步驟 6：現在同時帶兩個以上狀態標籤就是異常。
  const nowLabels = task.labels.filter((l) => table.statusLabels.has(l));
  // 多PR 只數未合併與已合併的 PR。任務已關掉就不判任何異常原因。
  const reasons: string[] = [];
  if (task.state !== "closed") {
    const counted = pulls.filter((p) => p.state === "open" || p.state === "merged");
    if (nowLabels.length >= 2) reasons.push(`同時帶兩個以上的狀態標籤：${nowLabels.join("、")}`);
    if (counted.length >= 2) reasons.push(`對到 ${counted.length} 個 PR：${counted.map((p) => `#${p.number}`).join("、")}`);
  }
  const labelAnomaly = nowLabels.length >= 2;

  // 步驟 5：現在所在的站。
  let current: PathNode | null;
  if (labelAnomaly) current = null;
  else if (task.state === "closed") current = merged ? "上線" : null;
  // 合併過、還沒關：標籤還是 fac-evidence，但已經輪到上線站。
  else if (isMergedAwaiting(task.state, nowLabels, pulls)) current = "上線";
  else {
    const last = chain.at(-1);
    if (!last) current = "分辨";
    else {
      const node = table.nodeOf(last.label);
      current = node.kind === "station" ? node.station : node.label;
    }
  }

  // 步驟 7：上一個狀態。
  const previous = chain.length >= 2 ? (chain.at(-2) as StateEntry).label : null;

  const raw: RawComment[] = [
    ...timeline.flatMap((e) =>
      e.type === "commented"
        ? [
            {
              body: e.body,
              at: e.at,
              source: "issue" as const,
              actor: e.actor,
              ...(e.id !== undefined
                ? {
                    id: e.id,
                    ...(input.repo !== undefined
                      ? { url: `https://github.com/${input.repo}/issues/${task.number}#issuecomment-${e.id}` }
                      : {}),
                  }
                : {}),
            },
          ]
        : [],
    ),
    ...pulls.flatMap((p) => p.comments.map((c) => ({ body: c.body, at: c.at, source: "pull" as const, actor: c.actor }))),
  ];
  // 七站各查一次。期間用它，下面 stations 那段重用。
  const roundsOf = new Map<Station, ReturnType<TraceIndex["get"]>>();
  const periods: StationPeriod[] = [];
  for (const station of STATIONS) {
    const rounds = input.traces.get(task.number, station);
    roundsOf.set(station, rounds);
    for (const r of rounds) {
      if (r.duration_ms === null) continue;
      const start = Date.parse(r.started_at);
      if (Number.isNaN(start)) continue;
      periods.push({ station, start, end: start + r.duration_ms + PERIOD_GRACE_MS });
    }
  }
  const comments = attributeComments(raw, chain, table, input.account, periods);

  const dispatchStation = dispatch?.label ? labelStation(table, dispatch.label) : null;

  const stations: StationView[] = STATIONS.map((station) => {
    const events: LabelEvent[] = taskLabelEvents(timeline, table).filter((e) => labelStation(table, e.label) === station);
    const rounds = roundsOf.get(station) ?? [];
    const view: StationView = {
      station,
      visited: visited.has(station),
      current: current === station,
      skill: STATION_SKILL[station],
      label_events: events,
      comments: comments.filter((c) => c.station === station),
      dispatch: dispatch && dispatchStation === station ? dispatch : null,
      trace: rounds.length === 0 ? null : summarize(rounds),
    };
    if (!view.visited) {
      view.not_visited_note = notVisitedNote(station, visited, current, labelAnomaly, task.state === "closed");
    }
    return view;
  });

  return {
    stations,
    edges,
    current,
    previous_state: previous,
    anomaly: reasons.length > 0,
    anomaly_reasons: reasons,
    unknown_labels: unknown,
    waiting,
    waiting_items: input.waiting_items,
  };
}
