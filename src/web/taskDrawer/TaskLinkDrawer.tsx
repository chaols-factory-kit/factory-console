import { UnstyledButton } from "@mantine/core";
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Task } from "../../shared/model.ts";
import { positionHref, positionSegment } from "../../shared/run-position.ts";
import { Icon } from "../icons/Icon.tsx";
import { Close, External } from "../icons/index.ts";
import type { RelationsState } from "../relations/useRelations.ts";
import { useBackCloses } from "../overlayHistory.ts";
import { PositionView } from "../task/position/PositionView.tsx";
import { useIsMobile } from "../useIsMobile.ts";
import { DrawerLog } from "./DrawerLog.tsx";
import { DrawerTask } from "./DrawerTask.tsx";
import css from "./TaskLinkDrawer.module.css";
import { useTaskDrawer } from "./TaskDrawerContext.tsx";

interface DataProps {
  tasks: Task[];
  relations: RelationsState;
  now: string;
  repo: string;
  pollAt: string | null;
  seedQuery: string;
  settled: boolean;
  // 「找不到」的重試。不傳就用整頁重讀。
  onReread?: () => void;
}

// 固定在右側、頁首下面（手機版蓋滿）的抽屜，沒有遮罩，不鎖住底下那一頁。stack 空就整個不在 DOM 裡。
export function TaskLinkDrawer(props: DataProps): ReactNode {
  const drawer = useTaskDrawer();
  if (drawer === null || drawer.current === null) return null;
  return <Shell {...props} current={drawer.current} />;
}

function Shell({ current, ...data }: DataProps & { current: number }): ReactNode {
  const drawer = useTaskDrawer();
  const mobile = useIsMobile();
  const at = drawer?.currentAt ?? null;
  const log = drawer?.currentLog ?? null;
  // 換一筆、換種類、換到一個位置、或離開定位畫面，內容從最上面開始：上一個畫面捲到一半的高度不帶過去。
  // 要排在定位畫面自己的捲動（useEffect）之前，所以用 useLayoutEffect。
  const body = useRef<HTMLDivElement>(null);
  const spot = `${current}/${log === null ? "task" : "log"}/${at === null ? "" : `${at.key}/${positionSegment(at.pos)}`}`;
  useLayoutEffect(() => {
    if (body.current !== null) body.current.scrollTop = 0;
  }, [spot]);
  // 滑入：掛上之後下一個影格才加 open。減少動態時直接就是 open（CSS 也會關掉 transition）。
  const [shown, setShown] = useState(() => typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => {
    if (shown) return;
    const id = requestAnimationFrame(() => setShown(true));
    return () => cancelAnimationFrame(id);
  }, [shown]);
  // 開著的記號：樣式照它把頁首升到抽屜上面。首頁站抽屜另一個記號，兩邊互不清掉。
  useLayoutEffect(() => {
    document.documentElement.setAttribute("data-side-drawer", "");
    return () => document.documentElement.removeAttribute("data-side-drawer");
  }, []);
  // Esc 只在抽屜開著時掛。
  const close = drawer?.close;
  // 看圖的視窗開著時按的 Esc 是給它的。它在 capture 階段就把自己關掉，之後查 DOM 可能查不到，
  // 所以在更早的 window capture 先記下這一個事件。
  const forViewer = useRef<KeyboardEvent | null>(null);
  useEffect(() => {
    const note = (e: KeyboardEvent): void => {
      if (e.key === "Escape" && document.querySelector(".ul-lb") !== null) forViewer.current = e;
    };
    window.addEventListener("keydown", note, true);
    return () => window.removeEventListener("keydown", note, true);
  }, []);
  useEffect(() => {
    if (close === undefined) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape" && e !== forViewer.current) close();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [close]);
  // 手機版：開的時候多記一筆歷史，返回鍵就是關抽屜。抽屜裡換內容不再記，所以按一次整個關掉。
  useBackCloses(true, () => close?.(), mobile);
  if (drawer === null) return null;
  const title = log !== null ? log.title : (data.tasks.find((t) => t.number === current)?.title ?? `#${current}`);
  const fullHref = log !== null ? log.href : at === null ? `${mobile ? "#/m/task/" : "#/task/"}${current}` : positionHref(current, at, mobile);
  return (
    <aside role="dialog" aria-label={`${log !== null ? "更新日誌" : "任務"} #${current}`} className={`${css.drawer}${mobile ? ` ${css.mobile}` : ""}${shown ? ` ${css.open}` : ""}`}>
      <div className={css.head}>
        <UnstyledButton type="button" className={`${css.btn} ${css.back}`} disabled={!drawer.canBack} onClick={drawer.back}>
          上一筆
        </UnstyledButton>
        {log !== null ? <span className={css.kind}>更新日誌</span> : null}
        <span className={css.no}>#{current}</span>
        <span className={css.title} title={title}>
          {title}
        </span>
        {/* 開新分頁：原本那一頁的網址與抽屜都不動。 */}
        <a className={`${css.btn} ${css.tool}`} href={fullHref} target="_blank" rel="noopener" aria-label="在新分頁開啟" title="在新分頁開啟">
          <Icon of={External} size={18} />
        </a>
        <UnstyledButton type="button" className={`${css.btn} ${css.tool}`} aria-label="關閉" onClick={drawer.close}>
          <Icon of={Close} size={18} />
        </UnstyledButton>
      </div>
      <div className={css.anchor} data-part="drawer-anchor">
        <div className={css.body} ref={body} data-drawer-scroll>
          {log !== null ? (
            <DrawerLog key={current} number={current} />
          ) : at === null ? (
            <DrawerTask key={current} number={current} {...data} />
          ) : (
            <PositionView key={current} number={current} at={at} />
          )}
        </div>
      </div>
    </aside>
  );
}
