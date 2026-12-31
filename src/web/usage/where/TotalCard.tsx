import { Card, Text } from "@mantine/core";
import type { ReactNode } from "react";
import type { WhereTotal } from "../../../shared/model.ts";
import { costText, tokensText } from "./format.ts";

export function TotalCard({ total }: { total: WhereTotal }): ReactNode {
  const missing: string[] = [];
  if (total.tokens_missing > 0) missing.push(`${total.tokens_missing} 輪缺 token`);
  if (total.cost_missing > 0) missing.push(`${total.cost_missing} 輪缺金額`);
  return (
    <Card withBorder padding="md" aria-label="總量" className="where-card">
      <Text fz="xs" fw={400} c="dimmed" component="h3" m={0}>
        總量
      </Text>
      <div className="where-trio">
        <div>
          <Text fz="xs" fw={400} c="dimmed">
            輪數
          </Text>
          <Text fz={24} fw={700} className="tabular-nums">
            {total.rounds.toLocaleString("en-US")}
          </Text>
        </div>
        <div>
          <Text fz="xs" fw={400} c="dimmed">
            token
          </Text>
          <Text fz={24} fw={700} className="tabular-nums">
            {tokensText(total.tokens)}
          </Text>
        </div>
        <div>
          <Text fz="xs" fw={400} c="dimmed">
            換算金額
          </Text>
          <Text fz={24} fw={700} className="tabular-nums">
            {costText(total.cost)}
          </Text>
        </div>
      </div>
      {missing.length > 0 ? (
        <Text fz={13} c="dimmed">
          有 {missing.join("、")}，沒有加進去
        </Text>
      ) : null}
      <Text fz={13} c="dimmed" mt={6}>
        依 API 定價換算，非帳單，也不是剩餘量
      </Text>
    </Card>
  );
}
