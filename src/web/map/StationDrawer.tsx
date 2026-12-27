import { UnstyledButton } from "@mantine/core";
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { isQueueChecking } from "../../shared/handling.ts";
import type { Box as MapBox, Task } from "../../shared/model.ts";
import { shipText } from "../../shared/ship.ts";
import type { BlockView } from "../../shared/waiting-on.ts";
import { Icon } from "../icons/Icon.tsx";
import { BoxIcon, Close } from "../icons/index.ts";
import { OfParent, ofNote, useSubtask } from "../relations/SubtaskContext.tsx";
import { SeverityBadge } from "../severity/SeverityBadge.tsx";
import { AgeBadge } from "../state/AgeBadge.tsx";
import { QueueCheckChip } from "../state/QueueCheckChip.tsx";
import { StateIcon } from "../state/StateIcon.tsx";
import { cardState, isMerging } from "./cardState.ts";
import { taskHref } from "./taskHref.ts";

// 視窗裡的一張卡：第一行編號、等級、等多久或狀態；第二行完整標題。整張是連到詳細頁的連結，沒有按鈕。
// 待決定才畫等多久；其他畫狀態。排隊的任務在等別的任務就寫「等待中」。標題當文字節點，不截斷。
// PR 排在合併佇列裡的，跟產線圖的卡一樣帶「合併中」：框裡畫不下的那幾筆只有這裡看得到。
export function StationCard({
  task,
  now,
  view,
}: {
  task: Task;
  now: string;
  view?: BlockView | undefined;
}): ReactNode {
  const place = task.place;
  const state = cardState(task, view);
  const sub = useSubtask(task);
  const ship = shipText(place);
  return (
    <a
      className="station-card"
      href={taskHref(task)}
      title={sub.of === null ? undefined : `#${task.number} ${sub.full}（${ofNote(sub.of)}）`}
    >
      <span className="sc-head">
        <span className="task-no">#{task.number}</span>
        {sub.of === null ? null : <OfParent of={sub.of} link={false} />}
        <SeverityBadge severity={task.severity} />
        <span className="sc-state">
          {place?.state === "waiting" ? <AgeBadge now={now} since={place.since} /> : state === null ? null : <StateIcon state={state} text={ship} />}
        </span>
      </span>
      <span className="sc-title">{sub.shown}</span>
      {/* 上線沒成功是待決定，右上角畫的是等多久，字另寫一行。 */}
      {place?.state === "waiting" && ship !== null ? (
        <span className="mc-waiting-line" data-ship="">
          {ship}
        </span>
      ) : null}
      {isMerging(task) ? (
        <span className="mc-merging" data-merging="">
          合併中
        </span>
      ) : null}
      {isQueueChecking(task) ? <QueueCheckChip /> : null}
    </a>
  );
}

// 固定在右側、全高的視窗，沒有遮罩。沒開的時候 Home 不渲染它。
// 換站時 Home 傳新的 name 與 tasks，清單區用 key 重掛，捲動位置回到頂端（或照 initialScroll）。
export function StationDrawer({
  name,
  tasks,
  now,
  kinds,
  initialScroll = 0,
  onScroll,
  onClose,
}: {
  name: MapBox;
  tasks: Task[];
  now: string;
  kinds?: ReadonlyMap<number, BlockView>;
  initialScroll?: number;
  onScroll?: (top: number) => void;
  onClose: () => void;
}): ReactNode {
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
        <span className="sd-count">{tasks.length} 筆</span>
        <UnstyledButton type="button" className="sd-close" aria-label="關閉" onClick={onClose}>
          <Icon of={Close} size={16} />
        </UnstyledButton>
      </div>
      <DrawerList key={name} tasks={tasks} now={now} kinds={kinds} initialScroll={initialScroll} onScroll={onScroll} />
    </aside>,
    document.body,
  );
}

function DrawerList({
  tasks,
  now,
  kinds,
  initialScroll,
  onScroll,
}: {
  tasks: Task[];
  now: string;
  kinds: ReadonlyMap<number, BlockView> | undefined;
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
      {tasks.length === 0 ? (
        <p className="sd-empty">現在沒有任務</p>
      ) : (
        tasks.map((t) => <StationCard key={t.number} task={t} now={now} view={kinds?.get(t.number)} />)
      )}
    </div>
  );
}
