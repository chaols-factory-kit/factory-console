// 卡片資料：一筆任務在卡上要講的每一件事，各一個欄位。產線圖的卡與抽屜的卡都從這裡拿，版面各畫各的。
// 純函式：不讀時鐘、不發請求。說明那幾行的固定字只寫在這個檔。見 specs/station-drawer-card/design.md。
// 加一種資料：加進 NoteKind 或 CardFactKind，抽屜的表與 cardParity.test.tsx 的表不接，tsc 就紅。
import { isParked, isQueueChecking } from "../../shared/handling.ts";
import { machineText, type MachinesResponse } from "../../shared/machines.ts";
import type { Task, TaskState } from "../../shared/model.ts";
import { SEVERITY, type SeverityLevel } from "../../shared/severity.ts";
import { shipText } from "../../shared/ship.ts";
import type { SubtaskOf, SubtaskView, TitleIndex } from "../../shared/subtask.ts";
import { type BlockerState, type BlockView, readRelations, type RelationsInput, sourceText, sourceWord } from "../../shared/waiting-on.ts";
import { waitingLine, waitingTitle } from "../../shared/waitingLine.ts";
import { type StateKind, stateText } from "../state/StateIcon.tsx";
import { cardState, isMerging } from "./cardState.ts";

export type NoteKind = "reason" | "stage" | "source" | "progress" | "blockers" | "children" | "relations" | "parent" | "subtasks";

export type CardFactKind = NoteKind | "severity" | "state" | "age" | "auto" | "title" | "merging" | "machine" | "checking";

// 別的任務：編號、狀態，與那個連結的提示。
export interface CardRef {
  number: number;
  state: BlockerState;
  title: string;
}

// 抽屜說明左邊的欄位名。
export const NOTE_LABEL: Record<NoteKind, string> = {
  reason: "原因",
  stage: "規格",
  source: "來源",
  progress: "等待",
  blockers: "等待",
  children: "等待子任務",
  relations: "關聯",
  parent: "主任務",
  subtasks: "子任務",
};

// 抽屜說明由上到下的順序。progress 與 blockers 都寫「等待」，一筆任務只會有其中一個。
export const NOTE_ORDER: readonly NoteKind[] = ["reason", "stage", "source", "progress", "blockers", "children", "relations", "parent", "subtasks"];

const RELATIONS_FAILED = "讀取失敗";
// 產線圖寫整句。classify.ts 的 unknownNote 也用這一句。
export const RELATIONS_FAILED_LINE = `${NOTE_LABEL.relations}${RELATIONS_FAILED}`;

export interface CardFacts {
  number: number;
  severity: { level: SeverityLevel | null; name: string };
  state: { icon: StateKind | null; place: TaskState | null };
  // 合併過、還沒關的：上線到哪。
  ship: string | null;
  // 待決定而且不在異常框才有。等多久的字由卡片拿 since 與 now 算。
  age: { since: string | null } | null;
  // 待決定而且在異常框：不寫等多久。
  anomaly: boolean;
  auto: boolean;
  // 重新派工已送出（任務上的標籤）：卡畫成灰卡。
  rerunQueued: boolean;
  title: { shown: string; full: string; of: SubtaskOf | null };
  merging: boolean;
  // 在連不上的輔機上跑：「輔機連不上」。其他是 null。
  machine: string | null;
  checking: boolean;
  // onState：同一個字第一行的狀態已經寫了（等上線、上線中）。
  reason: { text: string; hint: string | undefined; onState: boolean } | null;
  stage: string | null;
  source: { line: string; detail: string } | null;
  // 補開子任務、等合併。line 是產線圖的整句，detail 是抽屜欄位名後面的字。
  progress: { line: string; detail: string } | null;
  blockers: CardRef[] | null;
  children: { all: CardRef[]; shown: CardRef[]; more: number } | null;
  // onMap：產線圖的卡也寫（只有排隊的任務有分類）。抽屜一律寫，不然主任務、子任務看起來像沒有。
  relations: { state: "failed"; line: string; detail: string; onMap: boolean } | { state: "pending"; onMap: boolean } | null;
  parent: { number: number; title: string | null } | null;
  subtasks: string | null;
}

function lostMachine(number: number, machines: MachinesResponse | null): string | null {
  const key = machines?.tasks.find((t) => t.task === number)?.machine;
  const row = machines?.machines.find((m) => m.key === key);
  return row?.state === "lost" ? machineText(row.label, "連不上") : null;
}

export function cardFacts(
  task: Task,
  ctx: {
    view: BlockView | undefined;
    relations: RelationsInput;
    auto: boolean;
    sub: SubtaskView;
    titles: TitleIndex;
    machines: MachinesResponse | null;
  },
): CardFacts {
  const { view, relations, auto, sub, titles, machines } = ctx;
  const place = task.place;
  const level = task.severity.level;
  const ship = shipText(place);
  const waiting = place?.state === "waiting";
  const anomaly = waiting && place.box === "異常";
  const checking = isQueueChecking(task);

  // 原因就是產線圖的第三行：自動或要動手的卡才有；等上線、上線中沒有那一行，寫上線到哪。
  // 合併佇列還沒定的不寫：它可能已經在合併，不叫廠主動手。
  const handling = auto ? "auto" : isParked(task) ? "parked" : "owner";
  const text = checking ? null : (waitingLine(task, handling) ?? ship);
  const reason = text === null ? null : { text, hint: waitingTitle(task, handling), onState: !waiting && text === ship };

  const word = place?.box === "待裁決" ? sourceWord(task) : null;
  const line = word === null ? null : sourceText(task);
  const source = word === null || line === null ? null : { line, detail: word === "待開工" ? word : word === "來源不明" ? "不明" : `${word}站` };

  let progress: CardFacts["progress"] = null;
  if (view?.kind === "spawning") {
    const detail = `規格站補開子任務 ${view.got}/${view.blocks}`;
    progress = { line: `${NOTE_LABEL.progress}${detail}`, detail };
  } else if (view?.kind === "merging") {
    const detail = "子任務都關了，等合併";
    progress = { line: detail, detail };
  }

  const blockers =
    view?.kind === "waiting"
      ? view.blockers.map((b) => ({ number: b.number, state: b.state, title: b.via === "parent" ? `#${b.number}（主任務掛的）` : `#${b.number}` }))
      : null;

  const childRef = (c: { number: number; state: BlockerState }): CardRef => ({ number: c.number, state: c.state, title: `#${c.number} ${stateText(c.state)}` });
  const children =
    view?.kind === "children" ? { all: (view.all ?? view.open).map(childRef), shown: view.open.map(childRef), more: view.more } : null;

  const onMap = view?.kind === "unknown" || view?.kind === "pending";
  const own = readRelations(task, relations);
  const unread = view?.kind === "unknown" ? "failed" : view?.kind === "pending" ? "pending" : own === "ok" ? null : own;
  const relationsFact: CardFacts["relations"] =
    unread === null
      ? null
      : unread === "pending"
        ? { state: "pending", onMap }
        : { state: "failed", line: RELATIONS_FAILED_LINE, detail: RELATIONS_FAILED, onMap };

  // 主任務的關係讀不到時，自己的那一份可能還是讀得到：主任務與子任務照寫。
  const mine = own === "ok" && relations.phase === "loaded" ? relations.relations[task.number] : undefined;
  const parentNumber = mine?.parent ?? null;
  const parent = parentNumber === null ? null : { number: parentNumber, title: titles.get(parentNumber) || null };
  const count = mine?.children.length ?? 0;

  return {
    number: task.number,
    severity: { level, name: level === null ? "還沒分級" : SEVERITY[level].name },
    state: { icon: cardState(task, view), place: place?.state ?? null },
    ship,
    age: waiting && !anomaly ? { since: place.since } : null,
    anomaly,
    auto,
    rerunQueued: task.rerun_queued === true,
    title: { shown: sub.shown, full: sub.full, of: sub.of },
    merging: isMerging(task),
    machine: lostMachine(task.number, machines),
    checking,
    reason,
    stage: place?.box === "規格" ? (place.spec_stage ?? null) : null,
    source,
    progress,
    blockers,
    children,
    relations: relationsFact,
    parent,
    subtasks: count === 0 ? null : `${count} 筆`,
  };
}
