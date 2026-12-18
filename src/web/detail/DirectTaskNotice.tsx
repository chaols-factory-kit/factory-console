import { Button, Text as MText } from "@mantine/core";
import type { ReactNode } from "react";
import { Skel } from "../skeleton/Skel.tsx";
import { LoadingScreen } from "../load/LoadingScreen.tsx";
import { TASK_LOAD_KEYS } from "../load/pageNeeds.ts";
import type { DirectTask } from "./useDirectTask.ts";

// 直接開任務網址、單筆還沒讀完（或失敗、找不到）時，內容區畫的東西。呈現沿用 TaskPage 的 full 那三種。
export function DirectTaskNotice({ direct, number, raw }: { direct: DirectTask; number: number | null; raw: string }): ReactNode {
  if (direct.phase === "not-found") {
    return (
      <article className="decide" data-decide="not-found">
        <MText role="alert">{`找不到 #${number ?? raw}`}</MText>
      </article>
    );
  }
  if (direct.phase === "failed") {
    return (
      <article className="decide" data-decide="failed">
        <MText role="alert">{direct.reason}</MText>
        <Button type="button" variant="default" onClick={direct.retry}>重試</Button>
      </article>
    );
  }
  return (
    <article className="decide" data-decide="loading">
      {direct.load === null ? (
        <div role="status" aria-label="讀取中">
          <Skel shape="pill" w="40%" h="1.2em" />
          <Skel w="100%" h="4em" />
        </div>
      ) : (
        <LoadingScreen state={direct.load} only={TASK_LOAD_KEYS} />
      )}
    </article>
  );
}
