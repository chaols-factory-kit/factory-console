import { Card, Table, Text as MText } from "@mantine/core";
import type { ReactNode } from "react";
import type { PullRequest, Task } from "../../../shared/model.ts";
import { roundsOf } from "../../../shared/rounds.ts";
import { CI_STATE } from "../../detail/PullCard.tsx";
import { Heading } from "../../heading/Heading.tsx";
import { Text } from "../../Text.tsx";
import { Rounds, type RoundItem } from "../Rounds.tsx";

const PR_STATE: Record<PullRequest["state"], string> = { open: "未合併", closed: "已關閉", merged: "已合併" };

const sameCommit = (a: string, b: string): boolean => a !== "" && b !== "" && (a.startsWith(b) || b.startsWith(a));

// 上一輪被退回的風險說明：不是現在這個 head commit 的那幾輪，新的在上。
function earlierRounds(pull: PullRequest): RoundItem[] {
  return roundsOf(pull)
    .filter((r) => !sameCommit(r.commit, pull.head_sha))
    .map((r) => ({
      key: r.commit,
      title: `commit ${r.commit}`,
      body: r.risk_note === null ? <MText>沒有紀錄</MText> : <Text pull={pull.number}>{r.risk_note.body}</Text>,
    }));
}

// 實作：PR、CI、head commit 碼與 PR 連結、上一輪被退回的風險說明。
// 沒有變更清單這種資料，不自己摘要；不放作者與時間。
export function Implement({ task, repo }: { task: Task; repo: string }): ReactNode {
  return (
    <div className="station-panel-body" data-station-panel="implement">
      <section data-block="implement-pull" aria-label="PR">
        <Heading title="PR" sub={task.pulls.length === 0 ? "沒有 PR" : `${task.pulls.length} 個`} help="PR" />
        {task.pulls.length === 0 ? (
          <Card withBorder>
            <MText>還沒有 PR</MText>
          </Card>
        ) : (
          task.pulls.map((p) => (
            <Card withBorder key={p.number} mb="xs" data-pull={p.number}>
              <Table className="pull" withRowBorders={false}>
                <Table.Tbody>
                  <Table.Tr>
                    <Table.Th>PR</Table.Th>
                    <Table.Td>
                      <a href={`https://github.com/${repo}/pull/${p.number}`} target="_blank" rel="noreferrer noopener">
                        #{p.number}
                      </a>
                    </Table.Td>
                  </Table.Tr>
                  <Table.Tr>
                    <Table.Th>狀態</Table.Th>
                    <Table.Td>{PR_STATE[p.state]}</Table.Td>
                  </Table.Tr>
                  <Table.Tr>
                    <Table.Th>CI 狀態</Table.Th>
                    <Table.Td data-field="ci">{CI_STATE[p.ci]}</Table.Td>
                  </Table.Tr>
                  <Table.Tr>
                    <Table.Th>head commit</Table.Th>
                    <Table.Td data-field="head">{p.head_sha === "" ? "沒有" : p.head_sha.slice(0, 7)}</Table.Td>
                  </Table.Tr>
                </Table.Tbody>
              </Table>
            </Card>
          ))
        )}
      </section>
      <section data-block="implement-returned" aria-label="上一輪為什麼被退回">
        <Heading title="上一輪為什麼被退回" sub="先前幾輪的風險說明，新的在上" help="風險說明" />
        {task.pulls.length === 0 ? (
          <MText>沒有紀錄</MText>
        ) : (
          task.pulls.map((p) => (
            <div key={p.number} data-pull={p.number}>
              <MText size="sm" c="dimmed">{`PR #${p.number}`}</MText>
              <Rounds items={earlierRounds(p)} />
            </div>
          ))
        )}
      </section>
    </div>
  );
}
