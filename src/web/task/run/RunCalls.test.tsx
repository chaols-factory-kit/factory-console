// @vitest-environment jsdom
import { MantineProvider } from "@mantine/core";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { RunCall, RunRecord, RunStep } from "../../../shared/run-record.ts";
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
const step = (calls: RunCall[]): RunStep => ({ calls, tokens: null, cost_usd: null, cost_approx: true });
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

describe("RunCalls", () => {
  it("失敗列預設展開並顯示錯誤文字", async () => {
    const h = await render([step([call({ status: "failed", error: { kind: "text", text: "壞了 exit 1" } })])]);
    expect(head(rows(h)[0]!).getAttribute("aria-expanded")).toBe("true");
    expect(h.querySelector(".run-call-error")?.textContent).toBe("壞了 exit 1");
  });

  it("not-saved 寫沒有存錯誤訊息", async () => {
    const h = await render([step([call({ status: "failed", error: { kind: "not-saved" } })])]);
    expect(h.querySelector(".run-call-error")?.textContent).toBe("沒有存錯誤訊息");
  });

  it("被擋列寫被擋，data-status 與失敗不同", async () => {
    const h = await render([step([call({ status: "blocked" }), call({ status: "failed" })])]);
    const [blocked, failed] = rows(h);
    expect(blocked!.textContent).toContain("被擋");
    expect(blocked!.textContent).not.toContain("失敗");
    expect(blocked!.getAttribute("data-status")).toBe("blocked");
    expect(blocked!.getAttribute("data-status")).not.toBe(failed!.getAttribute("data-status"));
  });

  it("一列有編號、動詞、目標；成功列預設收合，點了切換 aria-expanded", async () => {
    const h = await render([step([call({ name: "Read", input: '{"file_path":"CONTEXT.md"}' })])]);
    const row = rows(h)[0]!;
    expect(row.querySelector(".run-call-n")?.textContent).toBe("1");
    expect(row.querySelector(".run-call-verb")?.textContent).toBe("讀");
    expect(row.querySelector(".run-call-target")?.textContent).toBe("CONTEXT.md");
    expect(head(row).getAttribute("aria-expanded")).toBe("false");
    expect(row.querySelector(".run-call-input")).toBeNull();
    await click(head(row));
    expect(head(row).getAttribute("aria-expanded")).toBe("true");
    expect(row.querySelector(".run-call-input")?.textContent).toBe('{"file_path":"CONTEXT.md"}');
    await click(head(row));
    expect(head(row).getAttribute("aria-expanded")).toBe("false");
  });

  it("失敗列可以收合", async () => {
    const h = await render([step([call({ status: "failed", error: { kind: "text", text: "x" } })])]);
    await click(head(rows(h)[0]!));
    expect(head(rows(h)[0]!).getAttribute("aria-expanded")).toBe("false");
  });

  const many = (): RunStep[] => {
    const calls = Array.from({ length: 26 }, (_, i) => call({ name: `C${i + 1}` }));
    calls[2] = call({ name: "C3", status: "failed", error: { kind: "text", text: "第三個壞了" } });
    return [step(calls.slice(0, 13)), step(calls.slice(13))];
  };

  it("26 個動作只畫最後 12 列，點看前面 14 個動作後全畫，編號不重編", async () => {
    const h = await render(many(), record());
    expect(rows(h)).toHaveLength(12);
    expect(rows(h)[0]!.querySelector(".run-call-n")?.textContent).toBe("15");
    const more = [...h.querySelectorAll("button")].find((b) => b.textContent === "看前面 14 個動作")!;
    expect(more).toBeDefined();
    await click(more);
    expect(rows(h)).toHaveLength(26);
    expect(rows(h)[0]!.querySelector(".run-call-n")?.textContent).toBe("1");
    expect(rows(h)[25]!.querySelector(".run-call-n")?.textContent).toBe("26");
    expect(h.textContent).not.toContain("看前面");
  });

  it("12 個以內沒有看前面", async () => {
    const h = await render([step(Array.from({ length: 12 }, () => call()))]);
    expect(rows(h)).toHaveLength(12);
    expect(h.textContent).not.toContain("看前面");
  });

  it("點總覽的失敗數：全部展開，對第一個失敗呼叫 scrollIntoView", async () => {
    const spy = vi.fn();
    Element.prototype.scrollIntoView = spy;
    const h = await render(many(), record());
    const btn = h.querySelector<HTMLElement>(".run-failed-count")!;
    expect(btn.textContent).toBe("1 個失敗");
    await click(btn);
    expect(rows(h)).toHaveLength(26);
    for (const r of rows(h)) expect(head(r).getAttribute("aria-expanded")).toBe("true");
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.contexts[0]).toBe(rows(h)[2]);
  });

  it("沒有失敗，總覽沒有失敗數按鈕", async () => {
    const h = await render([step([call()])], record());
    expect(h.querySelector(".run-failed-count")).toBeNull();
    expect(h.querySelector(".run-overview-line")?.textContent).toContain("1 個動作");
  });

  it("沒有「只看失敗」", async () => {
    const h = await render([step([call({ status: "failed" })])], record());
    expect(h.textContent).not.toContain("只看失敗");
    expect(h.querySelector("input[type=checkbox]")).toBeNull();
  });

  it("styles.css 的執行紀錄清單沒有固定高與 overflow", () => {
    const css = readFileSync(join(process.cwd(), "src/web/styles.css"), "utf8");
    expect(css).not.toContain(".run-calls-scroll");
    // 清單本身與展開的內容：沒有固定高、不捲動。目標欄的截斷要 overflow: hidden，不在這裡查。
    const blocks = [...css.matchAll(/(\.run-calls|\.run-call-list|\.run-call|\.run-call-body|\.run-call-input,\s*\.run-call-error)\s*\{([^}]*)\}/g)];
    expect(blocks.length).toBeGreaterThanOrEqual(5);
    for (const [, sel, body] of blocks) {
      expect(body, sel).not.toMatch(/overflow\s*:\s*(auto|scroll)/);
      expect(body, sel).not.toMatch(/(?<![-\w])(max-)?height\s*:/);
    }
    expect(css).toMatch(/\.run-call-target\s*\{[^}]*text-overflow:\s*ellipsis/);
    expect(css).toMatch(/\.run-call-target\s*\{[^}]*white-space:\s*nowrap/);
  });

  it("最後一列 pending 寫進行中", async () => {
    const h = await render([step([call(), call({ status: "pending" })])], record({ alive: "running", outcome: null }));
    expect(rows(h)[1]!.textContent).toContain("進行中");
    expect(rows(h)[0]!.textContent).not.toContain("進行中");
  });

  it("沒有動作而跑著：工人起來了，還沒有動作", async () => {
    const h = await render([], record({ alive: "running", outcome: null, summary: null }));
    expect(h.textContent).toContain("工人起來了，還沒有動作");
    expect(h.textContent).not.toContain("這一輪沒有存動作");
  });

  it("沒有動作而非跑著：這一輪沒有存動作", async () => {
    const h = await render([]);
    expect(h.textContent).toContain("這一輪沒有存動作");
  });

  it("有帶 record 才畫工人最後說與總覽", async () => {
    const without = await render([step([call()])]);
    expect(without.textContent).not.toContain("工人最後說");
    expect(without.querySelector(".run-overview-line")).toBeNull();
    document.body.innerHTML = "";
    const h = await render([step([call()])], record());
    expect(h.textContent).toContain("工人最後說");
    expect(h.textContent).toContain("做完了");
    expect(h.querySelector(".run-overview-line")?.textContent).toContain("Sonnet 5.5");
  });

  it("跑著（outcome null）不畫工人最後說", async () => {
    const h = await render([step([call()])], record({ alive: "running", outcome: null }));
    expect(h.textContent).not.toContain("工人最後說");
    expect(h.textContent).toContain("token 還在算");
  });

  it("內容當純文字", async () => {
    const h = await render([step([call({ status: "failed", input: "<b>x</b>", error: { kind: "text", text: "<i>e</i>" } })])]);
    expect(h.querySelector(".run-call b")).toBeNull();
    expect(h.querySelector(".run-call i")).toBeNull();
    expect(h.querySelector(".run-call-input")?.textContent).toBe("<b>x</b>");
  });
});
