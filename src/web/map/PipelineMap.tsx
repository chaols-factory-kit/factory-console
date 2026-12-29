import { UnstyledButton } from "@mantine/core";
import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from "react";
import { type FamilyMark, familyOf } from "../../shared/family.ts";
import type { Box, Relations, Task } from "../../shared/model.ts";
import { isQueueChecking } from "../../shared/handling.ts";
import { listable } from "../../shared/outer-loop.ts";
import { compareSeverity } from "../../shared/severity.ts";
import { useAutoNumbers } from "../state/useHandlingCtx.ts";
import { type HeldCards, useHeld } from "../actions/sentDecision.ts";
import type { BlockView, RelationsInput } from "../../shared/waiting-on.ts";
import { Icon } from "../icons/Icon.tsx";
import { BoxIcon, GoBack, GoTo } from "../icons/index.ts";
import { classifyQueued, countsOf } from "./classify.ts";
import { BANDS, CELLS, type Cell, type Row, weightOf } from "./layout.ts";
import { MapCard } from "./MapCard.tsx";
import { MapLegend } from "./MapLegend.tsx";
import { reportPerRow } from "./moves.ts";
import { isWaitingTask } from "./taskHref.ts";
import { useCardsPerRow } from "./useCardsPerRow.ts";
import { useMoveFlash } from "./useMoveFlash.ts";
import { useRunHold } from "./useRunHold.ts";

// 家族標出的樣子，PipelineMap 算好傳給每張卡。marks 是 null 表示沒有標出。
interface FamilyView {
  picked: number | null;
  marks: ReadonlyMap<number, FamilyMark> | null;
  has: ReadonlySet<number>;
  onFamily: (number: number) => void;
}

const RANK ={ running: 0, waiting: 1, queued: 2 } as const;

// 現有的順序，不看等級：進行中、等廠主、排隊。等廠主照 since 由早到晚，找不到 since 的排最後。
export function compareSince(a: Task, b: Task): number {
  const pa = a.place;
  const pb = b.place;
  if (pa === null || pb === null) return a.number - b.number;
  if (RANK[pa.state] !== RANK[pb.state]) return RANK[pa.state] - RANK[pb.state];
  if (pa.state === "waiting") {
    const ta = pa.since === null ? Number.POSITIVE_INFINITY : Date.parse(pa.since);
    const tb = pb.since === null ? Number.POSITIVE_INFINITY : Date.parse(pb.since);
    if (ta !== tb) return ta < tb ? -1 : 1;
  }
  return a.number - b.number;
}

// 框內順序：先等級由高到低，同級再照 compareSince。
export function sortInBox(a: Task, b: Task): number {
  return compareSeverity(a.severity, b.severity) || compareSince(a, b);
}

export function tasksInBox(tasks: Task[], box: Box): Task[] {
  return tasks.filter((t) => t.state === "open" && t.place?.box === box).sort(sortInBox);
}

// 框內順序，分四組：0 進行中、1 等廠主決定、2 待派工、3 等待中。
// 等待中是派工不會派的：被別的任務擋住、主任務在等子任務、主任務的子任務都關了在等合併。
// 子任務還沒開齊的主任務留在待派工（派工會叫規格站回來補開），與 countsOf 的歸類不同。
// 關聯未知、關係還沒讀、kinds 沒有的也在待派工。
// 組內先等級由高到低，同級再照 compareSince。回傳新陣列，不改輸入。
export function orderInBox(list: Task[], kinds: ReadonlyMap<number, BlockView>): Task[] {
  const group = (t: Task): number => {
    if (t.place?.state === "running") return 0;
    if (t.place?.state === "waiting") return 1;
    const kind = kinds.get(t.number)?.kind;
    return kind === "waiting" || kind === "children" || kind === "merging" ? 3 : 2;
  };
  return [...list].sort((a, b) => group(a) - group(b) || sortInBox(a, b));
}

// 等廠主的任務：開著、place.state 是 waiting，照 compareSince 排（等最久的在最上，不看等級）。
// 右欄清單、現況列、圖的標題都用它，筆數因此一定相同。
export function waitingTasks(tasks: Task[]): Task[] {
  return tasks.filter(isWaitingTask).sort(compareSince);
}

// 這一條帶的每一框都沒有開著的任務。
export function bandIsEmpty(tasks: Task[], row: Row): boolean {
  return CELLS.filter((c) => c.row === row).every((c) => tasksInBox(tasks, c.box).length === 0);
}

// 這一條帶每一框開著的任務數加總。已關掉的 tasksInBox 已經濾掉。
export function bandCount(tasks: Task[], row: Row): number {
  return CELLS.filter((c) => c.row === row).reduce((n, c) => n + tasksInBox(tasks, c.box).length, 0);
}

// 框裡的卡片橫著排。欄數看 box-cards 的內寬與張數（useCardsPerRow），畫前 cols × rows 張，其餘收成「＋N 筆」。
function BoxCards({
  cell,
  tasks,
  now,
  flashing,
  kinds,
  autos,
  held,
  relations,
  fam,
  onPick,
}: {
  cell: Cell;
  tasks: Task[];
  now: string;
  flashing: ReadonlySet<number>;
  kinds: ReadonlyMap<number, BlockView>;
  autos: ReadonlySet<number>;
  held: HeldCards;
  relations: RelationsInput;
  fam: FamilyView;
  onPick: (box: Box) => void;
}): ReactNode {
  const ref = useRef<HTMLDivElement>(null);
  const cols = useCardsPerRow(ref, tasks.length, cell.rows);
  // 先回報再讓 useMoveFlash 比對：子層的 layout effect 比父層的 effect 早跑。
  reportPerRow(cell.box, cols);
  const shown = tasks.slice(0, cols * cell.rows);
  const more = tasks.length - shown.length;
  return (
    <>
      <div ref={ref} className="box-cards" style={{ "--cols": cols } as CSSProperties}>
        {shown.map((t) => (
          <MapCard
            key={t.number}
            task={t}
            now={now}
            flash={flashing.has(t.number)}
            view={kinds.get(t.number)}
            auto={autos.has(t.number)}
            sent={held.has(t.number)}
            relations={relations}
            hasFamily={fam.has.has(t.number)}
            pressed={fam.picked === t.number}
            familyMark={fam.marks?.get(t.number)}
            dimmed={fam.marks !== null && fam.picked !== t.number && !fam.marks.has(t.number)}
            onFamily={fam.onFamily}
          />
        ))}
      </div>
      {more > 0 ? (
        <UnstyledButton type="button" data-nav="" className="more" onClick={() => onPick(cell.box)}>
          ＋<span className="tabular-nums">{more}</span> 筆
        </UnstyledButton>
      ) : null}
    </>
  );
}

function BoxView({
  cell,
  tasks,
  now,
  resting,
  flashing,
  kinds,
  autos,
  held,
  relations,
  fam,
  onPick,
}: {
  cell: Cell;
  tasks: Task[];
  now: string;
  resting: boolean;
  flashing: ReadonlySet<number>;
  kinds: ReadonlyMap<number, BlockView>;
  autos: ReadonlySet<number>;
  held: HeldCards;
  relations: RelationsInput;
  fam: FamilyView;
  onPick: (box: Box) => void;
}): ReactNode {
  if (resting) {
    return (
      <div
        data-box={cell.box}
        data-resting=""
        {...(cell.box === "異常" ? { "data-anomaly": "" } : {})}
        className={`map-box idle${cell.owner ? " owner" : ""}${cell.box === "異常" ? " anomaly" : ""}`}
        style={{ "--col": cell.col, "--span": cell.span } as CSSProperties}
      >
        <UnstyledButton type="button" data-nav="" className="box-head" aria-label={`${cell.box}：0 筆`} onClick={() => onPick(cell.box)}>
          <span className="box-icon" aria-hidden="true">
            <Icon of={BoxIcon[cell.box]} />
          </span>
          <span className="box-name">{cell.box}</span>
        </UnstyledButton>
      </div>
    );
  }
  if (tasks.length === 0) {
    return (
      <div
        data-box={cell.box}
        data-empty=""
        {...(cell.box === "異常" ? { "data-anomaly": "" } : {})}
        className={`map-box idle${cell.owner ? " owner" : ""}${cell.box === "異常" ? " anomaly" : ""}`}
        style={(cell.row === "top" ? { "--w": 0, "--span": cell.span } as CSSProperties : { "--w": 0 } as CSSProperties)}
      >
        <UnstyledButton type="button" data-nav="" className="box-head" aria-label={`${cell.box}：0 筆`} onClick={() => onPick(cell.box)}>
          <span className="box-icon" aria-hidden="true">
            <Icon of={BoxIcon[cell.box]} />
          </span>
          <span className="box-name">{cell.box}</span>
        </UnstyledButton>
      </div>
    );
  }
  // 合併佇列還沒定的不叫廠主：它可能已經在合併。已送出的灰卡也不算。
  const waits = tasks.filter((t) => t.place?.state === "waiting" && !isQueueChecking(t) && !held.has(t.number)).length;
  const runs = tasks.filter((t) => t.place?.state === "running").length;
  const tone = waits > 0 ? "has-waiting" : runs > 0 ? "has-running" : "idle";
  // 有等待中的任務，標題把待派工與等待中分開寫；沒有就照舊。不知道與還沒讀的兩邊都不算。
  const counts = countsOf(new Map(tasks.filter((t) => kinds.has(t.number)).map((t) => [t.number, kinds.get(t.number) as BlockView])));
  const sub = counts.waiting > 0 ? `待派工 ${counts.free} ・等待中 ${counts.waiting}` : waits > 0 ? `${waits} 筆等你` : `${tasks.length} 筆`;
  const anomaly = cell.box === "異常";
  return (
    <div
      data-box={cell.box}
      {...(anomaly ? { "data-anomaly": "" } : {})}
      className={`map-box ${tone}${cell.owner ? " owner" : ""}${anomaly ? " anomaly" : ""}`}
      style={{ "--w": weightOf(tasks.length), "--need": Math.max(1, Math.ceil(tasks.length / cell.rows)) } as CSSProperties}
    >
      <div className="box-top">
        <UnstyledButton type="button" data-nav="" className="box-head" aria-label={`${cell.box}：${tasks.length} 筆`} onClick={() => onPick(cell.box)}>
          <span className="box-icon" aria-hidden="true">
            <Icon of={BoxIcon[cell.box]} />
          </span>
          <span className="box-name">{cell.box}</span>
          <span className="box-count">{sub}</span>
        </UnstyledButton>
      </div>
      <BoxCards cell={cell} tasks={tasks} now={now} flashing={flashing} kinds={kinds} autos={autos} held={held} relations={relations} fam={fam} onPick={onPick} />
      {cell.note === undefined ? null : (
        <span className="box-note">
          {cell.noteIcon === "back" ? <Icon of={GoBack} size={12} /> : null}
          {cell.note}
        </span>
      )}
    </div>
  );
}

// 首頁的產線圖。三條帶、每條一排可換行的 flex，框寬由份數決定（layout.ts 的 weightOf）。
// 圖上每一筆任務是連到詳細頁的連結；框名與「＋N 筆」是按鈕，它們只換圖下面的清單。
// 圖底部：圖例，與連到已完成頁的「已完成 N 筆 →」。
// relations 沒給就當作還沒讀。
export function PipelineMap({
  tasks,
  now,
  onPick,
  relations: relationsProp,
}: {
  tasks: Task[];
  now: string;
  onPick: (box: Box) => void;
  relations?: RelationsInput;
}): ReactNode {
  const relations: RelationsInput = relationsProp ?? { phase: "loading" };
  // 判法與待決定卡同一個來源：taskHandling。
  const autos = useAutoNumbers(tasks, relationsProp);
  // 已送出的照真實的 tasks 判，不照下面的顯示清單。
  const held = useHeld(tasks);
  // 與狀態五格同一份分類。
  const kinds = classifyQueued(tasks, relations);
  // 顯示清單：補顯示的那幾筆留在原站、進行中。只有畫框與換框閃用它，其餘照真實 tasks。
  const display = useRunHold(tasks, kinds);
  const flashing = useMoveFlash(display, kinds);
  const closed = tasks.filter((t) => t.state === "closed" && listable(t)).length;

  // 標出哪一家：只是這個元件的 state，不存、不送、不寫。卸載就沒了。
  const [picked, setPicked] = useState<number | null>(null);
  const relationOf = (n: number): Relations | undefined =>
    relations.phase === "loaded" && relations.status === "ok" ? relations.relations[n] : undefined;
  const onMap = picked !== null && tasks.some((t) => t.number === picked && t.state === "open" && t.place !== null);
  const marks = picked !== null && onMap ? familyOf(picked, tasks, relationOf) : null;
  const has = new Set(tasks.filter((t) => t.state === "open" && familyOf(t.number, tasks, relationOf) !== null).map((t) => t.number));
  const alive = marks !== null;
  // 重讀後被點的那筆不在圖上或沒關係了：取消。
  useEffect(() => {
    if (picked !== null && !alive) setPicked(null);
  }, [picked, alive]);
  // 有標出時，點的不是 icon 就取消。沒標出時不掛。
  useEffect(() => {
    if (picked === null) return;
    const onDoc = (e: MouseEvent): void => {
      const t = e.target;
      if (t instanceof Element && t.closest(".fam-btn") !== null) return;
      setPicked(null);
    };
    document.addEventListener("click", onDoc);
    return () => document.removeEventListener("click", onDoc);
  }, [picked]);
  const fam: FamilyView = {
    picked: alive ? picked : null,
    marks,
    has,
    onFamily: (n) => setPicked((cur) => (cur === n ? null : n)),
  };
  return (
    <section id="open" aria-label="產線圖" className="pipeline-map">
      <div className="map-frame">
        {BANDS.map((b) => {
          const bandEmpty = bandIsEmpty(display, b.row);
          return (
            <section key={b.row} data-band={b.row} aria-label={b.name} className={`map-band ${b.row}`}>
              <div className="band-head">
                <h3 className="band-name">{b.name}</h3>
                <span className="band-sub">
                  <span className="tabular-nums">{bandCount(display, b.row)}</span> 筆
                </span>
              </div>
              <div className="map-grid" {...(bandEmpty ? { "data-band-empty": "" } : {})}>
                {CELLS.filter((c) => c.row === b.row).map((c) => {
                  const inBox = orderInBox(tasksInBox(display, c.box), kinds);
                  return (
                    <BoxView
                      key={c.box}
                      cell={c}
                      tasks={inBox}
                      now={now}
                      resting={bandEmpty}
                      flashing={flashing}
                      kinds={kinds}
                      autos={autos}
                      held={held}
                      relations={relations}
                      fam={fam}
                      onPick={onPick}
                    />
                  );
                })}
              </div>
            </section>
          );
        })}
        <div className="map-foot">
          <MapLegend />
          <a className="map-done text-link" href="#/done">
            已完成 {closed} 筆
            <Icon of={GoTo} size={12} />
          </a>
        </div>
      </div>
    </section>
  );
}
