import { UnstyledButton } from "@mantine/core";
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Box as MapBox, Task } from "../../shared/model.ts";
import { useHeld } from "../actions/sentDecision.ts";
import type { BlockView, RelationsInput } from "../../shared/waiting-on.ts";
import { Icon } from "../icons/Icon.tsx";
import { BoxIcon, Close } from "../icons/index.ts";
import { useMachinesContext } from "../machines/MachinesContext.tsx";
import { ofNote, useSubtask, useSubtaskContext } from "../relations/SubtaskContext.tsx";
import { SeverityBadge } from "../severity/SeverityBadge.tsx";
import { Skel } from "../skeleton/Skel.tsx";
import { AgeBadge } from "../state/AgeBadge.tsx";
import { HANDLING_NAME, HandlingNote } from "../state/AutoMark.tsx";
import { QueueCheckChip } from "../state/QueueCheckChip.tsx";
import { StateIcon } from "../state/StateIcon.tsx";
import { useAutoNumbers } from "../state/useHandlingCtx.ts";
import { cardFacts, type CardFacts, type CardRef, NOTE_LABEL, NOTE_ORDER, type NoteKind } from "./cardFacts.ts";
import { classifyQueued } from "./classify.ts";
import { BAR } from "./MapCard.tsx";
import styles from "./MapCard.module.css";
import { orderInBox, tasksInBox } from "./PipelineMap.tsx";
import { taskHref } from "./taskHref.ts";

// 別的任務：每一組「狀態圖示加編號」是一個連結。
function Refs({ items }: { items: CardRef[] }): ReactNode {
  return items.map((r) => (
    <a key={r.number} className="sc-ref" href={`#/task/${r.number}`} title={r.title}>
      <StateIcon state={r.state} compact />
      <span>#{r.number}</span>
    </a>
  ));
}

// 說明每一種的內容；null 是這張卡沒有這一行。卡片資料多一種而這裡沒接，tsc 就紅。
const NOTES: Record<NoteKind, (facts: CardFacts) => ReactNode> = {
  // 第一行右邊已經寫了的（等上線、上線中）不重寫。
  reason: (f) => (f.reason === null || f.reason.onState ? null : f.reason.text),
  stage: (f) => f.stage,
  source: (f) => f.source?.detail ?? null,
  progress: (f) => f.progress?.detail ?? null,
  blockers: (f) => (f.blockers === null ? null : <Refs items={f.blockers} />),
  children: (f) => (f.children === null ? null : <Refs items={f.children.all} />),
  relations: (f) =>
    f.relations === null ? null : f.relations.state === "pending" ? (
      <span role="status" aria-label="讀取中">
        <Skel shape="pill" w={72} h={12} />
      </span>
    ) : (
      f.relations.detail
    ),
  // 只有編號是連結。標題是一般的字，點了去這一筆。
  parent: (f) =>
    f.parent === null ? null : (
      <>
        <a className="sc-num" href={`#/task/${f.parent.number}`}>
          #{f.parent.number}
        </a>
        {f.parent.title === null ? null : ` ${f.parent.title}`}
      </>
    ),
  subtasks: (f) => f.subtasks,
};

// 第一行右邊：待決定畫人像加等多久（異常框寫「待決定」），其他畫狀態，有上線的字就寫上線的字。
function HeadState({ facts, now }: { facts: CardFacts; now: string }): ReactNode {
  const { icon, place } = facts.state;
  if (place !== "waiting") return icon === null ? null : <StateIcon state={icon} text={facts.ship} fact="state" />;
  if (facts.age === null) return <StateIcon state="waiting" fact="state" />;
  return (
    <>
      <StateIcon state="waiting" compact text={facts.ship} fact="state" />
      {/* 字照舊掛 age-badge，證據比對才會跳過它。 */}
      <span className="sc-fact" data-fact="age">
        <AgeBadge now={now} since={facts.age.since} />
      </span>
    </>
  );
}

// 視窗裡的一張卡。內容與產線圖的卡出自同一份 cardFacts，不少於它。
// a.sc-main 用 ::after 鋪滿整張卡；別的任務的連結疊在上面。卡上只有連結，沒有按鈕。
// sent 是灰卡，跟產線圖的同一套規則：沒有連結。帶 rerun_queued 的也是灰卡。
export function StationCard({
  task,
  now,
  view,
  relations,
  auto = false,
  sent = false,
}: {
  task: Task;
  now: string;
  view?: BlockView | undefined;
  relations?: RelationsInput | undefined;
  auto?: boolean;
  sent?: boolean;
}): ReactNode {
  const sub = useSubtask(task);
  const context = useSubtaskContext();
  const machines = useMachinesContext();
  const facts = cardFacts(task, { view, relations: relations ?? context.relations, auto, sub, titles: context.index, machines });
  const { number, title } = facts;
  if (sent || facts.rerunQueued) return <SentStationCard facts={facts} />;
  const rows = NOTE_ORDER.flatMap((kind) => {
    const value = NOTES[kind](facts);
    if (value === null) return [];
    const body = (
      <>
        <span className="sc-label">{NOTE_LABEL[kind]}</span>
        <span className="sc-value">{value}</span>
      </>
    );
    // 「原因」有完整理由時整行是連到這一筆的連結，滑鼠停上去看得到；鍵盤由 a.sc-main 走，這裡不停。
    const hint = kind === "reason" ? facts.reason?.hint : undefined;
    return hint === undefined ? (
      <div key={kind} className="sc-note" data-fact={kind}>
        {body}
      </div>
    ) : (
      <a key={kind} className="sc-note" data-fact={kind} href={taskHref(task)} title={hint} tabIndex={-1}>
        {body}
      </a>
    );
  });
  const className = `station-card ${BAR[facts.severity.level ?? "unrated"]}${facts.state.place === null ? "" : ` ${facts.state.place}`}${facts.state.icon === "holding" ? " holding" : ""}`;
  return (
    <div className={className}>
      <a className="sc-main" href={taskHref(task)} title={title.of === null ? undefined : `#${number} ${title.full}（${ofNote(title.of)}）`}>
        <span className="sc-head">
          <span className="task-no" data-fact="title">
            #{number}
          </span>
          <span className="sc-fact" data-fact="severity">
            <SeverityBadge severity={task.severity} />
          </span>
          {facts.auto ? <HandlingNote handling="auto" label={HANDLING_NAME.auto} fact="auto" /> : null}
          <span className="sc-state">
            <HeadState facts={facts} now={now} />
          </span>
        </span>
        <span className="sc-title" data-fact="title">
          {title.shown}
        </span>
        {facts.merging ? (
          <span className="mc-merging" data-fact="merging" data-merging="">
            合併中
          </span>
        ) : null}
        {facts.machine === null ? null : (
          <span className={styles.lost} data-fact="machine" data-lost="">
            {facts.machine}
          </span>
        )}
        {facts.checking ? <QueueCheckChip fact="checking" /> : null}
      </a>
      {rows.length === 0 ? null : <div className="sc-notes">{rows}</div>}
    </div>
  );
}

// 灰卡：狀態圖示、編號、「已送出」、標題；子任務多一行「主任務」，是一般的字。
function SentStationCard({ facts }: { facts: CardFacts }): ReactNode {
  const { number, title, parent, ship } = facts;
  const { icon } = facts.state;
  return (
    <div className={`station-card station-card-sent ${BAR[facts.severity.level ?? "unrated"]}`} aria-disabled="true" data-sent="">
      <span className="sc-head">
        {icon === null ? null : <StateIcon state={icon} compact text={ship} fact="state" />}
        <span className="task-no" data-fact="title">
          #{number}
        </span>
        <span className="waiting-sent-tag" data-fact="state">
          已送出
        </span>
      </span>
      <span className="sc-title" data-fact="title">
        {title.shown}
      </span>
      {parent === null ? null : (
        <div className="sc-notes">
          <div className="sc-note" data-fact="parent">
            <span className="sc-label">{NOTE_LABEL.parent}</span>
            <span className="sc-value">
              #{parent.number}
              {parent.title === null ? null : ` ${parent.title}`}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

// 固定在右側、頁首下面（手機版蓋滿）的視窗，沒有遮罩。沒開的時候 Home 不渲染它。
// 換站時 Home 傳新的 name，清單區用 key 重掛，捲動位置回到頂端（或照 initialScroll）。
// tasks 是全部任務：自己取這一站，順序照產線圖的框。
export function StationDrawer({
  name,
  tasks,
  now,
  relations,
  initialScroll = 0,
  onScroll,
  onClose,
}: {
  name: MapBox;
  tasks: Task[];
  now: string;
  relations?: RelationsInput | undefined;
  initialScroll?: number;
  onScroll?: (top: number) => void;
  onClose: () => void;
}): ReactNode {
  const context = useSubtaskContext();
  const known = relations ?? context.relations;
  const kinds = classifyQueued(tasks, known);
  const autos = useAutoNumbers(tasks, known);
  const held = useHeld(tasks);
  const inBox = orderInBox(tasksInBox(tasks, name), kinds);
  // 開著的記號：樣式照它把頁首升到抽屜上面。任務抽屜另一個記號，兩邊互不清掉。
  useLayoutEffect(() => {
    document.documentElement.setAttribute("data-station-drawer", "");
    return () => document.documentElement.removeAttribute("data-station-drawer");
  }, []);
  // 滑入：掛上之後下一個影格才加 open。減少動態時直接就是 open（CSS 也會關掉 transition）。
  const [open, setOpen] = useState(() => typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => {
    if (open) return;
    const id = requestAnimationFrame(() => setOpen(true));
    return () => cancelAnimationFrame(id);
  }, [open]);
  // 掛在 body 底下：手機的分頁橫帶有 transform，fixed 的元素放在它裡面會跟著橫帶位移，跑到畫面外。
  return createPortal(
    <aside role="region" aria-label={name} data-list={name} className={`station-drawer${open ? " open" : ""}`}>
      <div className="sd-head">
        <span className="box-icon" aria-hidden="true">
          <Icon of={BoxIcon[name]} />
        </span>
        <span className="sd-name">{name}</span>
        <span className="sd-count">{inBox.length} 筆</span>
        <UnstyledButton type="button" className="sd-close" aria-label="關閉" onClick={onClose}>
          <Icon of={Close} size={16} />
        </UnstyledButton>
      </div>
      <DrawerList key={name} initialScroll={initialScroll} onScroll={onScroll}>
        {inBox.map((t) => (
          <StationCard key={t.number} task={t} now={now} view={kinds.get(t.number)} relations={known} auto={autos.has(t.number)} sent={held.has(t.number)} />
        ))}
      </DrawerList>
    </aside>,
    document.body,
  );
}

function DrawerList({
  children,
  initialScroll,
  onScroll,
}: {
  children: ReactNode[];
  initialScroll: number;
  onScroll: ((top: number) => void) | undefined;
}): ReactNode {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (ref.current !== null) ref.current.scrollTop = initialScroll;
    // 只在掛上時還原一次。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div ref={ref} className="sd-list" onScroll={(e) => onScroll?.(e.currentTarget.scrollTop)}>
      {children.length === 0 ? <p className="sd-empty">現在沒有任務</p> : children}
    </div>
  );
}
