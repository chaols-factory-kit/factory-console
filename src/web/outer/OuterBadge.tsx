// 頁首的外迴圈 icon。specs/outer-loop-entry/design.md 第 6 節 B，原稿 docs/design/outer-loop-entry/。
import { Tooltip } from "@mantine/core";
import type { ReactNode } from "react";
import type { OuterBadge as BadgeData } from "../../shared/outer-loop.ts";
import { InfinityMark } from "../icons/InfinityMark.tsx";
import { outerHref } from "../map/taskHref.ts";
import classes from "./OuterBadge.module.css";
import { useOuterStatusContext } from "./OuterStatusContext.tsx";

const UNREADABLE: BadgeData = { tone: "error", mark: "!", text: "讀不到外迴圈的狀態" };

// 沒有東西要畫時回 null，外層不留空格子。
export function OuterBadge({ mobile }: { mobile: boolean }): ReactNode {
  const { status } = useOuterStatusContext();
  const badge = status === null ? null : status.ok ? status.badge : UNREADABLE;
  if (badge === null) return null;
  const link = (
    <a
      className={classes.link}
      href={outerHref(mobile)}
      aria-label={badge.text}
      data-outer-badge="true"
      data-tone={badge.tone}
      {...(mobile ? { "data-mobile": "true" } : {})}
    >
      <span className={classes.circle}>
        <InfinityMark running={badge.tone === "station"} />
        {badge.mark === null ? null : (
          <span className={classes.mark} data-part="mark" aria-hidden="true">
            {badge.mark}
          </span>
        )}
      </span>
    </a>
  );
  if (mobile) return link;
  return (
    <Tooltip label={badge.text} events={{ hover: true, focus: true, touch: false }}>
      {link}
    </Tooltip>
  );
}
