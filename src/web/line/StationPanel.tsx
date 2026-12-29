import { Box, Card, Divider, List, Table, Text as MText, Title } from "@mantine/core";
import type { ReactNode } from "react";
import type { PullRequest, StationView, Task } from "../../shared/model.ts";
import { Merge } from "../actions/Merge.tsx";
import { ReviewPanel } from "../actions/Review.tsx";
import { StepBack } from "../actions/StepBack.tsx";
import { Triage } from "../actions/Triage.tsx";
import { StationName } from "../icons/StationName.tsx";
import { Text } from "../Text.tsx";
import { formatTime } from "../time.ts";
import { EvidenceFiles } from "./EvidenceFiles.tsx";
import { TraceCard } from "./TraceCard.tsx";

const PR_STATIONS = new Set(["實作", "審查", "驗證", "上線"]);

const PR_STATE: Record<PullRequest["state"], string> = { open: "未合併", closed: "已關閉", merged: "已合併" };
const CI_STATE: Record<PullRequest["ci"], string> = {
  success: "通過",
  failure: "失敗",
  pending: "進行中",
  none: "沒有",
};

function PullInfo({ pull }: { pull: PullRequest }): ReactNode {
  return (
    <Table className="pull" withRowBorders={false}>
      <Table.Tbody>
        <Table.Tr>
          <Table.Th>PR</Table.Th>
          <Table.Td>#{pull.number}</Table.Td>
        </Table.Tr>
        <Table.Tr>
          <Table.Th>分支</Table.Th>
          <Table.Td>{pull.branch}</Table.Td>
        </Table.Tr>
        <Table.Tr>
          <Table.Th>狀態</Table.Th>
          <Table.Td>{PR_STATE[pull.state]}</Table.Td>
        </Table.Tr>
        <Table.Tr>
          <Table.Th>CI 狀態</Table.Th>
          <Table.Td>{CI_STATE[pull.ci]}</Table.Td>
        </Table.Tr>
      </Table.Tbody>
    </Table>
  );
}

function Dispatch({ d }: { d: NonNullable<StationView["dispatch"]> }): ReactNode {
  const rows: [string, string][] = [["簽名", d.raw]];
  if (d.label) rows.push(["標籤", d.label]);
  if (d.phase) rows.push(["phase", d.phase]);
  if (d.marks) rows.push(["三道記號", d.marks]);
  return (
    <Table className="dispatch" withRowBorders={false}>
      <Table.Tbody>
        {rows.map(([k, v]) => (
          <Table.Tr key={k}>
            <Table.Th>{k}</Table.Th>
            <Table.Td>{v}</Table.Td>
          </Table.Tr>
        ))}
      </Table.Tbody>
    </Table>
  );
}

// 證據與程式檢查結果。證據區預設展開（details open），不點就看得到截圖。
export function Notes({ station, pulls }: { station: string; pulls: PullRequest[] }): ReactNode {
  if (station !== "審查" && station !== "驗證") return null;
  return (
    <>
      {pulls.map((p) => {
        const note = station === "審查" ? p.risk_note : p.evidence;
        const title = station === "審查" ? "程式檢查結果" : "證據";
        const impersonated = p.impersonated_notes.filter((n) => n.kind === title);
        return (
          <section key={p.number} className={station === "驗證" ? "evidence" : "risk-note"}>
            <Card withBorder>
              <details open>
                <summary>
                  PR #{p.number} 的{title}
                  {station === "驗證" ? (p.evidence_valid ? "（算數）" : "（不算數）") : ""}
                </summary>
                {note ? (
                  <>
                    <MText className="meta commit-line" size="sm" c="dimmed" title={`${formatTime(note.at)}，commit ${note.commit}`}>
                      {formatTime(note.at)}，commit {note.commit}
                    </MText>
                    <Text pull={p.number} taskLinks>{note.body}</Text>
                  </>
                ) : (
                  <MText>沒有</MText>
                )}
                {station === "驗證" ? <EvidenceFiles number={p.number} /> : null}
                {impersonated.map((n) => (
                  <MText key={`${n.at}-${n.actor}`} className="impersonated" c="red">
                    有一則標題像{title}的留言，但寫的人是 {n.actor}，不算數（{formatTime(n.at)}）
                  </MText>
                ))}
              </details>
            </Card>
          </section>
        );
      })}
    </>
  );
}

// task 有給的時候，這一站才有按鈕。按鈕只在本來屬於廠主的動作上：
// 分辨（回答、改判）、審查（送評論）、驗證（合併）；每一站都有退回上一個標籤。
// 實作、上線、監控三站只有退回那一顆。
// actions 是 false 時（詳細頁的分頁）只顯示紀錄，一顆按鈕都不畫：按鈕在「現在」。預設 true。
export function StationPanel({
  station,
  pulls,
  task: taskProp,
  onDone,
  actions = true,
  traceOnly = false,
}: {
  station: StationView;
  pulls: PullRequest[];
  task?: Task;
  onDone?: () => void;
  actions?: boolean;
  // 任務頁的「經過」：只畫站名與動作紀錄，不畫風險說明、證據、PR 與其他紀錄。
  traceOnly?: boolean;
}): ReactNode {
  const task = actions ? taskProp : undefined;
  const done = onDone ? { onDone } : {};
  const openPulls = pulls.filter((p) => p.state === "open");
  if (traceOnly) {
    return (
      <section className="station-panel" aria-label={`${station.station}站的資訊`}>
        <Card withBorder mt="sm">
          <Title order={3} size="h4">
            <StationName box={station.station}>
              站{station.current ? "（現在）" : station.visited ? "（走過）" : "（沒走過）"}
            </StationName>
          </Title>
          {!station.visited && station.not_visited_note ? <MText className="not-visited">{station.not_visited_note}</MText> : null}
          <TraceCard trace={station.trace ?? null} />
        </Card>
      </section>
    );
  }
  return (
    <section className="station-panel" aria-label={`${station.station}站的資訊`}>
      <Card withBorder mt="sm">
      <Title order={3} size="h4">
        <StationName box={station.station}>
          站{station.current ? "（現在）" : station.visited ? "（走過）" : "（沒走過）"}
        </StationName>
      </Title>

      {task && station.station === "審查" ? openPulls.map((p) => <ReviewPanel key={p.number} pull={p} taskNumber={task.number} {...done} />) : null}

      {!station.visited && station.not_visited_note ? <MText className="not-visited">{station.not_visited_note}</MText> : null}

      <MText>skill：{station.skill}</MText>

      {PR_STATIONS.has(station.station) && pulls.length > 0
        ? pulls.map((p) => <PullInfo key={p.number} pull={p} />)
        : null}

      <Divider my="sm" />
      <Title order={4} size="h5">標籤紀錄</Title>
      {station.label_events.length === 0 ? (
        <MText>沒有標籤紀錄</MText>
      ) : (
        <List listStyleType="none" spacing={2}>
          {station.label_events.map((e) => (
            <List.Item key={`${e.at}-${e.label}-${e.action}`}>
              {formatTime(e.at)}　{e.actor}　{e.action === "labeled" ? "貼上" : "撕掉"}　{e.label}
            </List.Item>
          ))}
        </List>
      )}

      <Divider my="sm" />
      <Title order={4} size="h5">留言</Title>
      {station.comments.length === 0 ? (
        <MText>沒有留言</MText>
      ) : (
        station.comments.map((c) => (
          <Box component="article" key={`${c.at}-${c.body.slice(0, 20)}`} className="comment" mb="xs">
            <MText className="meta" size="sm" c="dimmed">
              {formatTime(c.at)}
              {c.presumed ? "　推定" : ""}
              {c.impersonated ? "　標題像但不是設定的帳號寫的" : ""}
            </MText>
            <Text taskLinks>{c.body}</Text>
          </Box>
        ))
      )}

      <Divider my="sm" />
      <Title order={4} size="h5">派工紀錄</Title>
      {station.dispatch ? <Dispatch d={station.dispatch} /> : <MText>沒有派工紀錄</MText>}

      <Divider my="sm" />
      <TraceCard trace={station.trace ?? null} />

      {/* 審查站有按鈕時，風險說明已經在上面的審查區，不再畫第二份。 */}
      {task && station.station === "審查" ? null : <Notes station={station.station} pulls={pulls} />}

      {task && station.station === "驗證" ? openPulls.map((p) => <Merge key={p.number} task={task} pull={p} {...done} />) : null}
      {task && station.station === "分辨" ? <Triage task={task} {...done} /> : null}
      {task ? <StepBack task={task} {...done} /> : null}
      </Card>
    </section>
  );
}
