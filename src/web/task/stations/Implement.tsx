import { Card, List, Table, Text as MText } from "@mantine/core";
import type { ReactNode } from "react";
import type { PullRequest, Task } from "../../../shared/model.ts";
import type { PullDetail, PullDetailErrorKind, PullDetailResult } from "../../../shared/pull-detail.ts";
import { CI_STATE } from "../../detail/PullCard.tsx";
import { Heading } from "../../heading/Heading.tsx";
import { Text } from "../../Text.tsx";
import { usePullDetail, type PullDetailCache, type PullDetailState } from "./usePullDetail.ts";

const PR_STATE: Record<PullRequest["state"], string> = { open: "未合併", closed: "已關閉", merged: "已合併" };

const ERROR_KIND: Record<PullDetailErrorKind, string> = {
  auth: "沒有權限",
  not_found: "找不到",
  rate_limit: "GitHub 限流",
  network: "連不上",
  other: "其他原因",
};

type Slot = { phase: "loading" } | { phase: "failed"; reason: string } | { phase: "result"; result: PullDetailResult | null };

function slotOf(state: PullDetailState, number: number): Slot {
  if (state.phase === "loading") return { phase: "loading" };
  if (state.phase === "failed") return { phase: "failed", reason: state.reason };
  return { phase: "result", result: state.response.pulls.find((p) => p.number === number) ?? null };
}

function Unreadable({ kind, reason }: { kind: string; reason: string }): ReactNode {
  return (
    <MText data-state="unreadable">
      讀不到（{kind}）{reason === "" ? "" : `：${reason}`}
    </MText>
  );
}

function Detail({ pull, repo, slot }: { pull: PullRequest; repo: string; slot: Slot }): ReactNode {
  if (slot.phase === "loading") return <MText data-state="loading">讀取中</MText>;
  if (slot.phase === "failed") return <Unreadable kind="其他原因" reason={slot.reason} />;
  const r = slot.result;
  if (r === null) return <Unreadable kind="其他原因" reason="伺服器沒有回這個 PR" />;
  if (r.status === "unreadable") return <Unreadable kind={ERROR_KIND[r.kind]} reason={r.reason} />;
  return (
    <>
      <div data-part="pull-body">{r.body.trim() === "" ? <MText>沒有說明</MText> : <Text pull={pull.number}>{r.body}</Text>}</div>
      <div data-part="pull-files">
        {r.files.length === 0 ? (
          <MText>沒有改檔案</MText>
        ) : (
          <details className="pull-files">
            <summary>改了 {r.files.length} 個檔案</summary>
            <List size="sm" spacing={2} mt={6}>
              {r.files.map((f) => (
                <List.Item key={f.path}>
                  <a
                    href={`https://github.com/${repo}/pull/${pull.number}/files#diff-${f.anchor}`}
                    target="_blank"
                    rel="noreferrer noopener"
                  >
                    {f.path}
                  </a>{" "}
                  <span className="pull-add">+{f.additions}</span> <span className="pull-del">-{f.deletions}</span>
                </List.Item>
              ))}
            </List>
          </details>
        )}
      </div>
    </>
  );
}

// 編號新到舊中，第一個有被退回的 PR 的那一則。
function returnedOf(pulls: PullRequest[], state: PullDetailState): { number: number; body: string } | null {
  if (state.phase !== "loaded") return null;
  for (const p of pulls) {
    const r = state.response.pulls.find((d): d is PullDetail => d.number === p.number && d.status === "ok");
    if (r?.change_request) return { number: p.number, body: r.change_request.body };
  }
  return null;
}

// 實作：退回原因（有才畫）、每個 PR 一張卡（新到舊）：編號、狀態、CI、head commit、說明全文、可收合的檔案清單。
// 不畫 diff 內容。
export function Implement({ task, repo, detailCache }: { task: Task; repo: string; detailCache: PullDetailCache }): ReactNode {
  const state = usePullDetail(task.number, detailCache);
  const pulls = [...task.pulls].sort((a, b) => b.number - a.number);
  const returned = returnedOf(pulls, state);
  return (
    <div className="station-panel-body" data-station-panel="implement">
      {returned === null ? null : (
        <section data-block="implement-returned" aria-label="退回原因">
          <Heading title="退回原因" sub={`PR #${returned.number}`} help="風險說明" />
          {returned.body.trim() === "" ? <MText>被退回過，沒有寫原因</MText> : <Text pull={returned.number}>{returned.body}</Text>}
        </section>
      )}
      <section data-block="implement-pull" aria-label="PR">
        <Heading title="PR" sub={pulls.length === 0 ? "沒有 PR" : `${pulls.length} 個`} help="PR" />
        {pulls.length === 0 ? (
          <Card withBorder>
            <MText>還沒有 PR</MText>
          </Card>
        ) : (
          pulls.map((p) => (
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
              <Detail pull={p} repo={repo} slot={slotOf(state, p.number)} />
            </Card>
          ))
        )}
      </section>
    </div>
  );
}
