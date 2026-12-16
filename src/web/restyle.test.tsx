import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { PullRequest, StationView, Task } from "../shared/model.ts";
import { Home } from "./Home.tsx";
import { LineView } from "./line/LineView.tsx";
import { StationPanel } from "./line/StationPanel.tsx";
import { TestShell } from "./testing.tsx";
import { Waiting } from "./Waiting.tsx";

const station = (name: string, over: Partial<StationView> = {}): StationView =>
  ({
    station: name,
    skill: `fac-${name}`,
    visited: true,
    current: false,
    not_visited_note: null,
    label_events: [{ at: "2026-01-06T10:31:00Z", actor: "bot", action: "labeled", label: "fac-ready" }],
    comments: [],
    dispatch: null,
    trace: null,
    ...over,
  }) as StationView;

const task = (over: Partial<Task> = {}): Task =>
  ({
    number: 1,
    title: "範例",
    state: "closed",
    status_labels: ["fac-ready"],
    kind_labels: ["fac-kind-copy"],
    pulls: [],
    line: {
      stations: [station("分辨")],
      edges: [],
      current: null,
      anomaly: true,
      anomaly_reasons: ["兩個狀態標籤"],
      unknown_labels: ["x-y"],
      waiting: ["回答分辨站的提問"],
    },
    ...over,
  }) as Task;

const pull = {
  number: 9,
  branch: "task/1",
  state: "open",
  ci: "success",
  evidence: { at: "2026-01-06T10:31:00Z", commit: "abc", body: "ok" },
  evidence_valid: true,
  risk_note: null,
  impersonated_notes: [],
} as unknown as PullRequest;

const render = (n: React.ReactNode): string => renderToStaticMarkup(<TestShell>{n}</TestShell>);

describe("換裝：用 Mantine 元件", () => {
  it("Waiting 與任務卡用 Mantine 元件", () => {
    const html = render(
      <>
        <Waiting tasks={[task()]} />
        <LineView task={task()} />
      </>,
    );
    expect(html).toContain("mantine-Card-root");
    expect(html).toContain("mantine-Badge-root");
    expect(html).toContain("mantine-List-root");
  });

  it("五種標籤種類的徽章樣式不同", () => {
    const html = render(<LineView task={task()} />);
    const variants = ["status", "kind", "closed", "anomaly-flag", "unknown"].map(
      (k) => new RegExp(`<[^>]*class="[^"]*label ${k}[^"]*"[^>]*data-variant="([^"]*)"[^>]*>|<[^>]*data-variant="([^"]*)"[^>]*class="[^"]*label ${k}`).exec(html),
    );
    for (const v of variants) expect(v).not.toBeNull();
    const seen = new Set(variants.map((v) => `${v![1] ?? v![2]}`));
    expect(seen.size).toBeGreaterThan(1);
  });

  it("一站的資訊用 Mantine 元件，證據在卡片裡且 details 帶 open", () => {
    const html = render(<StationPanel station={station("驗證")} pulls={[pull]} />);
    expect(html).toContain('class="station-panel"');
    expect(html).toContain("mantine-Card-root");
    expect(html).toContain("mantine-Table-table");
    expect(html).toMatch(/<details open="">/);
  });

  it("沒有裸的 <ul>、<dl>", () => {
    const html = render(
      <>
        <Waiting tasks={[task()]} />
        <StationPanel station={station("實作")} pulls={[pull]} />
      </>,
    );
    expect(html).not.toMatch(/<ul(?![^>]*mantine)/);
    expect(html).not.toMatch(/<dl/);
  });
});

describe("待決定的字", () => {
  it("有任務：區塊標題與 aria-label 都是「待決定」，id 與 class 不變", () => {
    const html = render(<Waiting tasks={[task()]} />);
    expect(html).toContain('id="waiting"');
    expect(html).toContain('class="waiting"');
    expect(html).toContain('aria-label="待決定"');
    expect(html).toMatch(/<h2[^>]*>待決定<\/h2>/);
  });

  it("沒有任務：空狀態寫「沒有任務待決定」", () => {
    const html = render(<Waiting tasks={[]} />);
    expect(html).toContain("沒有任務待決定");
  });

  it("產線檢視有要廠主做的事時以「待決定：」開頭", () => {
    const html = render(<LineView task={task()} />);
    expect(html).toContain("待決定：回答分辨站的提問");
  });
});

describe("Home 外殼", () => {
  it("Home 畫得出來", () => {
    expect(render(<Home tasks={[task()]} />)).toContain("產線圖");
  });
});
