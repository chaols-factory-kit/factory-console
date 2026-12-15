import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Relations, Task } from "../../shared/model.ts";
import type { RelationsState } from "../relations/useRelations.ts";
import { TestShell } from "../testing.tsx";
import { Header } from "../decide/Header.tsx";

const NOW = "2026-01-10T12:00:00Z";

const task = (n: number, state: "queued" | "running" | "waiting"): Task =>
  ({
    number: n,
    title: `任務 ${n}`,
    body: "",
    state: "open",
    status_labels: [],
    kind_labels: [],
    place: { box: "實作", state, since: null, blocker_station: true },
    pulls: [],
    severity: { level: null, labels: [], conflict: false },
    line: { anomaly: false, anomaly_reasons: [], previous_state: null, steps: [], unknown_labels: [] },
  }) as unknown as Task;

const rel = (over: Partial<Relations> = {}): Relations => ({
  status: "ok",
  parent: null,
  children: [],
  blocked_by: [],
  blocked_by_unlisted: [],
  blocks: [],
  mentioned_by: [],
  ...over,
});
const loaded = (relations: Record<number, Relations>): RelationsState => ({ phase: "loaded", status: "ok", relations });

const html = (t: Task, tasks: Task[], relations: RelationsState | undefined): string =>
  renderToStaticMarkup(
    <TestShell>
      <Header task={t} now={NOW} tasks={tasks} {...(relations ? { relations } : {})} />
    </TestShell>,
  );

describe("任務頁標題列的狀態", () => {
  const blocker = task(10, "running");

  it("等待中：等待中圖示與「<框> · 等待中」", () => {
    const me = task(1, "queued");
    const out = html(me, [me, blocker], loaded({ 1: rel({ blocked_by: [10] }) }));
    expect(out).toContain("實作 · 等待中");
    expect(out).toContain("state-icon holding large");
  });

  it("關係讀不到：寫待派工", () => {
    const me = task(1, "queued");
    const out = html(me, [me, blocker], { phase: "failed", reason: "x" });
    expect(out).toContain("實作 · 待派工");
    expect(out).toContain("state-icon queued large");
  });

  it("進行中、待決定不變", () => {
    const run = task(2, "running");
    expect(html(run, [run], undefined)).toContain("實作 · 進行中");
    const wait = task(3, "waiting");
    const out = html(wait, [wait], undefined);
    expect(out).toContain("實作 · 待決定");
    expect(out).toContain("state-icon waiting large");
  });
});
