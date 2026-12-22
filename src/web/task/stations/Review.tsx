import { Text as MText } from "@mantine/core";
import type { ReactNode } from "react";
import type { Task } from "../../../shared/model.ts";
import { roundsOf } from "../../../shared/rounds.ts";
import { AnnotatableText } from "../../article-annotate/AnnotatableText.tsx";
import { reviewDoc, reviewScope } from "../../article-annotate/gateDoc.ts";
import { Text } from "../../Text.tsx";
import { useIsMobile } from "../../useIsMobile.ts";
import { formatTime } from "../../time.ts";
import { PrLine } from "../PrLine.tsx";
import { ResultFold, type ResultItem } from "../ResultFold.tsx";
import type { RunShare } from "../run/RunRail.tsx";
import { StationRunningLog } from "./StationRunningLog.tsx";
import { stationRunning } from "./stationRunning.ts";

// 審查站：每個 PR 一行（編號、審查的版本、時間、看 diff），下面是風險說明全文，以前的審查收合。
// 找不到當時那一版寫「沒有紀錄」，不拿別一輪頂替。
// （specs/task-middle-column/design.md 6.6）
export function Review({ task, repo, share = null }: { task: Task; repo: string; share?: RunShare | null }): ReactNode {
  const mobile = useIsMobile();
  // 難撤銷 × 大範圍：要逐行讀 diff。連到編號最新的 PR；沒有 PR 只寫字。其他格與標籤矛盾（level 是 null）都不畫。
  const latest = task.pulls.reduce<number | null>((m, p) => (m === null || p.number > m ? p.number : m), null);
  const running = stationRunning(task, "review");
  const empty = !running && task.pulls.length === 0 && task.severity.level !== "major";
  return (
    <>
      {running ? <StationRunningLog share={share} /> : null}
      {empty ? <MText data-part="station-empty">還沒有東西可看</MText> : null}
      {task.severity.level === "major" ? (
        <section data-block="read-diff" aria-label="逐行讀 diff">
          <MText fw={600}>這一筆要逐行讀 diff</MText>
          {latest === null ? null : (
            <a href={`https://github.com/${repo}/pull/${latest}/files`} target="_blank" rel="noreferrer noopener">
              {`到 PR #${latest} 看檔案`}
            </a>
          )}
        </section>
      ) : null}
      <section data-block="risk-note" aria-label="風險說明">
        {task.pulls.map((p) => {
          const rounds = roundsOf(p);
          const newest = rounds[0];
          const items: ResultItem[] = rounds.map((r, i) => ({
            key: `${r.commit}-${i}`,
            summary: r.risk_note === null ? r.commit.slice(0, 7) : `${r.commit.slice(0, 7)} · ${formatTime(r.risk_note.at)}`,
            body:
              r.risk_note === null ? (
                <MText className="round-none">沒有紀錄</MText>
              ) : i === 0 ? (
                // 最新一輪的風險說明可標註；以前的輪次只讀
                <AnnotatableText
                  doc={reviewDoc(p.number)}
                  markdown={r.risk_note.body}
                  scope={reviewScope(task.number)}
                  textProps={{ pull: p.number }}
                  mobile={mobile}
                />
              ) : (
                <Text pull={p.number}>{r.risk_note.body}</Text>
              ),
          }));
          return (
            <div key={p.number} className="review-pull" data-pull={p.number}>
              <PrLine
                pull={p.number}
                {...(newest === undefined ? {} : { version: newest.commit })}
                {...(newest?.risk_note ? { at: newest.risk_note.at } : {})}
                repo={repo}
                showDiff
              />
              {rounds.length === 0 ? <MText className="round-none">沒有紀錄</MText> : <ResultFold items={items} />}
            </div>
          );
        })}
      </section>
    </>
  );
}
