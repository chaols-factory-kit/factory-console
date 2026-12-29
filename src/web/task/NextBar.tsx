import { Button } from "@mantine/core";
import { useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type MouseEvent, type ReactNode } from "react";
import type { Task } from "../../shared/model.ts";
import { pickNext } from "../../shared/nextDecision.ts";
import { closeBar, noteBarFlow, noteBarPlaced, useBar, useSentDecisions, type Pressed, type Sent } from "../actions/sentDecision.ts";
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
// anchor：一筆任務有好幾排按鈕時的位置名。按的不是這一排，這一排照原樣畫按鈕（specs/next-decision-all-sends/design.md 的 A）。
export function NextBar({
  task,
  anchor = "main",
  flow = false,
  show = true,
  children,
}: {
  task: Pick<Task, "number">;
  anchor?: string;
  flow?: boolean;
  show?: boolean;
  children: ReactNode;
}): ReactNode {
  const sent = useSentDecisions();
  const mine = useBar(task.number);
  const open = mine !== null && mine.barOpen && mine.anchor === anchor ? mine : null;
  const n = task.number;
  useLayoutEffect(() => (show ? registerBar(barKey(n, anchor)) : undefined), [n, anchor, show]);
  const drawn = open !== null && show;
  // open 是相依項：同一排又按一次是一筆新的紀錄，要再記一次。
  useLayoutEffect(() => {
    if (drawn) noteBarFlow(n, flow);
  }, [drawn, open, n, flow]);
  const bar = drawn ? <OpenBar mine={open} sent={sent} flow={flow} /> : null;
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

// 哪幾筆的哪個位置現在有 NextBar 掛著。按鈕列所在的那一站在成功重讀之後可能已經不是等你決定的站，
// 按鈕列整個被卸掉，條要跟著留著：那個位置沒有人掛著的時候由同一區的 NextBarOrphan 接手。
const live = new Map<string, number>();
const liveListeners = new Set<() => void>();
const barKey = (task: number, anchor: string): string => `${task} ${anchor}`;
function registerBar(key: string): () => void {
  live.set(key, (live.get(key) ?? 0) + 1);
  for (const l of liveListeners) l();
  return () => {
    const left = (live.get(key) ?? 1) - 1;
    if (left <= 0) live.delete(key);
    else live.set(key, left);
    for (const l of liveListeners) l();
  };
}
function subscribeLive(l: () => void): () => void {
  liveListeners.add(l);
  return () => liveListeners.delete(l);
}

const zoneOf = (anchor: string): "main" | "rail" => (anchor.startsWith("rail:") ? "rail" : "main");

// main 放在任務頁中欄最後面（手機放在決定頁最後面），rail 放在右欄最上面。按的那一排還掛著就什麼都不畫；
// 那一排被卸掉了，那一條照樣畫在同一區。flow 沒給就照最後一次畫它的那一排，不知道就貼底：
// 長內容成功重讀後那一排整個卸掉，不貼底的話那一條會掉到畫面外。
export function NextBarOrphan({
  task,
  zone = "main",
  flow,
}: {
  task: Pick<Task, "number">;
  zone?: "main" | "rail";
  flow?: boolean;
}): ReactNode {
  const sent = useSentDecisions();
  const mine = useBar(task.number);
  const hosted = useSyncExternalStore(
    subscribeLive,
    () => mine !== null && (live.get(barKey(task.number, mine.anchor)) ?? 0) > 0,
    () => false,
  );
  const wanted = !hosted && mine !== null && mine.barOpen && zoneOf(mine.anchor) === zone;
  // 按下去那一次重畫，按的那一排才剛登記，這裡畫的時候還看不到它。等它登記完（它的 layout effect 排在前面）
  // 才接手：不然接手的這一條會先出現一下，它帶的底部留白讓那一排量到的位置比實際高（#3177 退回）。
  const [take, setTake] = useState(false);
  useLayoutEffect(() => {
    setTake(wanted && (live.get(barKey(task.number, mine.anchor)) ?? 0) === 0);
  });
  if (!wanted || !take) return null;
  return <OpenBar mine={mine} sent={sent} flow={flow ?? mine.flow ?? false} />;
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

// 清單還不能挑下一筆時寫的字。
const NOT_READY_TEXT = { loading: "正在找下一筆", failed: "讀不到下一筆" } as const;

// 成功後結果字變長會多一行，那一條長高這麼多以內（390 寬預覽量到 33）。長在原地的往下長，貼底的往上長。
const ROW_GROWTH = 36;

// 那一條有沒有掉出看得到的範圍：超出分頁列上緣（含結果字多出的那一行），或躲到頂端那一列後面。
function offScreen(el: HTMLElement): boolean {
  const box = el.getBoundingClientRect();
  const top = document.querySelector(".m-header")?.getBoundingClientRect().bottom ?? 0;
  const bottom = document.querySelector(".m-tabs")?.getBoundingClientRect().top ?? window.innerHeight;
  return box.top < top || box.bottom + ROW_GROWTH > bottom;
}

// 「決定下一筆」有沒有蓋到剛按的那顆。slack 是它之後還可能往上移多少：
// 一開始就算進去，廠主看到兩顆之後不再換邊。
function covers(go: Element | null, pressed: Pressed | undefined, slack: number): boolean {
  if (go === null || pressed === undefined) return false;
  const box = go.getBoundingClientRect();
  return box.left < pressed.right && box.right > pressed.left && box.top - slack < pressed.bottom && box.bottom > pressed.top;
}

function OpenBar({ mine, sent, flow }: { mine: Sent; sent: ReadonlyMap<number, Sent>; flow: boolean }): ReactNode {
  const { queue, ctx, status } = useDecisionQueue();
  // 手機的任務頁只讀，下一筆直接開手機的決定頁。
  const mobile = useIsMobile();
  // 手機上兩顆按鈕第一次出現時量一次，決定貼不貼底、誰在左誰在右，之後不再改（#3177 退回）。
  // 長在原地的那一條掉出畫面就改貼底，不用捲就看得到、按得到（specs/next-decision-all-sends/design.md 的 F）。
  // 「決定下一筆」也不能蓋到剛按的那顆（next-decision 2.6）：長在原地的蓋到就改貼底，貼底的蓋到就兩顆左右對調。
  const bar = useRef<HTMLDivElement>(null);
  const [fixed, setFixed] = useState(false);
  const [swap, setSwap] = useState(false);
  const placed = mine.placed;
  // 接手的那一條給 flow={false}：原本那一排已經不在，只能貼底，左右照記的。
  const inline = flow && (placed?.inline ?? !fixed);
  const goRight = placed?.goRight ?? (inline || swap);
  useLayoutEffect(() => {
    const el = bar.current;
    if (!mobile || el === null) return;
    const go = el.querySelector(".next-bar-go");
    if (inline) {
      if (placed === undefined && (offScreen(el) || covers(go, mine.pressed, 0))) {
        setFixed(true);
        return;
      }
    } else if ((placed?.goRight ?? null) === null && !swap && covers(go, mine.pressed, ROW_GROWTH)) {
      setSwap(true);
      return;
    }
    // 清單還沒讀到時只有「留在這裡」，兩顆出現才算。
    if (status !== "loading") noteBarPlaced(mine.task, { inline, goRight: go === null ? null : inline || swap });
  });
  // 「決定下一筆」第一次畫出來的那一刻。GO_GUARD_MS 內的點擊不算。清單讀完才畫得出它，不一定是條掛上的時候。
  const shownAt = useRef<number | null>(null);
  if (status === "ready") shownAt.current ??= Date.now();
  // 已送出的與還沒放手的都不算下一筆（請求還沒回來、GitHub 的資料還沒更新）。
  const skip = useMemo(() => new Set(sent.keys()), [sent]);
  const { next, remaining } = useMemo(
    () => (ctx === null ? { next: null, remaining: 0 } : pickNext(queue, ctx, skip)),
    [queue, ctx, skip],
  );
  const go = (e: MouseEvent): void => {
    if (Date.now() - (shownAt.current ?? Date.now()) < GO_GUARD_MS) e.preventDefault();
    // 手機整頁是 window 在捲：不回頁首的話，下一筆從中段開始看。
    else if (mobile) window.scrollTo(0, 0);
  };
  const stay = (
    <Button type="button" variant="subtle" color="gray" className="next-bar-stay" onClick={() => closeBar(mine.task)}>
      留在這裡
    </Button>
  );
  return (
    <div ref={bar} className="next-bar" data-block="next-bar" data-phase={mine.phase} {...(inline ? { "data-flow": "true" } : {})} {...(!inline && goRight ? { "data-swap": "true" } : {})} role="status">
      <span className="next-bar-done">
        <Done size={16} aria-hidden />
        {resultText(mine)}
      </span>
      {status !== "ready" ? (
        <>
          <span className="next-bar-last">{NOT_READY_TEXT[status]}</span>
          <div className="next-bar-btns">{stay}</div>
        </>
      ) : next === null ? (
        <span className="next-bar-last">都決定完了</span>
      ) : (
        <>
          <NextInfo next={next} remaining={remaining} />
          <div className="next-bar-btns">
            <Button component="a" href={mobile ? mobileNextHref(next) : taskStationHref(next.number)} onClick={go} className="next-bar-go">
              決定下一筆
            </Button>
            {stay}
          </div>
        </>
      )}
    </div>
  );
}
