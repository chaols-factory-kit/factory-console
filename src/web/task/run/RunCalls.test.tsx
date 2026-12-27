// @vitest-environment jsdom
import { MantineProvider } from "@mantine/core";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { RunCall, RunRecord, RunSaid, RunStep } from "../../../shared/run-record.ts";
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
});
