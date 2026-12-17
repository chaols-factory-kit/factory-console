import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { ContainersResult, ContainerView, StationView, Task } from "../../shared/model.ts";
import type { ContainersState } from "../detail/useContainers.ts";
import { TestShell } from "../testing.tsx";
import { GateContainerAlertView } from "./GateContainerAlert.tsx";

const render = (el: ReactNode): string => renderToStaticMarkup(<TestShell>{el}</TestShell>);
const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const view = (over: Partial<ContainerView> = {}): ContainerView => ({
  name: "fac-fac-implement-202-143012",
  skill: "fac-implement",
  station: "實作",
  state: "failed",
  started_at: "2026-12-05T14:30:12Z",
  elapsed_s: 760,
  log: { status: "ok", lines: [{ at: null, text: "行 0" }], total: 1, total_exceeds: false },
  ...over,
});

const round = (result: "success" | "failure" | "other") => ({
  id: "r",
  started_at: "2026-12-05T14:00:00Z",
  result,
  turns: null,
  model: null,
  tokens: null,
  cost: null,
  blocked: null,
  duration_ms: null,
  tokens_high: false,
  duration_high: false,
  tools: [],
});
const station = (results: ("success" | "failure" | "other")[] | null): StationView => ({
  station: "實作",
  visited: true,
  current: true,
  skill: "fac-implement",
  label_events: [],
  comments: [],
  dispatch: null,
  trace: results === null ? null : { rounds: results.map(round), summary: {} as never, repeated_failure: false },
});
const taskWith = (results: ("success" | "failure" | "other")[] | null): Task =>
  ({ number: 202, title: "t", line: { stations: [station(results)] } }) as unknown as Task;

const loaded = (result: ContainersResult, stale: string | null = null): ContainersState => ({ phase: "loaded", result, stale });
const ok = (containers: ContainerView[]): ContainersState => loaded({ status: "ok", containers });
const draw = (task: Task, state: ContainersState): string => render(<GateContainerAlertView task={task} state={state} />);

// 每一種狀況那一行的圖示類別。標題那一個與 ContainerCard 的不算。
const rowIcons = (html: string): string[] =>
  [...html.matchAll(/data-alert-kind="[^"]*"[\s\S]*?<svg[^>]*class="[^"]*?(tabler-icon-[a-z-]+)/g)].map((m) => m[1]!);

describe("GateContainerAlertView", () => {
  it("沒有狀況時渲染結果是空的，沒有任何節點", () => {
    expect(draw(taskWith(["success"]), ok([view({ state: "running" })]))).toBe("");
    expect(draw(taskWith(null), { phase: "loading" })).toBe("");
  });

  it("容器失敗：✕ 與「容器失敗」，列出容器名稱，有 ContainerCard", () => {
    const html = draw(taskWith(null), ok([view()]));
    expect(html).toContain("容器有狀況");
    expect(html).toContain("容器失敗");
    expect(rowIcons(html)).toEqual(["tabler-icon-x"]);
    expect(html).not.toContain('<span aria-hidden="true">✕ </span>');
    expect(html).toContain("fac-fac-implement-202-143012");
    expect(html).toContain("container-card");
    expect(html).not.toContain("讀不到 Docker");
  });

  it("讀不到 Docker：! 與「這不等於容器正常」，帶原因", () => {
    const html = draw(taskWith(null), loaded({ status: "unreadable", reason: "socket 連不上" }));
    expect(html).toContain("讀不到 Docker");
    expect(html).toContain("socket 連不上");
    expect(html).toContain("這不等於容器正常");
    expect(rowIcons(html)).toEqual(["tabler-icon-alert-circle"]);
  });

  it("第 N 輪失敗：↻ 與輪數、站、取自動作紀錄", () => {
    const html = draw(taskWith(["failure", "failure"]), ok([view({ state: "running" })]));
    expect(html).toContain("第 2 輪失敗");
    expect(html).not.toContain("↻");
    expect(rowIcons(html)).toEqual(["tabler-icon-refresh"]);
    expect(html).toContain("fac-implement");
    expect(html).toContain("取自動作紀錄");
  });

  it("多條同時成立時每條都在，副標題用「、」連起來", () => {
    // gateAlerts 的容器失敗與讀不到互斥（stale 取代容器失敗），所以同時成立的組合是「讀不到、第 N 輪失敗」或「容器失敗、第 N 輪失敗」
    const a = draw(taskWith(["failure"]), loaded({ status: "ok", containers: [view()] }, "斷線了"));
    expect(a).toContain("讀不到 Docker、第 1 輪失敗");
    expect(a).toContain("斷線了");
    const b = draw(taskWith(["failure"]), ok([view()]));
    expect(b).toContain("容器失敗、第 1 輪失敗");
  });

  it("只有第三種而且沒有容器：有那句話，沒有 log 區", () => {
    const html = draw(taskWith(["failure"]), ok([]));
    expect(html).toContain("這一輪的容器已經不在，log 在任務頁看存下來的檔案");
    expect(html).not.toContain("log-view");
    expect(html).not.toContain("container-card");
  });

  it("loading 時不出現「沒有容器」那句話", () => {
    const html = draw(taskWith(["failure"]), { phase: "loading" });
    expect(html).toContain("第 1 輪失敗");
    expect(html).not.toContain("容器已經不在");
    expect(html).not.toContain("沒有容器");
  });

  it("<script> 字樣以文字出現，DOM 裡沒有 script 元素", () => {
    const html = draw(
      taskWith(null),
      ok([view({ log: { status: "ok", lines: [{ at: null, text: "<script>alert(1)</script>" }], total: 1, total_exceeds: false } })]),
    );
    expect(html).toContain(esc("<script>alert(1)</script>"));
    expect(html).not.toContain("<script");
  });

  it("整塊沒有 button 元素，有連結，有來源說明", () => {
    const html = draw(taskWith(["failure"]), ok([view()]));
    expect(html.replace(/<button[^>]*help-button[^>]*>[\s\S]*?<\/button>/g, "")).not.toContain("<button");
    expect(html).toContain('href="#/task/202"');
    expect(html).toContain('data-block-target="container"');
    expect(html).toContain("來自 Docker，不是 GitHub");
  });

  it("紅色虛線框用 class，不寫死色碼", () => {
    const html = draw(taskWith(["failure"]), ok([]));
    expect(html).toContain("gate-alert");
    expect(html).not.toMatch(/style="[^"]*#[0-9a-fA-F]{3,6}/);
  });

  it("讀容器失敗（unreadable）不丟例外", () => {
    expect(() => draw(taskWith(null), loaded({ status: "unreadable", reason: "x" }))).not.toThrow();
  });
});
