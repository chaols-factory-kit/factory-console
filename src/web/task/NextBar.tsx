import { Button } from "@mantine/core";
import { useLayoutEffect, useMemo, useRef, useSyncExternalStore, type MouseEvent, type ReactNode } from "react";
import type { Task } from "../../shared/model.ts";
import { pickNext } from "../../shared/nextDecision.ts";
import { closeBar, useBar, useSentDecisions, type Sent } from "../actions/sentDecision.ts";
import { Done } from "../icons/index.ts";
import { mobileNextHref } from "../mobile/nextHref.ts";
import { useSubtask } from "../relations/SubtaskContext.tsx";
import { useIsMobile } from "../useIsMobile.ts";
import { useDecisionQueue } from "./DecisionQueueContext.tsx";
import { taskStationHref } from "./stationHref.ts";

// 「決定下一筆」掛上後這麼久不吃點擊，免得連按兩下「核准」就跳走。
export const GO_GUARD_MS = 500;

// 決定一送出，按鈕列原地換成這一條：結果字、下一筆、「決定下一筆」、「留在這裡」。
// 沒有那一筆的記錄、或條已經收掉，就畫原本的按鈕列。設計見 specs/next-decision/design.md 的 C。
// 原本的按鈕列在條開著的時候只是藏起來，不卸掉：「留在這裡」之後還沒有結果時，它的送出中狀態要還在，
// 不然按鈕會回到可以再按。flow：原本的按鈕列不貼底、跟在題目後面，這一條也一樣。
// show：同一頁有兩處按鈕（手機的審查與驗證：上面的決定、下面的退回）時，只有按下去那一處畫條，
// 另一處只把按鈕藏起來。
export function NextBar({
  task,
  flow = false,
  show = true,
  children,
}: {
  task: Pick<Task, "number">;
  flow?: boolean;
  show?: boolean;
  children: ReactNode;
}): ReactNode {
  const sent = useSentDecisions();
  const mine = useBar(task.number);
  const open = mine !== null && mine.barOpen ? mine : null;
  const n = task.number;
  useLayoutEffect(() => (show ? registerBar(n) : undefined), [n, show]);
  const bar = open === null || !show ? null : <OpenBar mine={open} sent={sent} flow={flow} />;
  // 沒有按鈕列可藏（核准列在重讀之後已經不是待核准）：只剩條，沒有的話什麼都不畫。
  if (children === null) return bar;
  return (
    <>
      {bar}
      <div className="next-bar-slot" hidden={open !== null}>
        {children}
      </div>
    </>
  );
}

// 哪幾筆現在有 NextBar 掛著。按鈕列所在的那一站在成功重讀之後可能已經不是等你決定的站，
// 按鈕列整個被卸掉，條要跟著留著：沒有人掛著的時候由 NextBarOrphan 接手。
const live = new Map<number, number>();
const liveListeners = new Set<() => void>();
function registerBar(n: number): () => void {
  live.set(n, (live.get(n) ?? 0) + 1);
  for (const l of liveListeners) l();
  return () => {
    const left = (live.get(n) ?? 1) - 1;
    if (left <= 0) live.delete(n);
    else live.set(n, left);
    for (const l of liveListeners) l();
  };
}
function subscribeLive(l: () => void): () => void {
  liveListeners.add(l);
  return () => liveListeners.delete(l);
}

// 放在任務頁中欄最後面（手機放在決定頁最後面）。按鈕列還掛著就什麼都不畫；
// 按鈕列被卸掉了，那一條照樣畫在這裡。
export function NextBarOrphan({ task, flow = true }: { task: Pick<Task, "number">; flow?: boolean }): ReactNode {
  const sent = useSentDecisions();
  const hosted = useSyncExternalStore(
    subscribeLive,
    () => (live.get(task.number) ?? 0) > 0,
    () => false,
  );
  const mine = useBar(task.number);
  if (hosted || mine === null || !mine.barOpen) return null;
  return <OpenBar mine={mine} sent={sent} flow={flow} />;
}

function resultText(s: Sent): string {
  return s.phase === "ok" ? (s.doneLabel ?? "已完成") : "已送出";
}

function NextInfo({ next, remaining }: { next: Task; remaining: number }): ReactNode {
  const view = useSubtask(next);
  const box = next.place?.box ?? null;
  return (
    <div className="next-bar-info">
      <b>{`#${next.number} ${view.shown}`}</b>
      <span>{`${box === null ? "" : `${box}，`}還有 ${remaining} 筆等你決定`}</span>
    </div>
  );
}

function OpenBar({ mine, sent, flow }: { mine: Sent; sent: ReadonlyMap<number, Sent>; flow: boolean }): ReactNode {
  const { queue, ctx } = useDecisionQueue();
  // 手機的任務頁只讀，下一筆直接開手機的決定頁。
  const mobile = useIsMobile();
  // 條掛上的那一刻。GO_GUARD_MS 內的點擊不算。
  const mountedAt = useRef(Date.now());
  // 已送出的與還沒放手的都不算下一筆（請求還沒回來、GitHub 的資料還沒更新）。
  const skip = useMemo(() => new Set(sent.keys()), [sent]);
  const { next, remaining } = useMemo(
    () => (ctx === null ? { next: null, remaining: 0 } : pickNext(queue, ctx, skip)),
    [queue, ctx, skip],
  );
  const go = (e: MouseEvent): void => {
    if (Date.now() - mountedAt.current < GO_GUARD_MS) e.preventDefault();
    // 手機整頁是 window 在捲：不回頁首的話，下一筆從中段開始看。
    else if (mobile) window.scrollTo(0, 0);
  };
  return (
    <div className="next-bar" data-block="next-bar" data-phase={mine.phase} {...(flow ? { "data-flow": "true" } : {})} role="status">
      <span className="next-bar-done">
        <Done size={16} aria-hidden />
        {resultText(mine)}
      </span>
      {next === null ? (
        <span className="next-bar-last">都決定完了</span>
      ) : (
        <>
          <NextInfo next={next} remaining={remaining} />
          <div className="next-bar-btns">
            <Button component="a" href={mobile ? mobileNextHref(next) : taskStationHref(next.number)} onClick={go} className="next-bar-go">
              決定下一筆
            </Button>
            <Button type="button" variant="subtle" color="gray" className="next-bar-stay" onClick={() => closeBar(mine.task)}>
              留在這裡
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
