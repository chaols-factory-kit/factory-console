import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Box, Console, Task } from "../../shared/model.ts";
import { createApp } from "../../server/app.ts";
import { loadDispatchTable } from "../../server/line/table.ts";
import { dispatchStatePath, readDispatchState } from "../../server/local/dispatch-state.ts";
import { createSeedSource } from "../../server/source/seed.ts";
import { TestShell } from "../testing.tsx";
import { DecisionLayout } from "./DecisionLayout.tsx";
import { LegacyTaskPage as TaskPage } from "../task/LegacyTaskPage.tsx";

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const HOST = "127.0.0.1:4870";
const app = createApp({
  port: 4870,
  repo: "seed/example",
  source: "seed",
  hasCredential: () => false,
  webRoot: "/nonexistent",
  reader: createSeedSource(join(ROOT, "seed")),
  line: {
    table: loadDispatchTable(ROOT),
    account: "seed-owner",
    dispatchRecords: () => readDispatchState(dispatchStatePath({ source: "seed", local_path: ROOT, seedDir: join(ROOT, "seed") })),
    traces: () => ({ get: () => [] }),
  },
});
const get = (p: string) => app.request(p, { headers: { Host: HOST } });
const info = (await (await get("/api/console")).json()) as Console;
const tasks = ((await (await get("/api/tasks")).json()) as { tasks: Task[] }).tasks;

const render = (el: ReactNode): string => renderToStaticMarkup(<TestShell>{el}</TestShell>);
const page = (n: number, extra: Partial<Parameters<typeof TaskPage>[0]> = {}): string =>
  render(<TaskPage number={n} raw={String(n)} tasks={tasks} now={info.now} {...extra} />);
const DECISION: Box[] = ["規格關卡", "審查關卡", "驗證關卡", "待補充", "待裁決"];
const inBox = (box: Box): Task | undefined => tasks.find((t) => t.place?.box === box);
const css = readFileSync(join(ROOT, "src/web/styles.css"), "utf8");

describe("DecisionLayout 元件", () => {
  it("DOM 順序是右、左、中", () => {
    const html = render(<DecisionLayout left={<i>L</i>} middle={<i>M</i>} right={<i>R</i>} />);
    expect(html.indexOf(">R<")).toBeLessThan(html.indexOf(">L<"));
    expect(html.indexOf(">L<")).toBeLessThan(html.indexOf(">M<"));
  });
  it("右欄 Now 下面有空的 data-slot=alert", () => {
    const html = render(<DecisionLayout left={null} middle={null} right={<i>R</i>} />);
    expect(html).toMatch(/<div[^>]*data-slot="alert"[^>]*><\/div>/);
  });
  it("alert 放進 data-slot=alert，在右欄內容之後", () => {
    const html = render(<DecisionLayout left={null} middle={null} right={<i>R</i>} alert={<b>A</b>} />);
    expect(html).toMatch(/<div[^>]*data-slot="alert"[^>]*><b>A<\/b><\/div>/);
    expect(html.indexOf(">R<")).toBeLessThan(html.indexOf(">A<"));
  });
  it("alert 是 null 時 slot 仍是空的", () => {
    const html = render(<DecisionLayout left={null} middle={null} right={<i>R</i>} alert={null} />);
    expect(html).toMatch(/<div[^>]*data-slot="alert"[^>]*><\/div>/);
  });
  it("styles.css：三欄、用 grid-template-areas 排回、右欄 sticky、左欄限高自己捲、窄時堆疊", () => {
    expect(css).toMatch(/\.decision-layout\s*\{[^}]*grid-template-areas:\s*"left middle right"/);
    expect(css).toMatch(/\.decision-right\s*\{[^}]*position:\s*sticky/);
    // 右欄不能比視窗高：寬時限高自己捲，窄時也限高，核准按鈕才不會被推到視窗外。
    expect(css).toMatch(/\.decision-right\s*\{[^}]*max-height:\s*calc\(100vh[^}]*overflow-y:\s*auto/);
    expect(css).toMatch(/@media[^{]*max-width[^{]*\{[^@]*\.decision-right\s*\{[^}]*max-height:\s*70vh/);
    expect(css).toMatch(/\.decision-left\s*\{[^}]*max-height[^}]*overflow-y:\s*auto/);
    expect(css).toMatch(/@media[^{]*max-width[^{]*\{[^@]*\.decision-layout\s*\{[^}]*grid-template-areas:\s*"right"\s*"left"\s*"middle"/);
    expect(css).toMatch(/\.decision-slot-alert:empty\s*\{[^}]*display:\s*none/);
  });
  it("styles.css：右欄按鈕與內層 label 不被固定高度裁掉", () => {
    expect(css).toMatch(/\.decision-right button[^{]*\{[^}]*--button-height:\s*auto[^}]*min-height:/);
    expect(css).toMatch(/\.decision-right button[^{]*\{[^}]*height:\s*auto/);
    for (const part of ["inner", "label"]) {
      const re = new RegExp(`\\.decision-right \\.mantine-Button-${part}[^{]*\\{[^}]*\\}`);
      const rule = css.match(re)?.[0] ?? "";
      expect(rule, part).toMatch(/height:\s*auto/);
      expect(rule, part).toMatch(/overflow:\s*visible/);
      expect(rule, part).toMatch(/white-space:\s*normal/);
    }
  });
  it("styles.css：三欄 min-width: 0、證據圖片不超欄、右欄按鈕換行、commit 單行、左欄卡片有間距", () => {
    for (const col of ["left", "middle", "right"]) {
      expect(css).toMatch(new RegExp(`\\.decision-${col}\\s*\\{[^}]*min-width:\\s*0`));
    }
    expect(css).toMatch(/\.text img,\s*\.text video\s*\{[^}]*max-width:\s*100%[^}]*height:\s*auto/);
    expect(css).toMatch(/\.decision-right button[^{]*\{[^}]*white-space:\s*normal/);
    expect(css).toMatch(/\.commit-line\s*\{[^}]*white-space:\s*nowrap[^}]*text-overflow:\s*ellipsis/);
    expect(css).toMatch(/\.decision-left > \* \+ \*\s*\{[^}]*margin-top:\s*16px/);
  });
});

// 三欄的決定排法在任務頁的「決定」分頁。「經過」「任務」兩個分頁各自一欄，沒有三欄。
describe("經過與任務分頁不用決定的三欄", () => {
  for (const box of DECISION) {
    it(`${box}：經過只有主欄、任務只有側欄，沒有 decision-layout 也沒有左欄`, () => {
      const t = inBox(box);
      expect(t, `seed 裡沒有放在「${box}」的任務`).toBeDefined();
      const trace = page(t!.number, { initialTab: "trace" });
      const task = page(t!.number, { initialTab: "task" });
      for (const html of [trace, task]) {
        expect(html).not.toContain("decision-layout");
        expect(html).not.toContain('aria-label="關聯的任務"');
      }
      expect(trace).toContain('data-column="main"');
      expect(task).toContain('data-column="side"');
    });
  }
  it("容器有狀況：GateContainerAlert 只在決定分頁，任務分頁沒有（#1421）", () => {
    const failing = structuredClone(inBox("審查關卡")!);
    const cur = failing.line.stations.find((s) => s.current);
    expect(cur).toBeDefined();
    cur!.trace = {
      repeated_failure: false,
      summary: {
        rounds: 1, failed_rounds: 1, tokens: null, tokens_missing: 1, cost: null, cost_missing: 1,
        blocked: null, blocked_missing: 1, duration_ms: null, duration_missing: 1, models: [],
      },
      rounds: [
        {
          id: "r1", started_at: info.now, result: "failure", turns: null, model: null, tokens: null, cost: null,
          blocked: null, duration_ms: null, tokens_high: false, duration_high: false, tools: [],
        },
      ],
    };
    const all = [failing, ...tasks.filter((t) => t.number !== failing.number)];
    const taskHtml = render(<TaskPage number={failing.number} raw="x" tasks={all} now={info.now} initialTab="task" />);
    expect(taskHtml).not.toContain("容器有狀況");
    expect(taskHtml).not.toContain("decision-layout");
    const decideHtml = render(<TaskPage number={failing.number} raw="x" tasks={all} now={info.now} initialTab="decide" />);
    expect(decideHtml).toContain("容器有狀況");
  });
  it("無狀況的任務沒有「容器有狀況」", () => {
    expect(page(inBox("待裁決")!.number, { initialTab: "task" })).not.toContain("容器有狀況");
  });
  it("關係讀不到時，任務頁照畫，不報左欄的失敗框", () => {
    const t = inBox("審查關卡")!;
    const relation = { status: "unreadable", reason: "壞了" } as never;
    const trace = page(t.number, { relation, initialTab: "trace" });
    expect(trace).toContain('data-block="decide-header"');
    expect(trace).toContain('data-block="walked"');
    expect(page(t.number, { relation, initialTab: "task" })).toContain('data-block="relations"');
  });
});
