import { NativeSelect, Table, Text } from "@mantine/core";
import type { ReactNode } from "react";
import type { CompareSide, Station, Task, TimelineResponse } from "../../../shared/model.ts";
import { MIN_COMPLETED } from "../../../shared/timeline.ts";
import { ChangeDown, ChangeSame, ChangeUp } from "../../icons/index.ts";
import { Icon } from "../../icons/Icon.tsx";
import { StationName } from "../../icons/StationName.tsx";
import { Msg } from "./ChartParts.tsx";
import { absTime, type Change, changeOf, changeText, durationText, NO_RECORD } from "./format.ts";

// 完成幾筆：前端用 tasks 的 closed_at 數，伺服器不算。tasks 讀不到是 null。
export function countClosed(tasks: Task[] | null, from: string, to: string): number | null {
  if (tasks === null) return null;
  const a = Date.parse(from);
  const b = Date.parse(to);
  if (Number.isNaN(a) || Number.isNaN(b)) return null;
  let n = 0;
  for (const t of tasks) {
    if (t.state !== "closed" || t.closed_at === undefined) continue;
    const at = Date.parse(t.closed_at);
    if (!Number.isNaN(at) && at >= a && at < b) n += 1;
  }
  return n;
}

function earliestClosed(tasks: Task[] | null): number | null {
  if (tasks === null) return null;
  let min: number | null = null;
  for (const t of tasks) {
    if (t.state !== "closed" || t.closed_at === undefined) continue;
    const at = Date.parse(t.closed_at);
    if (!Number.isNaN(at) && (min === null || at < min)) min = at;
  }
  return min;
}

interface Row {
  key: string;
  label: ReactNode;
  before: number | null;
  after: number | null;
  kind: "count" | "time";
  show: (n: number) => string;
}

const countText = (n: number): string => n.toLocaleString("en-US");
const tokensOf = (n: number): string => Math.round(n).toLocaleString("en-US");

function stationRows(b: CompareSide, a: CompareSide): Row[] {
  const names: Station[] = [];
  for (const s of [...b.stations, ...a.stations]) if (!names.includes(s.station)) names.push(s.station);
  const pick = (side: CompareSide, st: Station): number | null => side.stations.find((s) => s.station === st)?.median_ms ?? null;
  return names.map((st) => ({
    key: `st-${st}`,
    label: <StationName box={st}>站一輪的時間（中位數）</StationName>,
    before: pick(b, st),
    after: pick(a, st),
    kind: "time",
    show: durationText,
  }));
}

// 變化欄：箭頭加文字，不用好壞的色。
function ChangeCell({ change, kind }: { change: Change | null; kind: "count" | "time" }): ReactNode {
  const glyph = change === "more" ? ChangeUp : change === "less" ? ChangeDown : change === "same" ? ChangeSame : null;
  return (
    <span className="tl-change">
      {glyph === null ? null : <Icon of={glyph} size={14} />}
      {changeText(change, kind)}
    </span>
  );
}

// 改了設定之後有沒有變：一列一個量，欄是改之前、改之後、變化。變化只用箭頭與文字，不判好壞，也不上好壞的色。
export function CompareTable({
  tl,
  tasks,
  onSelect,
  selected,
}: {
  tl: TimelineResponse;
  tasks: Task[] | null;
  onSelect: (at: number | null) => void;
  selected: number | null;
}): ReactNode {
  const c = tl.compare;
  let head: ReactNode = null;
  let body: ReactNode;
  if (tl.sources.changes.state === "failed" || c.state === "failed") {
    body = <Msg kind="failed">設定的改動歷史讀取失敗，這不是沒有改動</Msg>;
  } else if (c.state === "no-change") {
    body = <Msg kind="empty">這段時間沒有改過設定</Msg>;
  } else if (c.state === "too-short") {
    body = <Msg kind="empty">兩邊都有紀錄的部分太短，不比</Msg>;
  } else {
    const nBefore = countClosed(tasks, c.before.from, c.before.to);
    const nAfter = countClosed(tasks, c.after.from, c.after.to);
    const lenMs = Date.parse(c.before.to) - Date.parse(c.before.from);
    const early = earliestClosed(tasks);
    const incomplete = early !== null && Date.parse(c.before.from) < early;
    head = (
      <NativeSelect
        className="tl-pick"
        label="比較哪一次改動"
        labelProps={{ fw: 400 }}
        value={String(selected ?? Date.parse(c.at))}
        data={c.options.map((o) => ({ value: String(Date.parse(o.at)), label: `${absTime(o.at)}　${o.label}` }))}
        onChange={(e) => {
          const v = Number(e.currentTarget.value);
          onSelect(Number.isInteger(v) && v > 0 ? v : null);
        }}
      />
    );
    const tooFew = nBefore === null || nAfter === null || nBefore < MIN_COMPLETED || nAfter < MIN_COMPLETED;
    const rows: Row[] = [
      { key: "done", label: "完成幾筆任務", before: nBefore, after: nAfter, kind: "count", show: countText },
      ...(tooFew
        ? []
        : [
            {
              key: "tok",
              label: "每筆任務花的 token（中位數）",
              before: c.before.task_tokens_median,
              after: c.after.task_tokens_median,
              kind: "count" as const,
              show: tokensOf,
            },
            ...stationRows(c.before, c.after),
            { key: "halt", label: "停派一共多久", before: c.before.halt_ms, after: c.after.halt_ms, kind: "time" as const, show: durationText },
          ]),
    ];
    body = (
      <>
        <Text fz={13} c="dimmed" className="tl-compare-sub">
          <Text span fw={400} className="tl-trunc" title={c.full}>
            {c.full}
          </Text>
          　改之前 {absTime(c.before.from)} 到 {absTime(c.before.to)}；改之後 {absTime(c.after.from)} 到 {absTime(c.after.to)}。
          {c.shortened ? `兩邊都縮短成 ${durationText(lenMs)}（不跨過前一次改動，也不超出有紀錄的部分）。` : ""}
        </Text>
        {tooFew ? (
          <Msg kind="empty">
            改之前完成 {nBefore ?? NO_RECORD} 筆、改之後完成 {nAfter ?? NO_RECORD} 筆，樣本太少，不比。（任一邊少於 {MIN_COMPLETED} 筆不比）
          </Msg>
        ) : (
          <Table>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>量</Table.Th>
                <Table.Th className="tl-right">改之前</Table.Th>
                <Table.Th className="tl-right">改之後</Table.Th>
                <Table.Th>變化</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {rows.map((r) => (
                <Table.Tr key={r.key}>
                  <Table.Td>{r.label}</Table.Td>
                  <Table.Td className="tl-right tl-num">{r.before === null ? <span className="tl-nowrap">{NO_RECORD}</span> : r.show(r.before)}</Table.Td>
                  <Table.Td className="tl-right tl-num">{r.after === null ? <span className="tl-nowrap">{NO_RECORD}</span> : r.show(r.after)}</Table.Td>
                  <Table.Td>
                    <ChangeCell change={changeOf(r.before, r.after)} kind={r.kind} />
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        )}
        <Text fz={12} c="dimmed">
          「變多、變少、變長、變短」只描述數字怎麼動，不判斷好壞：停派變長不一定是設定的錯。完成筆數取自控制台讀回的任務
          {incomplete ? "；改之前那一邊超出讀回的範圍，可能不完整" : ""}。
        </Text>
      </>
    );
  }
  return (
    <section aria-label="改了設定之後有沒有變" className="tl-card" id="timeline-compare">
      <div className="tl-card-head">
        <Text component="h3" fz={16} fw={400} m={0}>
          改了設定之後有沒有變
        </Text>
        {head}
      </div>
      {body}
    </section>
  );
}
