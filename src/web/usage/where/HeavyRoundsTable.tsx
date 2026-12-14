import { Card, Code, Table, Text, UnstyledButton } from "@mantine/core";
import { Fragment, type ReactNode } from "react";
import type { WhereHeavyRound } from "../../../shared/model.ts";
import { StationName } from "../../icons/StationName.tsx";
import { cachePctText, costText, multipleText, tokensText, turnsText } from "./format.ts";

export function HeavyRoundsTable({
  rows,
  ratio,
  open,
  onToggle,
}: {
  rows: WhereHeavyRound[];
  ratio: number;
  open: ReadonlySet<string>;
  onToggle: (key: string) => void;
}): ReactNode {
  return (
    <Card withBorder padding="md" aria-label="特別重的幾輪" className="where-card">
      <Text fz="xs" fw={500} c="dimmed" component="h3" m={0}>
        特別重的幾輪
      </Text>
      <Text fz={13} c="dimmed">
        token 達同一站中位數 {ratio} 倍以上的輪
      </Text>
      {rows.length === 0 ? (
        <Text fz="sm" mt="xs">
          這段時間沒有特別重的輪
        </Text>
      ) : (
        <Table className="where-table">
          <thead>
            <tr>
              <th style={{ width: 70 }}>任務</th>
              <th style={{ width: 100 }}>站</th>
              <th className="r" style={{ width: 120 }}>
                token
              </th>
              <th className="r" style={{ width: 80 }}>
                金額
              </th>
              <th>標示</th>
              <th style={{ width: 64 }}>
                <span className="where-sr">細節</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const key = `r:${r.id}`;
              const isOpen = open.has(key);
              return (
                <Fragment key={key}>
                  <tr data-heavy-row="">
                    <td>
                      <a href={`#/task/${r.task}`}>
                        <Code fz="xs">#{r.task}</Code>
                      </a>
                    </td>
                    <td>
                      <StationName box={r.station}>站</StationName>
                    </td>
                    <td className="r tabular-nums">{tokensText(r.tokens)}</td>
                    <td className="r tabular-nums">{costText(r.cost)}</td>
                    <td>
                      <span className="where-badge">
                        <span className="where-dot" aria-hidden="true" />
                        {multipleText(r.ratio)}
                      </span>
                    </td>
                    <td>
                      <UnstyledButton className="where-tog" aria-expanded={isOpen} onClick={() => onToggle(key)}>
                        {isOpen ? "收起" : "細節"}
                      </UnstyledButton>
                    </td>
                  </tr>
                  {isOpen ? (
                    <tr className="where-det">
                      <td colSpan={6}>
                        來回 <span className="tabular-nums">{turnsText(r.turns)}</span>　・　重讀占{" "}
                        <span className="tabular-nums">{cachePctText(r.cache_pct)}</span>
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
          </tbody>
        </Table>
      )}
    </Card>
  );
}
