import { Text as MText } from "@mantine/core";
import type { ReactNode } from "react";
import type { Task } from "../../../shared/model.ts";
import { roundsOf } from "../../../shared/rounds.ts";
import { Text } from "../../Text.tsx";
import { formatTime } from "../../time.ts";
import { Ask } from "../Ask.tsx";
import { Decided } from "../Who.tsx";
import { decisionsFor } from "./rounds.ts";

// 審查站：每個 PR 每一輪的風險說明。現在要決定的那一輪展開，舊輪收合並唯讀，寫誰決定的。
// 找不到當時那一版寫「沒有紀錄」，不拿別一輪頂替。
export function Review({ task, waiting, login, repo }: { task: Task; waiting: boolean; login: string; repo: string }): ReactNode {
  const decisions = decisionsFor(task, "review");
  // 難撤銷 × 大範圍：要逐行讀 diff。連到編號最新的 PR；沒有 PR 只寫字。其他格與標籤矛盾（level 是 null）都不畫。
  const latest = task.pulls.reduce<number | null>((m, p) => (m === null || p.number > m ? p.number : m), null);
  return (
    <>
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
      {waiting ? <Ask task={task} /> : null}
      <section data-block="risk-note" aria-label="風險說明">
        {task.pulls.length === 0 ? <MText>沒有 PR</MText> : null}
        {task.pulls.map((p) => {
          const rounds = roundsOf(p);
          const live = waiting && p.state === "open";
          return (
            <div key={p.number} className="review-pull" data-pull={p.number}>
              <MText fw={600} size="sm">{`PR #${p.number}`}</MText>
              {rounds.length === 0 ? <MText className="round-none">沒有紀錄</MText> : null}
              {rounds.map((r, i) => {
                const current = live && i === 0;
                const decision = decisions[live ? i - 1 : i];
                return (
                  <details key={`${r.commit}-${i}`} className="round" data-round={current ? "current" : "decided"} open={current}>
                    <summary>{current ? `現在這一輪 · commit ${r.commit}` : `舊的一輪 · commit ${r.commit}`}</summary>
                    {r.risk_note === null ? (
                      <MText className="round-none">沒有紀錄</MText>
                    ) : (
                      <>
                        <MText size="sm" c="dimmed">{formatTime(r.risk_note.at)}</MText>
                        <Text pull={p.number}>{r.risk_note.body}</Text>
                      </>
                    )}
                    {current ? null : <Decided decision={decision} login={login} />}
                  </details>
                );
              })}
            </div>
          );
        })}
      </section>
    </>
  );
}
