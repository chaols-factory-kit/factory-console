import { Text } from "@mantine/core";
import type { ReactNode } from "react";
import type { Task } from "../../shared/model.ts";
import { Heading } from "../heading/Heading.tsx";
import { Icon } from "../icons/Icon.tsx";
import { CardBoxIcon } from "../icons/index.ts";
import { SEVERITY } from "../../shared/severity.ts";
import { BAR } from "../map/MapCard.tsx";
import { Skel } from "../skeleton/Skel.tsx";
import { isQueueChecking } from "../../shared/handling.ts";
import { useHeld } from "../actions/sentDecision.ts";
import { groupWaiting, HandlingNote, isClearedCard, isSentCard, type SECTIONS, TaskHandlingNote } from "../state/AutoMark.tsx";
import { outerWords } from "../outer/cardWords.ts";
import { taskHref } from "../map/taskHref.ts";
import { HandlingTabs } from "../state/HandlingTabs.tsx";
import { CHECKING_CARD, QueueCheckChip } from "../state/QueueCheckChip.tsx";
import { UiTag } from "../state/UiTag.tsx";
import { waitingTasks } from "../map/PipelineMap.tsx";
import { useHandlingCtx } from "../state/useHandlingCtx.ts";
import type { RelationsState } from "../relations/useRelations.ts";
import { AgeBadge } from "../state/AgeBadge.tsx";
import { subtaskView } from "../../shared/subtask.ts";
import { OfParent, ofNote, useSubtaskContext } from "../relations/SubtaskContext.tsx";
import { relationLine } from "./relationLine.ts";
import { ScaffoldWaitingCard } from "../scaffold/ScaffoldWaitingCard.tsx";
import { useScaffoldWatch } from "../scaffold/useScaffoldDiff.ts";
import { useReadyWhen } from "../ready/ReadyRegistry.tsx";

// 右欄：等你決定的任務，分三段：親自決定、待開工、自動決定。每段標題帶筆數，0 筆也寫。
// 段內等級高的在最上面，同級等最久的在前，還沒分級的在已分級之後（同一個 compareWaiting）。
// 只收 tasks 與 now，沒有函式 prop，沒有按鈕；「處理」是連到詳細頁的連結。
// 標題與說明是別人寫的，一律當文字節點放。
export function WaitingList({
  tasks,
  now,
  relations,
}: {
  tasks: Task[];
  now: string;
  relations?: RelationsState | undefined;
}): ReactNode {
  const ctx = useHandlingCtx(tasks);
  const list = waitingTasks(tasks);
  const held = useHeld(tasks);
  // 送出成功的整張拿掉，不等讀回新資料。
  const visible = list.filter((t) => !isClearedCard(t, held));
  const groups = groupWaiting(visible, ctx, held);
  // 畫得出來但不算進筆數：已送出的灰卡，與合併佇列還沒定的。
  const uncounted = (t: Task): boolean => isSentCard(t, held) || isQueueChecking(t);
  const shownCount = visible.filter((t) => !uncounted(t)).length;
  const sub = useSubtaskContext();
  // 升級停下來的卡片不是任務：放在分段之上，不算進筆數。
  const scaffold = useScaffoldWatch();
  useReadyWhen("scaffold-card", scaffold.settled);
  const upgrade = scaffold.view?.card ?? null;
  const card =(t: Task, handling: (typeof SECTIONS)[number]["handling"]): ReactNode => {
    const place = t.place!;
    const view = subtaskView(t, sub.index, sub.relations);
    // 外迴圈任務的卡照原稿只有三行：框名、主句、動作句。沒有等級提示、畫面標記與關係。
    const outer = t.outer === undefined ? null : outerWords(t.outer);
    const rel = outer === null ? relationLine(t, relations, tasks) : null;
    const level = t.severity.level;
    const levelName = level === null ? "還沒分級" : SEVERITY[level].name;
    const off = isSentCard(t, held);
    // 合併佇列還沒定：標記取代「要廠主做什麼」那一句。
    const checking = !off && isQueueChecking(t);
    const Root = off ? "div" : "a";
    const rootProps = off
      ? { "aria-disabled": true as const, "data-sent": "" }
      : { href: taskHref(t) };
    const tip = view.of === null ? levelName : `${levelName}\n${view.full}\n${ofNote(view.of)}`;
    return (
      <Root
        key={t.number}
        data-card=""
        {...rootProps}
        data-handling-of={handling}
        // 左邊那一條照原稿是黃色實線，不是「還沒分級」的虛線。
        className={`waiting-card waiting-card-${handling} ${BAR[outer === null ? (level ?? "unrated") : "notice"]}${off ? " waiting-card-sent" : ""}${checking ? ` ${CHECKING_CARD}` : ""}`}
        title={outer === null ? tip : undefined}
      >
        <div className="waiting-card-head">
          <Icon of={CardBoxIcon[place.box]} />
          <span className="waiting-box">{place.box}</span>
          <span className="task-no">#{t.number}</span>
          {view.of === null ? null : <OfParent of={view.of} link={false} />}
          {off ? <span className="waiting-sent-tag">已送出</span> : <AgeBadge now={now} since={place.since} />}
        </div>
        <div className="title-row">
          <p className="waiting-title" title={outer?.main ?? view.shown}>{outer?.main ?? view.shown}</p>
          {off || outer !== null ? null : <UiTag task={t} />}
        </div>
        {checking ? <QueueCheckChip /> : null}
        {off || checking || handling === "parked" ? null : (
          <p className="waiting-what">
            {outer === null ? <TaskHandlingNote task={t} handling={handling} /> : <HandlingNote handling={handling} what={outer.action} />}
          </p>
        )}
        {off || outer !== null ? null : (
          <div className="waiting-foot">
            {rel === null ? (
              <span className="waiting-rel" role="status" aria-label="讀取中">
                <Skel shape="pill" w={72} h={12} />
              </span>
            ) : (
              <span className="waiting-rel">{rel}</span>
            )}
          </div>
        )}
      </Root>
    );
  };
  return (
    <section aria-label="待決定" className="waiting-col">
      <div className="waiting-scroll">
      <Heading title="待決定任務" sub={`${shownCount} 筆`} help="待決定任務" />
      {upgrade === null ? null : <ScaffoldWaitingCard card={upgrade} />}
      {visible.length === 0 && upgrade === null ? <Text className="waiting-empty" fz={13} c="dimmed">沒有任務待決定</Text> : null}
      {visible.length === 0 ? null :<HandlingTabs groups={groups} label="待決定" render={card} muted={uncounted} />}
      </div>
    </section>
  );
}
