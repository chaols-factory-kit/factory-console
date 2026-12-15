import { join, resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Console, Task } from "../../shared/model.ts";
import { createApp } from "../../server/app.ts";
import { loadDispatchTable } from "../../server/line/table.ts";
import { dispatchStatePath, readDispatchState } from "../../server/local/dispatch-state.ts";
import { createSeedSource } from "../../server/source/seed.ts";
import type { RelationView } from "../relations/useRelations.ts";
import { TestShell } from "../testing.tsx";
import { TaskTab } from "./TaskTab.tsx";

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const seedDir = join(ROOT, "seed");
const HOST = "127.0.0.1:4870";
const app = createApp({
  port: 4870,
  repo: "seed/example",
  source: "seed",
  hasCredential: () => false,
  webRoot: "/nonexistent",
  reader: createSeedSource(seedDir),
  line: {
    table: loadDispatchTable(ROOT),
    account: "seed-owner",
    dispatchRecords: () => readDispatchState(dispatchStatePath({ source: "seed", local_path: ROOT, seedDir })),
    traces: () => ({ get: () => [] }),
  },
});
const get = (p: string) => app.request(p, { headers: { Host: HOST } });
const info = (await (await get("/api/console")).json()) as Console;
void info;
const tasks = ((await (await get("/api/tasks")).json()) as { tasks: Task[] }).tasks;

const relation: RelationView = { status: "ok", parent: null, children: [], blocked_by: [], blocked_by_unlisted: [], blocks: [], mentioned_by: [] };
const draw = (task: Task): string =>
  renderToStaticMarkup(
    <TestShell>
      <TaskTab task={task} tasks={tasks} relation={relation} relations={undefined} glossary={{ phase: "idle" }} parent={null} />
    </TestShell>,
  );

const withPull = tasks.find((t) => t.pulls.length > 0)!;

describe("TaskTab：任務分頁", () => {
  it("有內文、相關任務、PR 清單", () => {
    const html = draw(withPull);
    expect(html).toContain('data-block="relations"');
    expect(html).toContain('data-block="pull"');
    expect(html).toContain('data-block="body"');
  });

  it("PR 只列 PR 本身：沒有風險說明與證據", () => {
    for (const t of tasks.filter((x) => x.pulls.length > 0)) {
      const html = draw(t);
      expect(html, `#${t.number}`).not.toContain('data-block="risk-note"');
      expect(html, `#${t.number}`).not.toContain('data-block="evidence"');
    }
  });

  it("沒有會動任務的按鈕與輸入：只剩說明的問號與展開收起", () => {
    for (const t of tasks) {
      const html = draw(t);
      const buttons = [...html.matchAll(/<button\b[^>]*>/g)].map((m) => m[0]);
      for (const b of buttons) expect(b, `#${t.number}`).toMatch(/help-button|data-factory-toggle|data-body-toggle/);
      expect(html, `#${t.number}`).not.toMatch(/<(textarea|input|form)\b/);
    }
  });

  it("沒有路線圖的展示版任務寫「展示版不提供」", () => {
    const noLine = { ...withPull } as Partial<Task>;
    delete noLine.line;
    const html = draw(noLine as Task);
    expect(html).toContain("展示版不提供");
  });
});
