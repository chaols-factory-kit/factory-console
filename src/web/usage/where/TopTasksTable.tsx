import { Card, Code, Table, Text, Tooltip, UnstyledButton } from "@mantine/core";
import { Fragment, type ReactNode } from "react";
import type { Task, WhereTask } from "../../../shared/model.ts";
import { cachePctText, costText, tokensText, turnsText } from "./format.ts";

export function TopTasksTable({
  rows,
  tasks,
  open,
  onToggle,
}: {
  rows: WhereTask[];
  tasks: Task[];
  open: ReadonlySet<string>;
  onToggle: (key: string) => void;
}): ReactNode {
  return (
    <Card withBorder padding="md" aria-label="最重的 10 筆任務" className="where-card">
      <Text fz="xs" fw={400} c="dimmed" component="h3" m={0}>
        最重的 10 筆任務
      </Text>
      {rows.length === 0 ? (
        <Text fz="sm" mt="xs">
          這段時間沒有任務紀錄
        </Text>
      ) : (
        <Table className="where-table">
          <thead>
            <tr>
              <th style={{ width: 70 }}>任務</th>
              <th>標題</th>
              <th className="r" style={{ width: 120 }}>
                token
              </th>
              <th className="r" style={{ width: 80 }}>
                金額
              </th>
              <th className="r" style={{ width: 60 }}>
                輪數
              </th>
              <th style={{ width: 64 }}>
                <span className="where-sr">細節</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const key = `t:${r.task}`;
              const isOpen = open.has(key);
              const title = tasks.find((t) => t.number === r.task)?.title;
              return (
                <Fragment key={key}>
                  <tr data-task-row="">
                    <td>
                      <a href={`#/task/${r.task}`}>
                        <Code fz="xs">#{r.task}</Code>
                      </a>
                    </td>
                    <td>
                      {title === undefined ? null : (
                        <Tooltip label={title}>
                          <Text span truncate="end" fz="sm" display="block">
                            {title}
                          </Text>
                        </Tooltip>
                      )}
                    </td>
                    <td className="r tabular-nums">
                      {tokensText(r.tokens)}
                      {r.has_missing ? <span className="where-miss"> 有缺</span> : null}
                    </td>
                    <td className="r tabular-nums">{costText(r.cost)}</td>
                    <td className="r tabular-nums">{r.rounds}</td>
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
