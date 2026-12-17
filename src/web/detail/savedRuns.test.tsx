import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { ContainersResult, Task } from "../../shared/model.ts";
import type { RunEntry, RunLogResult } from "../../shared/run-log.ts";
import { TestShell } from "../testing.tsx";
import { ContainerSlotView } from "./ContainerSlot.tsx";
import { SavedRuns } from "./SavedRuns.tsx";
import type { RunLogsState } from "./useRunLogs.ts";

const render = (el: ReactNode): string => renderToStaticMarkup(<TestShell>{el}</TestShell>);
const run = (n: number, over: Partial<RunEntry> = {}): RunEntry => ({
  n,
  station: "實作",
  started_at: "2026-12-05T14:30:12Z",
  result: "success",
  log: "saved",
  ...over,
});
const okLog = (texts: string[], over: Partial<Extract<RunLogResult, { status: "ok" }>> = {}): RunLogResult => ({
  status: "ok",
  lines: texts.map((text) => ({ at: null, text })),
  total: texts.length,
  total_exceeds: false,
  cut_head: false,
  ...over,
});
const loaded = (runs: RunEntry[], log: RunLogResult | null, selected: number | null = null, more = false): RunLogsState => ({
  phase: "loaded",
  runs: { status: "ok", runs, more },
  selected,
  log: log === null ? null : { phase: "loaded", result: log },
});
const view = (state: RunLogsState, last: string | null = null): string =>
  render(<SavedRuns state={state} lastRound={last} onSelect={() => {}} />);

describe("SavedRuns 六種情況", () => {
  it("站結束有存檔、多輪：最新在前、預設選最新、來源標籤、log 在", () => {
    const html = view(loaded([run(2, { result: "failure" }), run(1)], okLog(["第一行", "第二行"]), 2));
    expect(html).toContain("存下來的檔案，不是 Docker");
    expect(html.indexOf("第 2 輪")).toBeLessThan(html.indexOf("第 1 輪"));
    expect(html).toMatch(/<button[^>]*data-run-n="2"[^>]*aria-pressed="true"|<button[^>]*aria-pressed="true"[^>]*data-run-n="2"/);
    expect(html).toMatch(/<svg[^>]*>.*?<\/svg>失敗/);
    expect(html).toMatch(/<svg[^>]*>.*?<\/svg>成功/);
    expect(html).toContain("第一行");
  });
  it("只有一輪：不畫選單，只標是哪一輪", () => {
    const html = view(loaded([run(1)], okLog(["x"])));
    expect(html).toContain("第 1 輪");
    expect(html).not.toContain("saved-run-list");
  });
  it("這一輪沒有存 log", () => {
    const html = view(loaded([run(1, { log: "none" })], { status: "none" }));
    expect(html).toContain("這一輪沒有存 log");
    expect(html).not.toContain("這一筆任務沒有存下來的 log");
    expect(html).not.toContain("還沒有輸出");
  });
  it("這一筆完全沒有存檔：寫明，並保留最後一輪成敗", () => {
    const html = view({ phase: "loaded", runs: { status: "ok", runs: [], more: false }, selected: null, log: null }, "最後一輪：fac-implement，失敗");
    expect(html).toContain("這一筆任務沒有存下來的 log");
    expect(html).toContain("最後一輪：fac-implement，失敗");
    expect(html).not.toContain("這一輪沒有存 log");
  });
  it("讀不到：寫原因，不寫成沒有", () => {
    const html = view(loaded([run(1, { log: "unreadable" })], { status: "unreadable", reason: "沒有讀取權限" }));
    expect(html).toContain("沒有讀取權限");
    expect(html).not.toContain("沒有存 log");
    const failed = view({ phase: "failed", reason: "HTTP 500" });
    expect(failed).toContain("HTTP 500");
    expect(failed).not.toContain("沒有存下來的 log");
  });
  it("空的：還沒有輸出", () => {
    const html = view(loaded([run(1)], { status: "empty" }));
    expect(html).toContain("還沒有輸出");
    expect(html).not.toContain("這一輪沒有存 log");
  });
  it("超過 200 行或 cut_head：有只顯示最後 200 行的提示", () => {
    expect(view(loaded([run(1)], okLog(["a"], { total: 500 })))).toContain("只顯示最後 200 行");
    expect(view(loaded([run(1)], okLog(["a"], { cut_head: true })))).toContain("只顯示最後 200 行");
  });
  it("log 是文字節點：<script> 不會變成元素", () => {
    const html = view(loaded([run(1)], okLog(["<script>alert(1)</script>"])));
    expect(html).toContain("&lt;script&gt;");
    expect(html).not.toContain("<script>");
  });
  it("沒有任何會啟動、停止、重起或刪除的按鈕", () => {
    const html = view(loaded([run(2), run(1)], okLog(["x"]), 2));
    const labels = [...html.matchAll(/<button[^>]*>([\s\S]*?)<\/button>/g)].map((m) => m[1]!);
    expect(labels.length).toBe(2);
    for (const l of labels) expect(l).not.toMatch(/啟動|停止|重起|刪除/);
    expect(html).not.toContain("dangerouslySetInnerHTML");
  });
});

describe("ContainerSlotView 接上 SavedRuns", () => {
  const task = { number: 59, title: "t", line: { stations: [] } } as unknown as Task;
  const slot = (result: ContainersResult, saved: RunLogsState): string =>
    render(<ContainerSlotView task={task} state={{ phase: "loaded", result, stale: null }} saved={{ state: saved, select: () => {} }} />);
  it("沒有容器：放 SavedRuns，舊那一句不在", () => {
    const html = slot({ status: "ok", containers: [] }, loaded([run(1)], okLog(["x"])));
    expect(html).toContain("存下來的檔案，不是 Docker");
    expect(html).not.toContain("跑完的容器不留 log");
  });
  it("讀不到 Docker 而有存檔：兩個都在，並說不等於沒有容器", () => {
    const html = slot({ status: "unreadable", reason: "連不上" }, loaded([run(1)], okLog(["x"])));
    expect(html).toContain("讀不到 Docker");
    expect(html).toContain("這不等於沒有容器在跑");
    expect(html).toContain("存下來的檔案，不是 Docker");
  });
  it("有容器：不渲染 SavedRuns", () => {
    const c = {
      name: "c1",
      skill: "fac-implement",
      station: "實作",
      state: "running",
      started_at: null,
      elapsed_s: 1,
      log: { status: "ok", lines: [], total: 0, total_exceeds: false },
    } as never;
    const html = slot({ status: "ok", containers: [c] }, { phase: "idle" });
    expect(html).not.toContain("存下來的檔案，不是 Docker");
  });
});
