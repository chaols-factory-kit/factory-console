import { MantineProvider } from "@mantine/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { ContainerView, Task } from "../../shared/model.ts";
import type { RelatedCard as Card } from "../../shared/related.ts";
import { ContainerCard } from "../detail/ContainerCard.tsx";
import { StationList } from "../map/StationList.tsx";
import { RelatedCard } from "../related/RelatedCard.tsx";
import { Children } from "../relations/Children.tsx";
import { TestShell } from "../testing.tsx";
import { HeavyRoundsTable } from "../usage/where/HeavyRoundsTable.tsx";
import { StationShareCard } from "../usage/where/StationShareCard.tsx";

// 圖示在字前面：<span class="station-name"><svg>…</svg><span class="station-name-text">字</span>
const iconThen = (text: string): RegExp => new RegExp(`class="station-name"><svg[\\s\\S]*?</svg><span class="station-name-text">${text}<`);
const shell = (n: React.ReactNode): string => renderToStaticMarkup(<TestShell>{n}</TestShell>);
const mantine = (n: React.ReactNode): string => renderToStaticMarkup(<MantineProvider>{n}</MantineProvider>);

const task = (number: number, over: Partial<Task> = {}): Task =>
  ({
    number,
    title: `範例 ${number}`,
    body: "",
    state: "open",
    status_labels: [],
    kind_labels: [],
    severity: { level: null, labels: [], conflict: false },
    line: { stations: [], edges: [], current: null, previous_state: null, anomaly: false, anomaly_reasons: [], unknown_labels: [], waiting: [], waiting_items: [] },
    label_events: [],
    place: { box: "審查", state: "running", since: null },
    pulls: [],
    ...over,
  }) as unknown as Task;

describe("其他畫面的站名帶圖示（圖示在字前面）", () => {
  it("關聯卡：有框時帶圖示；讀不到、已關掉沒有圖示", () => {
    const card = (t: Task | null): Card => ({ number: 2, kinds: ["child"], task: t });
    expect(shell(<RelatedCard card={card(task(2))} repo="o/r" />)).toMatch(iconThen("審查"));
    const lost = shell(<RelatedCard card={card(null)} repo="o/r" />);
    expect(lost).toContain("讀不到");
    expect(lost).not.toContain("station-name");
    const closed = shell(<RelatedCard card={card(task(2, { state: "closed", place: null }))} repo="o/r" />);
    expect(closed).toContain("已關掉");
    expect(closed).not.toContain("station-name");
  });

  it("站別佔比：站名前有圖示，字仍是「審查站」", () => {
    const html = mantine(<StationShareCard stations={[{ station: "審查", rounds: 1, tokens: 1, share_pct: 10, median_tokens: 1 }]} unknown={0} />);
    expect(html).toMatch(iconThen("審查站"));
  });

  it("最重的幾輪：站名前有圖示，字仍是「審查站」", () => {
    const rows = [{ id: "s1", task: 5, station: "審查" as const, tokens: 9, cost: null, ratio: 3, turns: null, cache_pct: null }];
    const html = mantine(<HeavyRoundsTable rows={rows} ratio={2} open={new Set()} onToggle={() => {}} />);
    expect(html).toMatch(iconThen("審查站"));
  });

  it("子任務清單：站名前有圖示；不明沒有圖示", () => {
    const all = [task(2, { line: { ...task(2).line, current: "監控" } as Task["line"] }), task(3)];
    const html = shell(<Children children={[2, 3]} tasks={all} />);
    expect(html).toMatch(iconThen("監控"));
    expect(html).toContain("不明");
    expect(html.match(/class="station-name"/g)).toHaveLength(1);
  });

  it("容器卡：站名前有圖示；station 是 null 時只印 skill", () => {
    const view = (over: Partial<ContainerView>): ContainerView => ({
      name: "c",
      skill: "fac-weird",
      station: "實作",
      state: "running",
      started_at: "2026-12-05T14:30:12Z",
      elapsed_s: 1,
      log: { status: "ok", lines: [], total: 0, total_exceeds: false },
      ...over,
    });
    expect(shell(<ContainerCard container={view({})} />)).toMatch(iconThen("實作"));
    const plain = shell(<ContainerCard container={view({ station: null })} />);
    expect(plain).toContain("fac-weird");
    expect(plain).not.toContain("station-name");
  });

  it("框的清單標題：站名前有圖示；「已關掉」沒有", () => {
    expect(shell(<StationList name="實作" tasks={[]} now="2026-12-11T00:00:00Z" />)).toMatch(iconThen("實作"));
    expect(shell(<StationList name="已關掉" tasks={[]} now="2026-12-11T00:00:00Z" />)).not.toContain("station-name");
  });
});
