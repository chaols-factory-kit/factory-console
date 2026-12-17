import { List } from "@mantine/core";
import { useRef } from "react";
import type { Task } from "../../shared/model.ts";
import { navCount, oldestWaiting } from "../decide/queue.ts";
import { waitingTasks } from "../map/PipelineMap.tsx";
import { useReviewGate } from "../state/useHandlingCtx.ts";
import type { Crumb, NavKey } from "./navModel.ts";
import { useSlideIndicator } from "./useSlideIndicator.ts";

// 主導覽六格。「待決定」連到等最久那一筆的任務頁（不帶站名）；沒有任務在等就連到 #/。
// 筆數用 waitingTasks 算，與圖和清單同一份；不用通知的計數。
export function MainNav({ current, tasks }: { current: NavKey | null; tasks: Task[] }) {
  const oldest = oldestWaiting(tasks, useReviewGate());
  const count = navCount(waitingTasks(tasks).length);
  const items: { key: NavKey; label: string; href: string }[] = [
    { key: "home", label: "產線", href: "#/" },
    { key: "decide", label: "待決定", href: oldest === null ? "#/" : `#/task/${oldest.number}` },
    { key: "done", label: "已完成", href: "#/done" },
    { key: "specs", label: "更新日誌", href: "#/update-log" },
    { key: "learn", label: "前情知識", href: "#/learn" },
    { key: "usage", label: "用量", href: "#/usage" },
  ];
  const ref = useRef<HTMLElement>(null);
  const ind = useSlideIndicator(ref, current, count === null ? "" : String(count));
  return (
    <nav aria-label="主導覽" className="main-nav" ref={ref} data-slide={ind.style === undefined ? undefined : "on"}>
      {ind.style === undefined ? null : (
        <span
          aria-hidden="true"
          className="nav-slide"
          style={ind.style}
          data-visible={ind.visible ? "true" : "false"}
          data-instant={ind.instant ? "" : undefined}
        />
      )}
      {items.map((i) => (
        <a
          key={i.key}
          href={i.href}
          className={i.key === current ? "main-nav-item current" : "main-nav-item"}
          aria-current={i.key === current ? "page" : undefined}
        >
          <span className="nav-label">{i.label}</span>
          {i.key === "decide" && count !== null ? <span className="nav-count">{count}</span> : null}
        </a>
      ))}
    </nav>
  );
}

export function Breadcrumb({ crumbs }: { crumbs: Crumb[] }) {
  if (crumbs.length === 0) return null;
  return (
    <nav aria-label="麵包屑">
      <List type="ordered" listStyleType="none" className="breadcrumb">
        {crumbs.map((c, i) => (
          <List.Item key={i}>{c.href === null ? c.label : <a href={c.href}>{c.label}</a>}</List.Item>
        ))}
      </List>
    </nav>
  );
}
