import { Card, Table } from "@mantine/core";
import type { ReactNode } from "react";
import type { PullRequest } from "../../shared/model.ts";
import { Heading } from "../heading/Heading.tsx";

const PR_STATE: Record<PullRequest["state"], string> = { open: "未合併", closed: "已關閉", merged: "已合併" };
export const CI_STATE: Record<PullRequest["ci"], string> = { success: "通過", failure: "失敗", pending: "進行中", none: "沒有" };

// PR 一張卡。沒有按鈕，合併在「現在」。
export function PullCard({ pulls }: { pulls: PullRequest[] }): ReactNode {
  return (
    <section data-block="pull" aria-label="PR">
      <Heading title="PR" sub={pulls.length === 0 ? "沒有 PR" : `${pulls.length} 個`} help="PR" />
      <Card withBorder>
        {pulls.length === 0
          ? null
          : pulls.map((p) => (
            <Table key={p.number} className="pull" withRowBorders={false}>
              <Table.Tbody>
                <Table.Tr>
                  <Table.Th>PR</Table.Th>
                  <Table.Td>#{p.number}</Table.Td>
                </Table.Tr>
                <Table.Tr>
                  <Table.Th>分支</Table.Th>
                  <Table.Td>{p.branch}</Table.Td>
                </Table.Tr>
                <Table.Tr>
                  <Table.Th>狀態</Table.Th>
                  <Table.Td>{PR_STATE[p.state]}</Table.Td>
                </Table.Tr>
                <Table.Tr>
                  <Table.Th>CI 狀態</Table.Th>
                  <Table.Td>{CI_STATE[p.ci]}</Table.Td>
                </Table.Tr>
              </Table.Tbody>
            </Table>
          ))}
      </Card>
    </section>
  );
}
