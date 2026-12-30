import { UnstyledButton } from "@mantine/core";
import type { ReactNode } from "react";
import type { StationKey } from "../../shared/task-stations.ts";
import type { FollowMode } from "./useFollow.ts";
import { stepLabel } from "./StepRail.tsx";

// stepper 最下面的跟隨按鈕。兩段字都在 DOM 裡，移上去換字由 CSS 的 :hover 切，不用 JS state。
export function FollowButton({
  mode,
  newsStation,
  onFollow,
}: {
  mode: FollowMode;
  newsStation: StationKey | "subtasks" | null;
  onFollow: () => void;
}): ReactNode {
  if (mode === "none") return null;
  const on = mode === "on";
  return (
    <div className="follow">
      <UnstyledButton
        type="button"
        className="follow-btn"
        data-part="follow"
        data-f={mode}
        aria-disabled={on ? true : undefined}
        onClick={on ? undefined : onFollow}
      >
        {on ? (
          <>
            <span className="follow-ic" aria-hidden="true">
              <span className="follow-pulse" />
            </span>
            <span>跟隨中</span>
          </>
        ) : (
          <>
            <span className="follow-ic" aria-hidden="true">
              {mode === "news" ? "●" : "‖"}
            </span>
            <span className="follow-def">
              {mode === "news" && newsStation !== null ? `有新進度：${stepLabel(newsStation)}` : "已暫停跟隨"}
            </span>
            <span className="follow-hov">回到正在進行的站</span>
          </>
        )}
      </UnstyledButton>
    </div>
  );
}
