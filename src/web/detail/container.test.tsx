import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { ContainersResult, ContainerView, LogLine, StationView, Task } from "../../shared/model.ts";
import { TestShell } from "../testing.tsx";
import { ContainerCard, formatElapsed } from "./ContainerCard.tsx";
import { ContainerSlotView } from "./ContainerSlot.tsx";
import { isPinnedToBottom, LogView } from "./LogView.tsx";
import type { ContainersState } from "./useContainers.ts";

const render = (el: ReactNode): string => renderToStaticMarkup(<TestShell>{el}</TestShell>);
const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const lines = (n: number): LogLine[] => Array.from({ length: n }, (_, i) => ({ at: null, text: `行 ${i}` }));
const view = (over: Partial<ContainerView> = {}): ContainerView => ({
  name: "fac-fac-implement-59-143012",
  skill: "fac-implement",
  station: "實作",
  state: "running",
  started_at: "2026-12-05T14:30:12Z",
  elapsed_s: 760,
  log: { status: "ok", lines: lines(3), total: 3, total_exceeds: false },
  ...over,
});

function station(over: Partial<StationView>): StationView {
  return {
    station: "實作",
    visited: true,
    current: true,
    skill: "fac-implement",
    label_events: [],
    comments: [],
    dispatch: null,
    trace: null,
    ...over,
  };
}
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
const trace = (results: ("success" | "failure" | "other")[]): StationView["trace"] => ({
  rounds: results.map(round),
  summary: {} as never,
  repeated_failure: false,
});
const taskWith = (stations: StationView[]): Task =>
  ({ number: 59, title: "t", line: { stations } }) as unknown as Task;

const loaded = (result: ContainersResult, stale: string | null = null): ContainersState => ({ phase: "loaded", result, stale });
const noHelp = (html: string): string => html.replace(/<button[^>]*help-button[^>]*>[\s\S]*?<\/button>/g, "");
const slot = (state: ContainersState, task: Task = taskWith([])): string => render(<ContainerSlotView task={task} state={state} />);

describe("LogView（R3.5–R3.9）", () => {
  it("<script> 字樣以文字出現，DOM 裡沒有 script 元素", () => {
    const html = render(<LogView name="a" log={{ status: "ok", lines: [{ at: null, text: "<script>alert(1)</script>" }], total: 1, total_exceeds: false }} />);
    expect(html).toContain(esc("<script>alert(1)</script>"));
    expect(html).not.toContain("<script");
    expect(html).not.toContain("dangerouslySetInnerHTML");
  });
  it("log 容器的樣式含 overflow-wrap、固定高度、自己捲動、等寬", () => {
    const html = render(<LogView name="a" log={{ status: "ok", lines: lines(1), total: 1, total_exceeds: false }} />);
    const style = /role="log"[^>]*style="([^"]*)"|style="([^"]*)"[^>]*role="log"/.exec(html);
    const s = style?.[1] ?? style?.[2] ?? "";
    expect(s).toContain("overflow-wrap:anywhere");
    expect(s).toContain("white-space:pre-wrap");
    expect(s).toMatch(/height:\d+/);
    expect(s).toMatch(/overflow(-y)?:(auto|scroll)/);
    expect(s).toContain("monospace");
  });
  it("時間欄用 formatTime；沒有時間就空著", () => {
    const html = render(
      <LogView
        name="a"
        log={{ status: "ok", lines: [{ at: "2026-12-05T14:30:12Z", text: "x" }, { at: null, text: "y" }], total: 2, total_exceeds: false }}
      />,
    );
    expect(html).toContain("2026-12-05 14:30");
    expect(html).toContain('data-log-at=""');
  });
  it("log 空：看得到「還沒有輸出」", () => {
    expect(render(<LogView name="a" log={{ status: "ok", lines: [], total: 0, total_exceeds: false }} />)).toContain("還沒有輸出");
  });
  it("超過 200 行：標「只顯示最後 200 行，共 N 行」", () => {
    const html = render(<LogView name="a" log={{ status: "ok", lines: lines(200), total: 350, total_exceeds: false }} />);
    expect(html).toContain("只顯示最後 200 行，共 350 行");
  });
  it("total_exceeds：標明行數不只 N", () => {
    const html = render(<LogView name="a" log={{ status: "ok", lines: lines(200), total: 1000, total_exceeds: true }} />);
    expect(html).toContain("只顯示最後 200 行，共不只 1000 行");
  });
  it("剛好 200 行不標截斷", () => {
    const html = render(<LogView name="a" log={{ status: "ok", lines: lines(200), total: 200, total_exceeds: false }} />);
    expect(html).not.toContain("只顯示最後");
  });
  it("log 讀不到：寫原因", () => {
    expect(render(<LogView name="a" log={{ status: "unreadable", reason: "No such container" }} />)).toContain("No such container");
  });
});

describe("isPinnedToBottom（R3.7）", () => {
  it("貼底", () => expect(isPinnedToBottom({ scrollTop: 740, clientHeight: 260, scrollHeight: 1000 })).toBe(true));
  it("離底剛好 8 像素：算貼底", () => expect(isPinnedToBottom({ scrollTop: 732, clientHeight: 260, scrollHeight: 1000 })).toBe(true));
  it("離底超過 8 像素：不算", () => expect(isPinnedToBottom({ scrollTop: 731, clientHeight: 260, scrollHeight: 1000 })).toBe(false));
});

describe("ContainerCard（R1.4、R1.5、R5.2、R5.3、R5.6）", () => {
  it("進行中：播放圖示加「進行中」，名稱、站、跑了多久", () => {
    const html = render(<ContainerCard container={view()} />);
    expect(html).toContain("tabler-icon-player-play");
    expect(html).not.toContain("▶");
    expect(html).toContain("進行中");
    expect(html).not.toContain("跑中");
    expect(html).toContain("fac-fac-implement-59-143012");
    expect(html).toContain("實作");
    expect(html).toContain(formatElapsed(760));
  });
  it("失敗：叉圖示加「失敗」", () => {
    const html = render(<ContainerCard container={view({ state: "failed" })} />);
    expect(html).toContain("tabler-icon-x");
    expect(html).not.toContain("✕");
    expect(html).toContain("失敗");
  });
  it("station 是 null：顯示 skill 原文", () => {
    expect(render(<ContainerCard container={view({ station: null, skill: "fac-weird" })} />)).toContain("fac-weird");
  });
  it("elapsed_s 是 null：顯示「沒有」", () => {
    expect(render(<ContainerCard container={view({ elapsed_s: null })} />)).toContain("沒有");
  });
  it("卡裡沒有 button 元素", () => {
    expect(render(<ContainerCard container={view()} />)).not.toContain("<button");
  });
  it("formatElapsed", () => {
    expect(formatElapsed(1)).toBe("1 秒");
    expect(formatElapsed(58)).toBe("58 秒");
    expect(formatElapsed(180)).toBe("3 分");
    expect(formatElapsed(760)).toBe("12 分 40 秒");
    expect(formatElapsed(3600)).toBe("1 時");
    expect(formatElapsed(3725)).toBe("1 時 2 分 5 秒");
  });
  it("log 讀不到的卡看得到原因，另一張卡的 log 照常", () => {
    const html = render(
      <>
        <ContainerCard container={view({ name: "bad", log: { status: "unreadable", reason: "gone" } })} />
        <ContainerCard container={view({ name: "good", log: { status: "ok", lines: [{ at: null, text: "還活著" }], total: 1, total_exceeds: false } })} />
      </>,
    );
    expect(html).toContain("gone");
    expect(html).toContain("bad");
    expect(html).toContain("還活著");
  });
});

describe("ContainerSlot 六種狀態（R1、R5）", () => {
  it("第一次讀之前：畫占位，不寫正在讀容器，不寫沒有容器", () => {
    const html = slot({ phase: "loading" });
    expect(html).not.toContain("正在讀容器");
    expect(html).toContain('role="status"');
    expect(html).toContain("skel");
    expect(html).not.toContain("沒有容器在跑");
  });
  it("標題是主加副，並標明來源", () => {
    const html = slot(loaded({ status: "ok", containers: [view()] }));
    expect(html).toContain('class="heading-title">container<');
    expect(html).toContain("來自 Docker，不是 GitHub");
  });
  it("跑中：副標題「1 個容器在跑」", () => {
    const html = slot(loaded({ status: "ok", containers: [view()] }));
    expect(html).toContain("1 個容器在跑");
    expect(html).toContain("fac-fac-implement-59-143012");
  });
  it("兩個一起跑：每一個都列出", () => {
    const html = slot(loaded({ status: "ok", containers: [view({ name: "one" }), view({ name: "two", skill: "fac-review", station: "審查" })] }));
    expect(html).toContain("2 個容器在跑");
    expect(html).toContain("one");
    expect(html).toContain("two");
  });
  it("只數跑中的", () => {
    const html = slot(loaded({ status: "ok", containers: [view({ name: "one" }), view({ name: "two", state: "failed" })] }));
    expect(html).toContain("1 個容器在跑");
  });
  it("log 空：還沒有輸出", () => {
    const html = slot(loaded({ status: "ok", containers: [view({ log: { status: "ok", lines: [], total: 0, total_exceeds: false } })] }));
    expect(html).toContain("還沒有輸出");
  });
  it("零個容器：副標題「沒有容器在跑」，不再說跑完的容器不留 log", () => {
    const html = slot(loaded({ status: "ok", containers: [] }));
    expect(html).toContain('class="heading-sub">沒有容器在跑<');
    expect(html).not.toContain("container-name");
    expect(html).not.toContain("跑完的容器不留 log");
  });
  it("讀不到 Docker：紅色 ! 加原因，說明不等於沒有，而且沒有「沒有容器在跑」", () => {
    const html = slot(loaded({ status: "unreadable", reason: "連不上 Docker" }));
    expect(html).toContain("讀不到 Docker");
    expect(html).toContain("!");
    expect(html).toContain("連不上 Docker");
    expect(html).toContain("這不等於沒有容器在跑");
    expect(html.replace("這不等於沒有容器在跑", "")).not.toContain("沒有容器在跑");
  });
  it("展示版不提供：只寫「展示版不提供」，沒有讀不到 Docker、沒有紅色 !、沒有「沒有容器在跑」", () => {
    const html = slot({ phase: "removed" });
    expect(html).toContain("展示版不提供");
    expect(html).not.toContain("讀不到 Docker");
    expect(html).not.toContain("container-icon bad");
    expect(html).not.toContain("沒有容器在跑");
    expect(html).not.toContain("HTTP");
  });
  it("輪詢失敗：舊的卡還在，標題標讀不到 Docker，沒有「沒有容器在跑」", () => {
    const html = slot(loaded({ status: "ok", containers: [view({ name: "old-card" })] }, "boom"));
    expect(html).toContain("old-card");
    expect(html).toContain('class="heading-sub">讀不到 Docker<');
    expect(html).toContain("boom");
    expect(html.replace("這不等於沒有容器在跑", "")).not.toContain("沒有容器在跑");
  });
  it("log 讀不到：卡照樣列出，寫原因", () => {
    const html = slot(loaded({ status: "ok", containers: [view({ log: { status: "unreadable", reason: "log 壞了" } })] }));
    expect(html).toContain("fac-fac-implement-59-143012");
    expect(html).toContain("log 壞了");
  });
  it("ContainerSlot 的輸出裡沒有 button，每一種狀態都是", () => {
    const states: ContainersState[] = [
      { phase: "loading" },
      loaded({ status: "ok", containers: [] }),
      loaded({ status: "ok", containers: [view(), view({ state: "failed" })] }),
      loaded({ status: "unreadable", reason: "x" }),
    ];
    for (const s of states) expect(noHelp(slot(s))).not.toContain("<button");
  });
});

describe("最後一輪的結果（R1.10）", () => {
  const empty = loaded({ status: "ok", containers: [] });
  it("成功", () => {
    const html = slot(empty, taskWith([station({ trace: trace(["failure", "success"]) })]));
    expect(html).toContain("最後一輪：fac-implement，成功");
  });
  it("失敗", () => {
    const html = slot(empty, taskWith([station({ trace: trace(["success", "failure"]) })]));
    expect(html).toContain("最後一輪：fac-implement，失敗");
  });
  it("other：不顯示這一行", () => {
    expect(slot(empty, taskWith([station({ trace: trace(["success", "other"]) })]))).not.toContain("最後一輪");
  });
  it("沒有動作紀錄：不顯示這一行", () => {
    expect(slot(empty, taskWith([station({ trace: null })]))).not.toContain("最後一輪");
  });
  it("沒有現在的站：不顯示這一行", () => {
    expect(slot(empty, taskWith([station({ current: false, trace: trace(["success"]) })]))).not.toContain("最後一輪");
  });
  it("有容器在跑時不顯示這一行", () => {
    const html = slot(loaded({ status: "ok", containers: [view()] }), taskWith([station({ trace: trace(["success"]) })]));
    expect(html).not.toContain("最後一輪");
  });
});
