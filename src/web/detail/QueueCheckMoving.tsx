import { Text as MText } from "@mantine/core";
import type { ReactNode } from "react";
import type { Task } from "../../shared/model.ts";
import { Heading } from "../heading/Heading.tsx";
import { MovingNowView } from "./MovingNow.tsx";

// 合併佇列還沒定時的「現在誰在動」。讀到了（任務沒有 queue_check）什麼都不畫。
export function QueueCheckMoving({ task }: { task: Task }): ReactNode {
  const check = task.queue_check;
  if (check === undefined) return null;
  return (
    <section data-block="moving-now" aria-label="現在誰在動">
      <Heading title="現在誰在動" sub="這一筆現在是誰在做什麼" help="現在誰在動" />
      {check.status === "pending" ? (
        <MText>確認是否在合併中</MText>
      ) : (
        // now 只有「在動」那一種會用到。
        <MovingNowView moving={{ kind: "unreadable", reason: check.reason }} now="" />
      )}
    </section>
  );
}
