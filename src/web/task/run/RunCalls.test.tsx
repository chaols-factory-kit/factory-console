// @vitest-environment jsdom
import { MantineProvider } from "@mantine/core";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { RunCall, RunGap, RunRecord, RunSaid, RunStep } from "../../../shared/run-record.ts";
import { cleanupTestRoots, createTestRoot } from "../../testRoots.ts";
import { RunCalls } from "./RunCalls.tsx";

beforeAll(() => {
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
});

const call = (over: Partial<RunCall> = {}): RunCall => ({ name: "Bash", input: '{"command":"ls"}', status: "ok", error: null, started_at_ms: null, duration_ms: null, ...over });
const step = (calls: RunCall[], over: Partial<RunStep> = {}): RunStep => ({ calls, tokens: null, cost_usd: null, cost_approx: true, ...over });
const record = (over: Partial<RunRecord> = {}): RunRecord => ({
  station: "實作",
  started_at: "2026-12-01T01:00:00Z",
  model: "Sonnet 5.5",
  outcome: "success",
  summary: "做完了",
  total: { cost_usd: 0.31, duration_ms: 1000, tokens: { input: 1, output: 2, cache_read: 3, cache_creation: 4 } },
  alive: "gone",
  source: "files",
  steps: [],
  docker_lines: null,
  ...over,
});

async function render(steps: RunStep[], rec?: RunRecord | null): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(
      <MantineProvider>
        <RunCalls steps={steps} {...(rec === undefined ? {} : { record: rec })} />
      </MantineProvider>,
    );
  });
  return host;
}
const click = async (el: Element): Promise<void> => {
  await act(async () => {
    (el as HTMLElement).click();
  });
};
const rows = (h: HTMLElement): Element[] => [...h.querySelectorAll(".run-call")];
const head = (row: Element): HTMLElement => row.querySelector<HTMLElement>(".run-call-head")!;
const button = (h: HTMLElement, text: string | RegExp): HTMLElement =>
  [...h.querySelectorAll<HTMLElement>("button")].find((b) => (typeof text === "string" ? b.textContent === text : text.test(b.textContent ?? "")))!;
const buttons = (h: HTMLElement, text: string): HTMLElement[] => [...h.querySelectorAll<HTMLElement>("button")].filter((b) => b.textContent === text);
const chips = (h: HTMLElement): string[] => [...h.querySelectorAll(".run-filter-chip")].map((c) => c.textContent ?? "");

// n 個動作：第 i 個動詞照 verbs 輪流，名字帶序號好看順序。
const nCalls = (n: number, over: (i: number) => Partial<RunCall> = () => ({})): RunCall[] =>
  Array.from({ length: n }, (_, i) => call({ name: i % 3 === 0 ? "Bash" : i % 3 === 1 ? "Read" : "Edit", input: JSON.stringify({ command: `c${i}`, file_path: `f${i}` }), ...over(i) }));

describe("RunCalls 縮起與展開", () => {
  it("預設縮成一條，沒有 details，沒有任何列", async () => {
    const h = await render([step(nCalls(5))], record());
    const open = button(h, "展開動作");
    expect(open.getAttribute("aria-expanded")).toBe("false");
    expect(h.querySelector("details")).toBeNull();
    expect(rows(h)).toHaveLength(0);
  });

  it("點開由舊到新，上下各一條收起；再點縮回；沒有看前面", async () => {
    const h = await render([step(nCalls(26))], record());
    await click(button(h, "展開動作"));
    expect(rows(h)).toHaveLength(26);
    expect(rows(h)[0]!.textContent).toContain("c0");
    expect(rows(h)[25]!.textContent).toContain("f25");
    expect(buttons(h, "收起動作")).toHaveLength(2);
    expect(h.textContent).not.toContain("看前面");
    const section = h.querySelector(".run-calls")!;
    const list = h.querySelector(".run-call-list")!;
    const kids = [...section.children].filter((k) => !k.classList.contains("run-last-said"));
    expect(kids.at(-1)?.textContent).toBe("收起動作");
    expect(list.nextElementSibling?.textContent).toBe("收起動作");
    // 上面那一條在列表之前，中間可以夾篩選。
    expect(kids.filter((k) => k.textContent === "收起動作" && kids.indexOf(k) < kids.indexOf(list))).toHaveLength(1);
    await click(buttons(h, "收起動作")[1]!);
    expect(rows(h)).toHaveLength(0);
    expect(button(h, "展開動作")).toBeDefined();
  });
});

describe("RunCalls 篩選", () => {
  it("12 個沒有篩選，13 個有", async () => {
    const h12 = await render([step(nCalls(12))], record());
    await click(button(h12, "展開動作"));
    expect(h12.querySelector(".run-filter")).toBeNull();
    document.body.innerHTML = "";
    const h13 = await render([step(nCalls(13))], record());
    expect(h13.querySelector(".run-filter")).toBeNull();
    await click(button(h13, "展開動作"));
    expect(h13.querySelector(".run-filter")).not.toBeNull();
  });

  it("數量與排序：全部、失敗、動詞由多到少，同數量照先後；篩選後照樣由舊到新", async () => {
    // 15 個：Bash 5（0,3,6,9,12）、Read 5（1,4,7,10,13）、Edit 5（2,5,8,11,14）；再讓 Edit 多一個。
    const calls = nCalls(15, (i) => (i === 3 ? { status: "failed" as const } : {}));
    calls.push(call({ name: "Edit", input: '{"file_path":"x"}' }));
    const h = await render([step(calls)], record());
    await click(button(h, "展開動作"));
    expect(chips(h)).toEqual(["全部 16", "失敗 1", "改 6", "指令 5", "讀 5"]);
    await click(button(h, "讀 5"));
    expect(rows(h)).toHaveLength(5);
    expect(rows(h)[0]!.textContent).toContain("f1");
    expect(rows(h)[4]!.textContent).toContain("f13");
    expect(buttons(h, "收起動作")).toHaveLength(2);
  });

  it("沒有失敗不放「失敗」", async () => {
    const h = await render([step(nCalls(13))], record());
    await click(button(h, "展開動作"));
    expect(chips(h).some((c) => c.startsWith("失敗"))).toBe(false);
  });

  it("點「N 個失敗」：13 個以上展開並只看失敗", async () => {
    Element.prototype.scrollIntoView = vi.fn();
    const calls = nCalls(13, (i) => (i === 2 || i === 9 ? { status: "failed" as const } : {}));
    const h = await render([step(calls)], record());
    await click(h.querySelector<HTMLElement>(".run-failed-count")!);
    expect(rows(h)).toHaveLength(2);
    expect(rows(h).every((r) => r.getAttribute("data-status") === "failed")).toBe(true);
    expect(h.querySelector(".run-filter-chip[aria-pressed=true]")?.textContent).toBe("失敗 2");
  });

  it("點「N 個失敗」：12 個以內只展開，不篩", async () => {
    Element.prototype.scrollIntoView = vi.fn();
    const calls = nCalls(12, (i) => (i === 2 ? { status: "failed" as const } : {}));
    const h = await render([step(calls)], record());
    await click(h.querySelector<HTMLElement>(".run-failed-count")!);
    expect(rows(h)).toHaveLength(12);
    expect(h.querySelector(".run-filter")).toBeNull();
  });

  it("沒有失敗，總覽沒有失敗數按鈕", async () => {
    const h = await render([step([call()])], record());
    expect(h.querySelector(".run-failed-count")).toBeNull();
    expect(h.querySelector(".run-overview-line")?.textContent).toContain("1 個動作");
  });
});

describe("RunCalls 一列", () => {
  const expandOne = async (c: RunCall, s: Partial<RunStep> = {}): Promise<{ h: HTMLElement; row: Element }> => {
    const h = await render([step([c], s)], record());
    await click(button(h, "展開動作"));
    return { h, row: rows(h)[0]! };
  };

  it("由左到右：開始時間、動詞、目標、失敗、花多久、費用；沒有編號", async () => {
    const t = new Date(2026, 11, 24, 14, 42, 14).getTime();
    const { row } = await expandOne(
      call({ name: "Read", input: '{"file_path":"CONTEXT.md"}', status: "failed", error: { kind: "text", text: "壞" }, started_at_ms: t, duration_ms: 68_000 }),
      { cost_usd: 0.04 },
    );
    const cells = [...head(row).children].map((c) => c.className.split(" ")[0]);
    expect(cells).toEqual(["run-call-time", "run-call-verb", "run-call-target", "run-call-mark", "run-call-dur", "run-call-cost"]);
    expect(row.querySelector(".run-call-time")?.textContent).toBe("14:42:14");
    expect(row.querySelector(".run-call-verb")?.textContent).toBe("讀");
    expect(row.querySelector(".run-call-target")?.textContent).toBe("CONTEXT.md");
    expect(row.querySelector(".run-call-mark")?.textContent).toContain("失敗");
    expect(row.querySelector(".run-call-dur")?.textContent).toBe("1m8s");
    expect(row.querySelector(".run-call-cost")?.textContent).toBe("~$0.04");
    expect(row.querySelector(".run-call-n")).toBeNull();
  });

  it("慢與貴的格有 data-warn，一般的沒有", async () => {
    const slow = await expandOne(call({ duration_ms: 60_000 }), { cost_usd: 0.06 });
    expect(slow.row.querySelector(".run-call-dur")?.hasAttribute("data-warn")).toBe(true);
    expect(slow.row.querySelector(".run-call-cost")?.hasAttribute("data-warn")).toBe(true);
    document.body.innerHTML = "";
    const fast = await expandOne(call({ duration_ms: 59_000 }), { cost_usd: 0.05 });
    expect(fast.row.querySelector(".run-call-dur")?.hasAttribute("data-warn")).toBe(false);
    expect(fast.row.querySelector(".run-call-cost")?.hasAttribute("data-warn")).toBe(false);
  });

  it("費用只在一次回應的第一列", async () => {
    const h = await render([step([call(), call()], { cost_usd: 0.04 })], record());
    await click(button(h, "展開動作"));
    expect(rows(h)[0]!.querySelector(".run-call-cost")?.textContent).toBe("~$0.04");
    expect(rows(h)[1]!.querySelector(".run-call-cost")?.textContent).toBe("");
  });

  it("成功列預設收合，點開多一行 token 行，再點縮回", async () => {
    const { row } = await expandOne(call({ name: "Read", input: '{"file_path":"CONTEXT.md"}' }), {
      tokens: { input: 7, output: 244, cache_read: 99999, cache_creation: 14_600 },
      cost_usd: 0.04,
    });
    expect(head(row).getAttribute("aria-expanded")).toBe("false");
    expect(row.querySelector(".run-call-tokens")).toBeNull();
    await click(head(row));
    expect(row.querySelector(".run-call-tokens")?.textContent).toContain("token +");
    expect(row.querySelector(".run-call-tokens")?.textContent).toContain("~$0.04");
    expect(row.querySelector(".run-call-input")?.textContent).toBe('{"file_path":"CONTEXT.md"}');
    await click(head(row));
    expect(head(row).getAttribute("aria-expanded")).toBe("false");
  });

  it("token 讀不到就沒有那一行", async () => {
    const { row } = await expandOne(call());
    await click(head(row));
    expect(row.querySelector(".run-call-tokens")).toBeNull();
  });

  it("失敗列預設展開並顯示錯誤文字，可以收合", async () => {
    const { h, row } = await expandOne(call({ status: "failed", error: { kind: "text", text: "壞了 exit 1" } }));
    expect(head(row).getAttribute("aria-expanded")).toBe("true");
    expect(h.querySelector(".run-call-error")?.textContent).toBe("壞了 exit 1");
    await click(head(row));
    expect(head(rows(h)[0]!).getAttribute("aria-expanded")).toBe("false");
  });

  it("not-saved 寫沒有存錯誤訊息", async () => {
    const { h } = await expandOne(call({ status: "failed", error: { kind: "not-saved" } }));
    expect(h.querySelector(".run-call-error")?.textContent).toBe("沒有存錯誤訊息");
  });

  it("被擋列寫被擋，data-status 與失敗不同", async () => {
    const h = await render([step([call({ status: "blocked" }), call({ status: "failed" })])]);
    await click(button(h, "展開動作"));
    const [blocked, failed] = rows(h);
    expect(blocked!.textContent).toContain("被擋");
    expect(blocked!.textContent).not.toContain("失敗");
    expect(blocked!.getAttribute("data-status")).not.toBe(failed!.getAttribute("data-status"));
  });

  it("內容當純文字", async () => {
    const { h } = await expandOne(call({ status: "failed", input: "<b>x</b>", error: { kind: "text", text: "<i>e</i>" } }));
    expect(h.querySelector(".run-call b")).toBeNull();
    expect(h.querySelector(".run-call i")).toBeNull();
    expect(h.querySelector(".run-call-input")?.textContent).toBe("<b>x</b>");
  });
});

describe("RunCalls 縮著時留一列", () => {
  it("跑著：下面留進行中那一列，沒有費用", async () => {
    const h = await render(
      [step([call(), call({ status: "pending" })], { cost_usd: 0.09 })],
      record({ alive: "running", outcome: null }),
    );
    expect(rows(h)).toHaveLength(1);
    expect(rows(h)[0]!.textContent).toContain("進行中");
    expect(rows(h)[0]!.querySelector(".run-call-cost")?.textContent).toBe("");
    expect(h.textContent).toContain("展開動作");
  });

  it("跑著而最後一個不是 pending：留最後一列", async () => {
    const h = await render([step([call({ input: '{"command":"a"}' }), call({ input: '{"command":"b"}' })])], record({ alive: "running", outcome: null }));
    expect(rows(h)).toHaveLength(1);
    expect(rows(h)[0]!.textContent).toContain("b");
  });

  it("展開時不重複畫那一列", async () => {
    const h = await render([step([call(), call({ status: "pending" })])], record({ alive: "running", outcome: null }));
    await click(button(h, "展開動作"));
    expect(rows(h)).toHaveLength(2);
  });

  it("失敗輪：留最後一列", async () => {
    const h = await render(
      [step([call(), call({ status: "failed", error: { kind: "text", text: "停在這" } })], { cost_usd: 0.04 })],
      record({ outcome: "failure" }),
    );
    expect(rows(h)).toHaveLength(1);
    expect(rows(h)[0]!.getAttribute("data-status")).toBe("failed");
    expect(rows(h)[0]!.querySelector(".run-call-cost")?.textContent).toBe("");
  });

  it("做完而且成功：縮著沒有任何列", async () => {
    const h = await render([step([call()])], record());
    expect(rows(h)).toHaveLength(0);
  });
});

describe("RunCalls 空與其他", () => {
  it("沒有動作而跑著：工人起來了，還沒有動作", async () => {
    const h = await render([], record({ alive: "running", outcome: null, summary: null }));
    expect(h.textContent).toContain("工人起來了，還沒有動作");
    expect(h.textContent).not.toContain("這一輪沒有存動作");
  });

  it("沒有動作而非跑著：這一輪沒有存動作", async () => {
    const h = await render([]);
    expect(h.textContent).toContain("這一輪沒有存動作");
  });

  it("有帶 record 才畫總覽；工人最後說由 RunLastSaid 畫", async () => {
    const without = await render([step([call()])]);
    expect(without.textContent).not.toContain("工人最後說");
    expect(without.querySelector(".run-overview-line")).toBeNull();
    document.body.innerHTML = "";
    const h = await render([step([call()])], record());
    expect(h.querySelector(".run-overview-line")?.textContent).toContain("Sonnet 5.5");
    expect(h.querySelector(".run-summary-text")).toBeNull();
  });

  it("跑著（outcome null）不畫工人最後說", async () => {
    const h = await render([step([call()])], record({ alive: "running", outcome: null }));
    expect(h.textContent).not.toContain("工人最後說");
    expect(h.textContent).toContain("token 還在算");
  });
});

describe("RunCalls 空檔時間", () => {
  const cmds = (...names: string[]): RunCall[] => names.map((n) => call({ input: JSON.stringify({ command: n }) }));
  const said = (after_calls: number, text: string): RunSaid => ({ at_ms: null, text, after_calls });
  const prep = (after_calls: number, said_before = 0): RunGap => ({ kind: "prep", duration_ms: 12_000, after_calls, said_before });
  const wait = (after_calls: number, said_before = 0): RunGap => ({ kind: "wait", duration_ms: 581_000, after_calls, said_before });
  const times = { wait_ms: 1_320_000, action_ms: 960_000, prep_ms: 840_000 };
  const TIMES = "等背景 22m · 動作 16m · 準備 14m";
  // 清單每一列：動作寫目標，說的話寫「說:第一行」，空檔與轉圈寫整列的字。
  const order = (h: HTMLElement): string[] =>
    [...h.querySelectorAll(".run-call-list > li")].map((li) =>
      li.hasAttribute("data-gap")
        ? (li.textContent ?? "")
        : `${li.classList.contains("run-said") ? "說:" : ""}${li.querySelector(".run-call-target")?.textContent ?? ""}`,
    );
  const running = (over: Partial<RunRecord> = {}): RunRecord => record({ alive: "running", outcome: null, summary: null, ...over });
  const expand = async (steps: RunStep[], rec: RunRecord): Promise<HTMLElement> => {
    const h = await render(steps, rec);
    await click(button(h, "展開動作"));
    return h;
  };

  it("空檔插在「工人說」下面；同一段兩種都有時等背景在前", async () => {
    const h = await expand([step(cmds("a", "b"))], record({ said: [said(1, "停一下")], gaps: [wait(1, 1), prep(1, 1)] }));
    expect(order(h)).toEqual(["a", "說:停一下", "等背景工作9m41s", "準備下一步12s", "b"]);
  });

  it("那一次沒有「工人說」也寫在原位", async () => {
    const h = await expand([step(cmds("a", "b"))], record({ gaps: [wait(1)] }));
    expect(order(h)).toEqual(["a", "等背景工作9m41s", "b"]);
  });

  it("空檔那一行不能點，沒有開始時間與費用", async () => {
    const h = await expand([step(cmds("a", "b"), { cost_usd: 0.09 })], record({ gaps: [prep(1)] }));
    const row = h.querySelector("li[data-gap]")!;
    expect(row.querySelector("button")).toBeNull();
    expect(row.querySelector(".run-call-time")).toBeNull();
    expect(row.textContent).toBe("準備下一步12s");
    expect(row.querySelector("[data-warn]")).toBeNull();
    expect(row.classList.contains("run-call")).toBe(false);
  });

  it("篩選不是「全部」：沒有空檔；切回「全部」又有", async () => {
    const calls = nCalls(13, (i) => (i === 3 ? { status: "failed" as const } : {}));
    const h = await expand([step(calls)], record({ gaps: [prep(4)] }));
    expect(h.querySelectorAll("li[data-gap]")).toHaveLength(1);
    await click(button(h, /^失敗/));
    expect(h.querySelectorAll("li[data-gap]")).toHaveLength(0);
    await click(button(h, /^讀/));
    expect(h.querySelectorAll("li[data-gap]")).toHaveLength(0);
    await click(button(h, /^全部/));
    expect(h.querySelectorAll("li[data-gap]")).toHaveLength(1);
  });

  it("「N 個動作」、篩選數量與要不要出現篩選，跟沒有空檔時一樣", async () => {
    const steps = [step(nCalls(13, (i) => (i === 3 ? { status: "failed" as const } : {})))];
    const plain = await expand(steps, record());
    const expected = { chips: chips(plain), overview: plain.querySelector(".run-overview-line")?.textContent };
    document.body.innerHTML = "";
    const h = await expand(steps, record({ gaps: [prep(1), prep(2), wait(3)], times }));
    expect(chips(h)).toEqual(expected.chips);
    expect(h.querySelector(".run-overview-line")?.textContent).toBe(expected.overview);
    expect(expected.overview).toContain("13 個動作");
    document.body.innerHTML = "";
    const twelve = await expand([step(nCalls(12))], record({ gaps: [prep(1), wait(3)] }));
    expect(twelve.querySelector(".run-filter")).toBeNull();
  });

  it("總計在總覽下面，縮著與展開都有", async () => {
    const h = await render([step(cmds("a"))], record({ times }));
    const line = (): Element | null | undefined => h.querySelector(".run-overview-line")?.nextElementSibling;
    expect(line()?.textContent).toBe(TIMES);
    await click(button(h, "展開動作"));
    expect(line()?.textContent).toBe(TIMES);
    expect(h.querySelectorAll(".run-overview-line")).toHaveLength(1);
  });

  it("times 是 null：不寫總計", async () => {
    const h = await render([step(cmds("a"))], record({ times: null }));
    expect(h.textContent).not.toContain("準備 ");
    expect(h.querySelector("[data-part=times]")).toBeNull();
  });

  it("展開：轉圈在清單最下面，不寫秒數", async () => {
    const h = await expand([step(cmds("a", "b"))], running({ idle: "prep" }));
    expect(order(h)).toEqual(["a", "b", "準備下一步"]);
    const last = h.querySelector(".run-call-list > li:last-child")!;
    expect(last.querySelector(".run-call-spin")).not.toBeNull();
  });

  it("縮著：轉圈在留著的那一列下面", async () => {
    const h = await render([step(cmds("a", "b"))], running({ idle: "wait" }));
    expect(order(h)).toEqual(["b", "等背景工作"]);
    expect(h.querySelector(".run-call-list .run-call-spin")).not.toBeNull();
  });

  it("只有「工人說」、沒有動作：照樣寫轉圈", async () => {
    const h = await render([], running({ said: [said(0, "停著")], idle: "wait" }));
    expect(order(h)).toEqual(["等背景工作"]);
  });

  it("idle 是 null：不寫轉圈", async () => {
    const h = await expand([step(cmds("a"))], running({ idle: null }));
    expect(h.querySelectorAll("li[data-gap]")).toHaveLength(0);
  });

  it("篩選不是「全部」：沒有轉圈", async () => {
    const calls = nCalls(13, (i) => (i === 3 ? { status: "failed" as const } : {}));
    const h = await expand([step(calls)], running({ idle: "prep" }));
    await click(button(h, /^失敗/));
    expect(h.querySelectorAll("li[data-gap]")).toHaveLength(0);
  });

  it("沒有動作也沒有「工人說」：照舊只寫「工人起來了，還沒有動作」", async () => {
    const h = await render([], running({ idle: "prep", times }));
    expect(h.querySelector(".run-starting")?.textContent?.trim()).toBe("工人起來了，還沒有動作");
    expect(h.querySelector("li[data-gap]")).toBeNull();
    expect(h.querySelector("[data-part=times]")).toBeNull();
  });
});

describe("RunCalls 工人說", () => {
  const AT = new Date(2026, 11, 26, 0, 42, 50).getTime();
  const said = (after_calls: number, text: string, at_ms: number | null = AT): RunSaid => ({ at_ms, text, after_calls });
  const saidRows = (h: HTMLElement): Element[] => [...h.querySelectorAll(".run-said")];
  // 清單裡的列照畫面上的順序：動作寫它的目標，說的話寫「說:第一行」。
  const order = (h: HTMLElement): string[] =>
    [...h.querySelectorAll(".run-call-list > li")].map((li) =>
      li.classList.contains("run-said") ? `說:${li.querySelector(".run-call-target")?.textContent}` : (li.querySelector(".run-call-target")?.textContent ?? ""),
    );
  const cmds = (...names: string[]): RunCall[] => names.map((n) => call({ input: JSON.stringify({ command: n }) }));
  const expand = async (steps: RunStep[], rec: RunRecord): Promise<HTMLElement> => {
    const h = await render(steps, rec);
    await click(button(h, "展開動作"));
    return h;
  };

  it("照 after_calls 插在動作之間，可以在最前與最後", async () => {
    const h = await expand(
      [step(cmds("a", "b")), step(cmds("c"))],
      record({ said: [said(0, "開工前"), said(2, "停一"), said(3, "停二"), said(3, "停三")] }),
    );
    expect(order(h)).toEqual(["說:開工前", "a", "b", "說:停一", "c", "說:停二", "說:停三"]);
  });

  it("一列由左到右：開始時間、「工人說」、第一行；沒有花多久與費用", async () => {
    const h = await expand([step(cmds("a"), { cost_usd: 0.09 })], record({ said: [said(1, "\n\n先停一下。\n第二行")] }));
    const row = saidRows(h)[0]!;
    const cells = [...head(row).children].map((c) => c.className.split(" ")[0]);
    expect(cells).toEqual(["run-call-time", "run-call-verb", "run-call-target"]);
    expect(row.querySelector(".run-call-time")?.textContent).toBe("00:42:50");
    expect(row.querySelector(".run-call-verb")?.textContent).toBe("工人說");
    expect(row.querySelector(".run-call-target")?.textContent).toBe("先停一下。");
    expect(row.querySelector(".run-call-dur")).toBeNull();
    expect(row.querySelector(".run-call-cost")).toBeNull();
  });

  it("預設收合；點開看全文，Markdown 排好版，看不到「工廠回饋」；再點縮回", async () => {
    const h = await expand([step(cmds("a"))], record({ said: [said(1, "讀完了。\n\n**現況：**\n\n- 一\n\n## 工廠回饋\n\n- 缺：不顯示")] }));
    const row = saidRows(h)[0]!;
    expect(head(row).getAttribute("aria-expanded")).toBe("false");
    expect(row.querySelector(".text")).toBeNull();
    await click(head(row));
    expect(head(row).getAttribute("aria-expanded")).toBe("true");
    expect(row.querySelector(".text strong")?.textContent).toBe("現況：");
    expect(row.querySelector(".text li")?.textContent).toBe("一");
    expect(row.textContent).not.toContain("工廠回饋");
    expect(row.textContent).not.toContain("不顯示");
    await click(head(row));
    expect(row.querySelector(".text")).toBeNull();
  });

  it("去掉「工廠回饋」之後是空的不列，也不算進數量", async () => {
    const h = await expand([step(nCalls(13))], record({ said: [said(1, "## 工廠回饋\n\n- 缺：x"), said(2, "  \n ")] }));
    expect(saidRows(h)).toHaveLength(0);
    expect(chips(h)[0]).toBe("全部 13");
    expect(chips(h).some((c) => c.startsWith("工人說"))).toBe(false);
  });

  it("at_ms 是 null：時間留空，位置不變", async () => {
    const h = await expand([step(cmds("a", "b"))], record({ said: [said(1, "沒時間", null)] }));
    expect(saidRows(h)[0]!.querySelector(".run-call-time")?.textContent).toBe("");
    expect(order(h)).toEqual(["a", "說:沒時間", "b"]);
  });

  it("縮著時說的話跟動作一起收起；留的那一列只留動作", async () => {
    const h = await render(
      [step(cmds("a", "b"))],
      record({ alive: "running", outcome: null, summary: null, said: [said(2, "停著")] }),
    );
    expect(saidRows(h)).toHaveLength(0);
    expect(rows(h)).toHaveLength(1);
    expect(rows(h)[0]!.textContent).toContain("b");
  });

  it("跑著變結束：最近一次從清單消失，出現在「工人最後說」", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createTestRoot(host);
    const steps = [step(cmds("a"))];
    const show = async (rec: RunRecord): Promise<void> => {
      await act(async () => {
        root.render(
          <MantineProvider>
            <RunCalls steps={steps} record={rec} />
          </MantineProvider>,
        );
      });
    };
    await show(record({ alive: "running", outcome: null, summary: null, said: [said(1, "第一次"), said(1, "最近一次")] }));
    await click(button(host, "展開動作"));
    expect(order(host)).toEqual(["a", "說:第一次", "說:最近一次"]);
    expect(host.textContent).not.toContain("工人最後說");
    await show(record({ summary: "最近一次", said: [said(1, "第一次")] }));
    expect(order(host)).toEqual(["a", "說:第一次"]);
    expect(host.querySelector(".run-last-said")?.textContent).toContain("最近一次");
  });

  it("篩選門檻與「全部」算兩種列的合計；總覽只算動作", async () => {
    const h12 = await expand([step(nCalls(10))], record({ said: [said(1, "x"), said(2, "y")] }));
    expect(h12.querySelector(".run-filter")).toBeNull();
    document.body.innerHTML = "";
    const h13 = await expand([step(nCalls(11))], record({ said: [said(1, "x"), said(2, "y")] }));
    expect(chips(h13)[0]).toBe("全部 13");
    expect(h13.querySelector(".run-overview-line")?.textContent).toContain("11 個動作");
  });

  it("「工人說」排在失敗之後、動詞之前；選它只剩說的話", async () => {
    const calls = nCalls(13, (i) => (i === 2 ? { status: "failed" as const } : {}));
    const h = await expand([step(calls)], record({ said: [said(1, "停一"), said(5, "停二")] }));
    expect(chips(h).slice(0, 3)).toEqual(["全部 15", "失敗 1", "工人說 2"]);
    await click(button(h, "工人說 2"));
    expect(order(h)).toEqual(["說:停一", "說:停二"]);
  });

  it("選失敗或某一種動詞時沒有說的話", async () => {
    const calls = nCalls(13, (i) => (i === 2 ? { status: "failed" as const } : {}));
    const h = await expand([step(calls)], record({ said: [said(1, "停一")] }));
    await click(button(h, "失敗 1"));
    expect(saidRows(h)).toHaveLength(0);
    expect(rows(h)).toHaveLength(1);
    await click(button(h, /^讀 /));
    expect(saidRows(h)).toHaveLength(0);
    expect(rows(h).length).toBeGreaterThan(0);
  });

  it("沒有說的話就沒有「工人說」這一項", async () => {
    const h = await expand([step(nCalls(13))], record({ said: [] }));
    expect(chips(h).some((c) => c.startsWith("工人說"))).toBe(false);
  });

  it("只有說的話而沒有動作：照樣列出，不寫沒有動作", async () => {
    for (const rec of [
      record({ said: [said(0, "只說話")] }),
      record({ alive: "running", outcome: null, summary: null, said: [said(0, "只說話")] }),
    ]) {
      const h = await render([], rec);
      expect(h.textContent).not.toContain("這一輪沒有存動作");
      expect(h.textContent).not.toContain("工人起來了");
      await click(button(h, "展開動作"));
      expect(order(h)).toEqual(["說:只說話"]);
      document.body.innerHTML = "";
    }
  });
});

describe("RunCalls 後來過了", () => {
  const at = (h: number, m: number, s: number): number => new Date(2026, 11, 28, h, m, s).getTime();
  // 0、1 沒過，2 是後來過了的那一次，3 到最後都沒過，4 被擋。
  const story = (): RunCall[] => [
    call({ input: '{"command":"t0"}', status: "failed", passed_by: 2, error: { kind: "text", text: "壞一" }, started_at_ms: at(14, 44, 57) }),
    call({ input: '{"command":"t1"}', status: "failed", passed_by: 2, error: { kind: "text", text: "壞二" }, started_at_ms: at(14, 45, 22) }),
    call({ input: '{"command":"t2"}', started_at_ms: at(14, 45, 36) }),
    call({ input: '{"command":"t3"}', status: "failed", error: { kind: "text", text: "壞三" }, started_at_ms: at(14, 47, 10) }),
    call({ input: '{"command":"t4"}', status: "blocked" }),
  ];
  // 超過 12 個，才有篩選。
  const long = (): RunCall[] => [...story(), ...nCalls(10, () => ({ name: "Read", input: '{"file_path":"f"}' }))];

  let scrolled: Element[] = [];
  const watchScroll = (): void => {
    scrolled = [];
    Element.prototype.scrollIntoView = vi.fn(function (this: Element) {
      scrolled.push(this);
    });
  };
  const expand = async (calls: RunCall[], rec: RunRecord = record()): Promise<HTMLElement> => {
    watchScroll();
    const h = await render([step(calls)], rec);
    await click(button(h, "展開動作"));
    return h;
  };
  const mark = (row: Element): Element => row.querySelector(".run-call-mark")!;
  const expanded = (row: Element): string | null => head(row).getAttribute("aria-expanded");
  const next = (row: Element): string | null => row.querySelector(".run-call-next")?.textContent ?? null;
  const framed = (h: HTMLElement): number[] => rows(h).flatMap((r, i) => (r.hasAttribute("data-hit") ? [i] : []));
  const pressed = (h: HTMLElement): string | undefined => h.querySelector(".run-filter-chip[aria-pressed=true]")?.textContent ?? undefined;

  it("later 列寫「沒過，後來過了」，沒有圖示，預設收著", async () => {
    const row = rows(await expand(story()))[0]!;
    expect(row.getAttribute("data-status")).toBe("later");
    expect(mark(row).textContent).toBe("沒過，後來過了");
    expect(mark(row).querySelector("svg")).toBeNull();
    expect(expanded(row)).toBe("false");
    expect(row.querySelector(".run-call-error")).toBeNull();
  });

  it("passed 列寫打勾加「過了，前面 2 次沒過」，預設收著", async () => {
    const row = rows(await expand(story()))[2]!;
    expect(row.getAttribute("data-status")).toBe("passed");
    expect(mark(row).textContent?.trim()).toBe("過了，前面 2 次沒過");
    expect(mark(row).querySelector("svg")).not.toBeNull();
    expect(expanded(row)).toBe("false");
  });

  it("到最後都沒過的照舊：寫「失敗」、攤開、沒有多那一行", async () => {
    const row = rows(await expand(story()))[3]!;
    expect(row.getAttribute("data-status")).toBe("failed");
    expect(mark(row).textContent?.trim()).toBe("失敗");
    expect(expanded(row)).toBe("true");
    expect(next(row)).toBeNull();
  });

  it("點開 later 列：原本內容上面多「後來在 14:45:36 過了」，錯誤訊息照樣有", async () => {
    const h = await expand(story());
    await click(head(rows(h)[0]!));
    const row = rows(h)[0]!;
    expect(next(row)).toBe("後來在 14:45:36 過了");
    expect(row.querySelector(".run-call-body")!.firstElementChild?.className).toContain("run-call-next");
    expect(row.querySelector(".run-call-input")?.textContent).toBe('{"command":"t0"}');
    expect(row.querySelector(".run-call-error")?.textContent).toBe("壞一");
  });

  it("點開 passed 列：原本內容上面多「前面沒過的：14:44:57、14:45:22」", async () => {
    const h = await expand(story());
    await click(head(rows(h)[2]!));
    const row = rows(h)[2]!;
    expect(next(row)).toBe("前面沒過的：14:44:57、14:45:22");
    expect(row.querySelector(".run-call-body")!.firstElementChild?.className).toContain("run-call-next");
  });

  it("時間讀不到時，按鈕寫「那一次」", async () => {
    const h = await expand([call({ status: "failed", passed_by: 1 }), call()]);
    await click(head(rows(h)[0]!));
    expect(next(rows(h)[0]!)).toBe("後來在 那一次 過了");
  });

  it("點時間：捲到那一列並框起來 1.5 秒；那一列的開合不變；再點一次照樣捲", async () => {
    const h = await expand(story());
    await click(head(rows(h)[0]!));
    vi.useFakeTimers();
    try {
      await click(button(h, "14:45:36"));
      expect(scrolled).toEqual([rows(h)[2]]);
      expect(framed(h)).toEqual([2]);
      expect(expanded(rows(h)[2]!)).toBe("false");
      await act(async () => {
        vi.advanceTimersByTime(1000);
      });
      await click(button(h, "14:45:36"));
      expect(scrolled).toEqual([rows(h)[2], rows(h)[2]]);
      await act(async () => {
        vi.advanceTimersByTime(1499);
      });
      expect(framed(h)).toEqual([2]);
      await act(async () => {
        vi.advanceTimersByTime(1);
      });
      expect(framed(h)).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("從 passed 列點時間，跳回沒過的那一列", async () => {
    const h = await expand(story());
    await click(head(rows(h)[2]!));
    await click(button(h, "14:45:22"));
    expect(scrolled).toEqual([rows(h)[1]]);
    expect(framed(h)).toEqual([1]);
  });

  it("篩選中點時間：先切回「全部」再捲", async () => {
    const h = await expand(long());
    await click(button(h, "後來過了 2"));
    await click(head(rows(h)[0]!));
    await click(button(h, "14:45:36"));
    expect(pressed(h)).toBe("全部 15");
    expect(rows(h)).toHaveLength(15);
    expect(scrolled).toEqual([rows(h)[2]]);
    expect(framed(h)).toEqual([2]);
  });

  it("縮著時點時間：先展開再捲", async () => {
    watchScroll();
    const h = await render([step(story().slice(0, 3))], record({ alive: "running", outcome: null }));
    expect(rows(h)).toHaveLength(1);
    await click(head(rows(h)[0]!));
    await click(button(h, "14:44:57"));
    expect(rows(h)).toHaveLength(3);
    expect(scrolled).toEqual([rows(h)[0]]);
    expect(framed(h)).toEqual([0]);
  });

  it("總覽分開數，兩個都能點；「失敗」不含後來過了的", async () => {
    const h = await render([step(story())], record());
    expect(h.querySelector(".run-overview-line")?.textContent).toMatch(/^5 個動作 · 1 個失敗 · 2 個後來過了 · /);
    expect(h.querySelector("button.run-failed-count")?.textContent).toBe("1 個失敗");
    expect(h.querySelector("button.run-later-count")?.textContent).toBe("2 個後來過了");
  });

  it("總覽是 0 就不寫", async () => {
    const noFailed = await render([step(story().slice(0, 3))], record());
    expect(noFailed.querySelector(".run-failed-count")).toBeNull();
    expect(noFailed.querySelector(".run-overview-line")?.textContent).not.toContain("個失敗");
    document.body.innerHTML = "";
    const noLater = await render([step([call({ status: "failed" })])], record());
    expect(noLater.querySelector(".run-later-count")).toBeNull();
    expect(noLater.querySelector(".run-overview-line")?.textContent).not.toContain("後來過了");
  });

  it("點「N 個後來過了」：13 個以上展開、只列後來過了的、捲到第一個", async () => {
    watchScroll();
    const h = await render([step(long())], record());
    await click(h.querySelector<HTMLElement>(".run-later-count")!);
    expect(pressed(h)).toBe("後來過了 2");
    expect(rows(h).map((r) => r.getAttribute("data-status"))).toEqual(["later", "later"]);
    expect(scrolled).toEqual([rows(h)[0]]);
    expect(framed(h)).toEqual([]);
  });

  it("點「N 個後來過了」：12 個以內只展開，捲到第一個", async () => {
    watchScroll();
    const h = await render([step([call(), ...story()])], record());
    await click(h.querySelector<HTMLElement>(".run-later-count")!);
    expect(rows(h)).toHaveLength(6);
    expect(h.querySelector(".run-filter")).toBeNull();
    expect(scrolled).toEqual([rows(h)[1]]);
  });

  it("點「N 個失敗」：捲到第一個到最後都沒過的列", async () => {
    watchScroll();
    const h = await render([step(story())], record());
    await click(h.querySelector<HTMLElement>(".run-failed-count")!);
    expect(scrolled).toEqual([rows(h)[3]]);
  });

  it("篩選順序是全部、失敗、後來過了；「失敗」不列後來過了的", async () => {
    const h = await expand(long(), record({ said: [{ at_ms: null, text: "停一下", after_calls: 1 }] }));
    expect(chips(h).slice(0, 4)).toEqual(["全部 16", "失敗 1", "後來過了 2", "工人說 1"]);
    expect(button(h, "後來過了 2").getAttribute("data-kind")).toBe("later");
    await click(button(h, "失敗 1"));
    expect(rows(h).map((r) => r.getAttribute("data-status"))).toEqual(["failed"]);
    await click(button(h, "後來過了 2"));
    expect(rows(h).map((r) => r.getAttribute("data-status"))).toEqual(["later", "later"]);
    expect(h.querySelector(".run-said")).toBeNull();
  });

  it("篩選是 0 就不畫那一顆", async () => {
    const onlyLater = await expand([...story().slice(0, 3), ...nCalls(10)]);
    expect(chips(onlyLater).some((c) => c.startsWith("失敗"))).toBe(false);
    expect(chips(onlyLater)).toContain("後來過了 2");
    document.body.innerHTML = "";
    const onlyFailed = await expand(nCalls(13, (i) => (i === 0 ? { status: "failed" as const } : {})));
    expect(chips(onlyFailed).some((c) => c.startsWith("後來過了"))).toBe(false);
  });

  // 一輪還在跑：同一個元件重畫。
  const live = async (): Promise<{ host: HTMLElement; show: (calls: RunCall[]) => Promise<void> }> => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createTestRoot(host);
    const show = async (calls: RunCall[]): Promise<void> => {
      await act(async () => {
        root.render(
          <MantineProvider>
            <RunCalls steps={[step(calls)]} record={record({ alive: "running", outcome: null })} />
          </MantineProvider>,
        );
      });
    };
    return { host, show };
  };
  const before: RunCall[] = [call({ status: "failed", error: { kind: "text", text: "壞" } }), call({ status: "pending" })];
  const after: RunCall[] = [{ ...before[0]!, passed_by: 1 }, call()];

  it("重畫時一列從 failed 變 later 會收起來", async () => {
    const { host, show } = await live();
    await show(before);
    await click(button(host, "展開動作"));
    expect(expanded(rows(host)[0]!)).toBe("true");
    await show(after);
    expect(rows(host)[0]!.getAttribute("data-status")).toBe("later");
    expect(expanded(rows(host)[0]!)).toBe("false");
  });

  it("使用者自己選過開合的，變色之後不反過來", async () => {
    const { host, show } = await live();
    await show(before);
    await click(button(host, "展開動作"));
    // 關掉又打開：使用者選的是「開」。
    await click(head(rows(host)[0]!));
    await click(head(rows(host)[0]!));
    await show(after);
    expect(expanded(rows(host)[0]!)).toBe("true");
    document.body.innerHTML = "";
    const closed = await live();
    await closed.show(before);
    await click(button(closed.host, "展開動作"));
    await click(head(rows(closed.host)[0]!));
    await closed.show(after);
    expect(expanded(rows(closed.host)[0]!)).toBe("false");
  });
});

describe("styles.css", () => {
  const css = readFileSync(join(process.cwd(), "src/web/styles.css"), "utf8");

  it("執行紀錄清單沒有固定高與 overflow", () => {
    expect(css).not.toContain(".run-calls-scroll");
    const blocks = [...css.matchAll(/(\.run-calls|\.run-call-list|\.run-call|\.run-call-body|\.run-call-input,\s*\.run-call-error)\s*\{([^}]*)\}/g)];
    expect(blocks.length).toBeGreaterThanOrEqual(5);
    for (const [, sel, body] of blocks) {
      expect(body, sel).not.toMatch(/overflow\s*:\s*(auto|scroll)/);
      expect(body, sel).not.toMatch(/(?<![-\w])(max-)?height\s*:/);
    }
    expect(css).toMatch(/\.run-call-target\s*\{[^}]*text-overflow:\s*ellipsis/);
    expect(css).toMatch(/\.run-call-target\s*\{[^}]*white-space:\s*nowrap/);
  });

  it("手機斷點把費用與失敗字拿掉", () => {
    expect(css).toMatch(/@media \(max-width: 640px\)\s*\{\s*\.run-call-head\s*\{[^}]*\}\s*\.run-call-mark,\s*\.run-call-cost\s*\{\s*display:\s*none/);
  });

  it("手機的開始時間不折行，動詞欄每一列一樣寬", () => {
    expect(css).toMatch(/\.run-call-time\s*\{[^}]*white-space:\s*nowrap/);
    const mobile = css.match(/@media \(max-width: 640px\)\s*\{\s*\.run-call-head\s*\{([^}]*)\}/)![1]!;
    expect(mobile).toMatch(/grid-template-columns:\s*[\d.]+ch\s+[\d.]+em\s+minmax/);
  });

  // 慢與貴的字疊在失敗紅底上，深淺色都要 4.5 以上。
  const lum = (hex: string): number => {
    const [r, g, b] = [1, 3, 5].map((i) => {
      const v = parseInt(hex.slice(i, i + 2), 16) / 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a: string, b: string): number => {
    const [x, y] = [lum(a), lum(b)];
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  };
  const block = (start: RegExp): string => {
    const m = start.exec(css);
    expect(m, String(start)).not.toBeNull();
    return css.slice(m!.index, css.indexOf("\n}", m!.index));
  };
  const get = (body: string, name: string): string => {
    const m = new RegExp(`${name}:\\s*([^;]+);`).exec(body);
    expect(m, name).not.toBeNull();
    return m![1]!.trim();
  };

  it("--warn-on-danger 疊在失敗紅底上，淺色與深色都在 4.5 以上", () => {
    const light = block(/^:root\s*\{/m);
    const dark = block(/^:root\[data-mantine-color-scheme="dark"\]\s*\{/m);
    const lightFg = get(light, "--warn-on-danger");
    const darkWarn = get(dark, "--warn");
    const darkFgRaw = get(dark, "--warn-on-danger");
    const darkFg = darkFgRaw === "var(--warn)" ? darkWarn : darkFgRaw;
    expect(ratio(lightFg, get(light, "--run-failed-bg"))).toBeGreaterThanOrEqual(4.5);
    expect(ratio(darkFg, get(dark, "--run-failed-bg"))).toBeGreaterThanOrEqual(4.5);
  });

  // 一個選擇器最後設的某個屬性。註解先拿掉。
  const prop = (selector: string, name: string): string => {
    const found = [...css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter(([, sels]) => sels!.split(",").some((s) => s.trim() === selector))
      .flatMap(([, , body]) => [...body!.matchAll(new RegExp(`(?<![-\\w])${name}:\\s*([^;]+);`, "g"))].map((m) => m[1]!.trim()));
    expect(found.at(-1), `${selector} 的 ${name}`).toBeDefined();
    return found.at(-1)!;
  };
  const LATER = '.run-call[data-status="later"]';
  const DARK = ':root[data-mantine-color-scheme="dark"]';

  it("後來過了的綠底上每一種字，淺色與深色都在 4.5 以上", () => {
    const light = block(/^:root\s*\{/m);
    const dark = block(/^:root\[data-mantine-color-scheme="dark"\]\s*\{/m);
    expect(prop(LATER, "background")).toBe("var(--run-later-bg)");
    for (const sel of [".run-call-verb", ".run-call-note"]) {
      expect(prop(sel === ".run-call-note" ? sel : `${LATER} ${sel}`, "color")).toBe("var(--run-later-text)");
    }
    expect(prop(`${LATER} .run-call-dur[data-warn]`, "color")).toBe("var(--warn-on-danger)");
    expect(prop(`${LATER} .run-call-cost[data-warn]`, "color")).toBe("var(--warn-on-danger)");
    expect(prop(`${LATER} .run-call-tokens`, "color")).toBe("inherit");
    expect(prop(`${LATER} .run-call-next`, "color")).toBe("inherit");
    const own = [".run-call-time", ".run-call-error", ".run-jump"];
    const themes = [
      // 內文色是 Mantine 的預設值。
      { bg: get(light, "--run-later-bg"), fgs: ["#000000", get(light, "--run-later-text"), get(light, "--warn-on-danger"), ...own.map((s) => prop(`${LATER} ${s}`, "color"))] },
      { bg: get(dark, "--run-later-bg"), fgs: ["#c9c9c9", get(dark, "--run-later-text"), get(dark, "--warn"), ...own.map((s) => prop(`${DARK} ${LATER} ${s}`, "color"))] },
    ];
    for (const { bg, fgs } of themes) {
      for (const fg of fgs) expect(ratio(fg, bg), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("手機把兩種綠字的狀態放第二行；狀態欄照字寬", () => {
    expect(css).toMatch(/@media \(max-width: 640px\)\s*\{\s*\.run-call \.run-call-note\s*\{[^}]*display:\s*inline-flex;\s*grid-column:\s*3 \/ -1;\s*grid-row:\s*2;/);
    expect(prop(".run-call-head", "grid-template-columns")).toBeDefined();
    expect(css).toMatch(/\.run-call-head\s*\{[^}]*grid-template-columns:[^;]*minmax\(4\.5em, auto\)/);
  });

  // mobile.css 的 .m-shell button 把手機上每一顆按鈕變成 flex、至少 44px。要蓋回來的選擇器要比它重。
  it("手機外殼：只有兩種綠字的列改成格線，欄寬照字寬；其他列照舊", () => {
    for (const status of ["later", "passed"]) {
      const sel = `.m-shell .run-call[data-status="${status}"] .run-call-head`;
      expect(prop(sel, "display")).toBe("grid");
      expect(prop(sel, "grid-template-columns")).toBe("auto auto minmax(0, auto) auto minmax(0, 1fr)");
    }
    // 窄到放不下就折行，不切掉。
    expect(prop(".run-call .run-call-note", "white-space")).toBe("normal");
    expect(css).not.toMatch(/\.run-call-list \.run-call-head/);
  });

  it("手機：句子裡的時間與總覽的數字不自成一行", () => {
    for (const sel of [".run-calls .run-jump", ".run-calls .run-failed-count", ".run-calls .run-later-count"]) {
      expect(prop(sel, "display")).toBe("inline-block");
      expect(prop(sel, "min-height")).toBe("0");
    }
  });
});
