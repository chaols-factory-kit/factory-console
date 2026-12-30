import { List } from "@mantine/core";
import { useRef } from "react";
import { SHOWCASE } from "../showcase/flag.ts";
import type { Crumb, NavKey } from "./navModel.ts";
import { useSlideIndicator } from "./useSlideIndicator.ts";

// 電腦版主導覽五格，展示版不收「外迴圈」所以四格。待決定的任務在產線頁的右欄與圖上，主導覽不放。
export function MainNav({ current }: { current: NavKey | null }) {
  const items: { key: NavKey; label: string; href: string }[] = [
    { key: "home", label: "產線", href: "#/" },
    { key: "done", label: "已完成", href: "#/done" },
    { key: "specs", label: "更新日誌", href: "#/update-log" },
    { key: "outer", label: "外迴圈", href: "#/outer-loop-log" },
    { key: "usage", label: "用量", href: "#/usage" },
  ];
  const shown = SHOWCASE ? items.filter((i) => i.key !== "outer") : items;
  const ref = useRef<HTMLElement>(null);
  const ind = useSlideIndicator(ref, current, "");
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
      {shown.map((i) => (
        <a
          key={i.key}
          href={i.href}
          className={i.key === current ? "main-nav-item current" : "main-nav-item"}
          aria-current={i.key === current ? "page" : undefined}
        >
          <span className="nav-label">{i.label}</span>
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
