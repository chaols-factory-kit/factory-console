import { UnstyledButton } from "@mantine/core";
import { type ReactNode, useEffect, useState } from "react";
import type { Task } from "../../shared/model.ts";
import { Icon } from "../icons/Icon.tsx";
import { Close } from "../icons/index.ts";
import type { RelationsState } from "../relations/useRelations.ts";
import { useBackCloses } from "../overlayHistory.ts";
import { useIsMobile } from "../useIsMobile.ts";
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

// 固定在右側、全高的抽屜，沒有遮罩，不鎖住底下那一頁。stack 空就整個不在 DOM 裡。
export function TaskLinkDrawer(props: DataProps): ReactNode {
  const drawer = useTaskDrawer();
  if (drawer === null || drawer.current === null) return null;
  return <Shell {...props} current={drawer.current} />;
}

function Shell({ current, ...data }: DataProps & { current: number }): ReactNode {
  const drawer = useTaskDrawer();
  const mobile = useIsMobile();
  // 滑入：掛上之後下一個影格才加 open。減少動態時直接就是 open（CSS 也會關掉 transition）。
  const [shown, setShown] = useState(() => typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => {
    if (shown) return;
    const id = requestAnimationFrame(() => setShown(true));
    return () => cancelAnimationFrame(id);
  }, [shown]);
  // Esc 只在抽屜開著時掛。
  const close = drawer?.close;
  useEffect(() => {
    if (close === undefined) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [close]);
  // 手機版：開的時候多記一筆歷史，返回鍵就是關抽屜。抽屜裡換內容不再記，所以按一次整個關掉。
  useBackCloses(true, () => close?.(), mobile);
  if (drawer === null) return null;
  const title = data.tasks.find((t) => t.number === current)?.title ?? `#${current}`;
  // 先換網址、再關：手機的返回鍵處理看到網址已換成別的紀錄就不退歷史。
  const openFull = (): void => {
    window.location.hash = `${mobile ? "#/m/task/" : "#/task/"}${current}`;
    drawer.close();
  };
  return (
    <aside role="dialog" aria-label={`任務 #${current}`} className={`${css.drawer}${mobile ? ` ${css.mobile}` : ""}${shown ? ` ${css.open}` : ""}`}>
      <div className={css.head}>
        <UnstyledButton type="button" className={css.btn} disabled={!drawer.canBack} onClick={drawer.back}>
          上一筆
        </UnstyledButton>
        <span className={css.no}>#{current}</span>
        <span className={css.title} title={title}>
          {title}
        </span>
        <UnstyledButton type="button" className={css.btn} onClick={openFull}>
          開整頁
        </UnstyledButton>
        <UnstyledButton type="button" className={css.btn} aria-label="關閉" onClick={drawer.close}>
          <Icon of={Close} size={16} />
        </UnstyledButton>
      </div>
      <div className={css.anchor} data-part="drawer-anchor">
        <div className={css.body}>
          <DrawerTask key={current} number={current} {...data} />
        </div>
      </div>
    </aside>
  );
}
