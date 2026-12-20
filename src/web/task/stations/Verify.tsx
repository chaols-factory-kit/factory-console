import { Text as MText } from "@mantine/core";
import type { ReactNode } from "react";
import type { Task } from "../../../shared/model.ts";
import { roundsOf } from "../../../shared/rounds.ts";
import { Text } from "../../Text.tsx";
import { formatTime } from "../../time.ts";
import { PrLine } from "../PrLine.tsx";
import { ResultFold, type ResultItem } from "../ResultFold.tsx";
import { VerifyThumbs } from "./VerifyThumbs.tsx";

// 驗證站：每個 PR 一行（編號、驗證的版本、看 diff），縮圖列在證據全文上面，以前的驗證收合。
// 證據檔只有最新一輪還在磁碟上：舊輪不請求，寫「檔案沒有留下來」。
// （specs/task-middle-column/design.md 6.7）
export function Verify({ task, repo }: { task: Task; repo: string }): ReactNode {
  return (
    <section data-block="evidence" aria-label="證據">
      {task.pulls.length === 0 ? <MText>沒有 PR</MText> : null}
      {task.pulls.map((p) => {
        const rounds = roundsOf(p);
        const newest = rounds[0];
        const items: ResultItem[] = rounds.map((r, i) => ({
          key: `${r.commit}-${i}`,
          summary: r.evidence === null ? r.commit.slice(0, 7) : `${r.commit.slice(0, 7)} · ${formatTime(r.evidence.at)}`,
          body: (
            <>
              {i === 0 ? (
                <VerifyThumbs number={p.number} />
              ) : (
                <MText className="evidence-files evidence-missing" c="dimmed">檔案沒有留下來</MText>
              )}
              {r.evidence === null ? <MText className="round-none">沒有紀錄</MText> : <Text pull={p.number} shortPaths>{r.evidence.body}</Text>}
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
  );
}
