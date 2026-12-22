import { Text as MText } from "@mantine/core";
import type { ReactNode } from "react";
import type { Task } from "../../../shared/model.ts";
import { roundsOf } from "../../../shared/rounds.ts";
import { AnnotatableText } from "../../article-annotate/AnnotatableText.tsx";
import { annotateOf, verifyDoc, verifyScope } from "../../article-annotate/gateDoc.ts";
import { Text } from "../../Text.tsx";
import { useIsMobile } from "../../useIsMobile.ts";
import { formatTime } from "../../time.ts";
import { PrLine } from "../PrLine.tsx";
import { ResultFold, type ResultItem } from "../ResultFold.tsx";
import type { RunShare } from "../run/RunRail.tsx";
import { StationRunningLog } from "./StationRunningLog.tsx";
import { stationRunning } from "./stationRunning.ts";
import { VerifyThumbs } from "./VerifyThumbs.tsx";

// 驗證站：每個 PR 一行（編號、驗證的版本、看 diff），縮圖列在證據全文上面，以前的驗證收合。
// 證據檔只有最新一輪還在磁碟上：舊輪不請求，寫「檔案沒有留下來」。
// （specs/task-middle-column/design.md 6.7）
export function Verify({ task, repo, share = null }: { task: Task; repo: string; share?: RunShare | null }): ReactNode {
  const mobile = useIsMobile();
  const running = stationRunning(task, "verify");
  const empty = !running && task.pulls.length === 0;
  return (
    <>
    {running ? <StationRunningLog share={share} /> : null}
    {empty ? <MText data-part="station-empty">還沒有東西可看</MText> : null}
    <section data-block="evidence" aria-label="證據">
      {task.pulls.map((p) => {
        const rounds = roundsOf(p);
        const newest = rounds[0];
        const items: ResultItem[] = rounds.map((r, i) => ({
          key: `${r.commit}-${i}`,
          summary: r.evidence === null ? r.commit.slice(0, 7) : `${r.commit.slice(0, 7)} · ${formatTime(r.evidence.at)}`,
          body: (
            <>
              {i === 0 ? (
                <VerifyThumbs number={p.number} annotate={annotateOf(task)} />
              ) : (
                <MText className="evidence-files evidence-missing" c="dimmed">檔案沒有留下來</MText>
              )}
              {r.evidence === null ? (
                <MText className="round-none">沒有紀錄</MText>
              ) : i === 0 ? (
                // 最新一輪的證據全文可標註；以前的輪次只讀
                <AnnotatableText
                  doc={verifyDoc(p.number)}
                  markdown={r.evidence.body}
                  scope={verifyScope(task.number)}
                  textProps={{ pull: p.number, shortPaths: true }}
                  mobile={mobile}
                />
              ) : (
                <Text pull={p.number} shortPaths>{r.evidence.body}</Text>
              )}
            </>
          ),
        }));
        return (
          <div key={p.number} className="verify-pull" data-pull={p.number}>
            <PrLine pull={p.number} {...(newest === undefined ? {} : { version: newest.commit })} repo={repo} showDiff />
            {rounds.length === 0 ? <MText className="round-none">沒有紀錄</MText> : <ResultFold items={items} />}
          </div>
        );
      })}
    </section>
    </>
  );
}
