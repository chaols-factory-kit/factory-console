import { Card, Text as MText } from "@mantine/core";
import type { ReactNode } from "react";
import type { Task } from "../../shared/model.ts";
import { Heading } from "../heading/Heading.tsx";
import { formatDuration, formatTokens, Missing } from "../line/TraceCard.tsx";
import { waitingOn } from "../../shared/waiting-on.ts";
import { shownState } from "../map/cardState.ts";
import type { RelationsState } from "../relations/useRelations.ts";
import { stateText } from "../state/StateIcon.tsx";
import { traceTotals } from "./summary.ts";

// 側欄最上面的「這筆任務」。合計每次畫都重算，不存。
export function TaskSummary({
  task,
  tasks = [],
  relations,
}: {
  task: Task;
  tasks?: Task[];
  relations?: RelationsState | undefined;
}): ReactNode {
  const place = task.place;
  const view =
    task.state === "open" && place?.state === "queued" ? waitingOn(task, relations ?? { phase: "loading" }, tasks) : undefined;
  const shown = shownState(task, view);
  const totals = traceTotals(task.line.stations);
  return (
    <section data-block="summary" aria-label="摘要">
      <Heading title="摘要" sub="所在的站、類型與合計" help="摘要" />
      <Card withBorder className="task-summary">
        <MText data-field="place">
          所在：{place === null || shown === null ? "已關掉" : `${place.box} · ${stateText(shown)}`}
        </MText>
        <MText data-field="kind">類型：{task.kind_labels.length === 0 ? "沒有" : task.kind_labels.join("、")}</MText>
        {totals === null ? (
          <MText data-field="totals">沒有動作紀錄</MText>
        ) : (
          <>
            <MText data-field="rounds">輪數：{totals.rounds} 輪</MText>
            <MText data-field="tokens">
              token：{formatTokens(totals.tokens)}
              <Missing n={totals.tokens_missing} />
            </MText>
            <MText data-field="duration">
              時間：{formatDuration(totals.duration_ms)}
              <Missing n={totals.duration_missing} />
            </MText>
          </>
        )}
      </Card>
    </section>
  );
}
