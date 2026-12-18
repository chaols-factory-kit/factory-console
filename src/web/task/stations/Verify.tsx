import { Text as MText } from "@mantine/core";
import type { ReactNode } from "react";
import type { Task } from "../../../shared/model.ts";
import { roundsOf } from "../../../shared/rounds.ts";
import { EvidenceFiles } from "../../line/EvidenceFiles.tsx";
import { Text } from "../../Text.tsx";
import { formatTime } from "../../time.ts";
import { Ask } from "../Ask.tsx";
import { Decided } from "../Who.tsx";
import { decisionsFor } from "./rounds.ts";

// 驗證站：每個 PR 每一輪的證據。現在要決定的那一輪展開，舊輪收合並唯讀。
// 證據檔只有最新一輪還在磁碟上：舊輪不請求，寫「檔案沒有留下來」。
export function Verify({ task, waiting, login }: { task: Task; waiting: boolean; login: string }): ReactNode {
  const decisions = decisionsFor(task, "verify");
  return (
    <>
      {waiting ? <Ask task={task} /> : null}
      <section data-block="evidence" aria-label="證據">
        {task.pulls.length === 0 ? <MText>沒有 PR</MText> : null}
        {task.pulls.map((p) => {
          const rounds = roundsOf(p);
          const live = waiting && p.state === "open";
          return (
            <div key={p.number} className="verify-pull" data-pull={p.number}>
              <MText fw={600} size="sm">{`PR #${p.number}`}</MText>
              {rounds.length === 0 ? <MText className="round-none">沒有紀錄</MText> : null}
              {rounds.map((r, i) => {
                const current = live && i === 0;
                const decision = decisions[live ? i - 1 : i];
                return (
                  <details key={`${r.commit}-${i}`} className="round" data-round={current ? "current" : "decided"} open={current}>
                    <summary>
                      {current ? `現在這一輪 · commit ${r.commit}` : `舊的一輪 · commit ${r.commit}`}
                      {r.evidence === null ? "" : r.evidence_valid ? "（算數）" : "（不算數）"}
                    </summary>
                    {i === 0 ? (
                      <EvidenceFiles number={p.number} />
                    ) : (
                      <MText className="evidence-files evidence-missing" c="dimmed">檔案沒有留下來</MText>
                    )}
                    {r.evidence === null ? (
                      <MText className="round-none">沒有紀錄</MText>
                    ) : (
                      <>
                        <MText size="sm" c="dimmed">{formatTime(r.evidence.at)}</MText>
                        <Text pull={p.number} shortPaths>{r.evidence.body}</Text>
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
