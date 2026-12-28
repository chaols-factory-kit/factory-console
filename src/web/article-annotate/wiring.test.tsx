// @vitest-environment jsdom
// 接上回答與規格退回。見 specs/article-annotate/design.md 6.7、6.8。
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { SpecFeature, Task } from "../../shared/model.ts";
import { clearSpecDecisions } from "../actions/decidedSpec.ts";
import { MobileAnswer } from "../mobile/MobileAnswer.tsx";
import { WithFeed } from "../feedback/WithFeed.tsx";
import { Providers } from "../Providers.tsx";
import { ApprovalBar } from "../specs/ApprovalBar.tsx";
import { SpecBar } from "../task/stations/SpecBar.tsx";
import { clearSentDecisions } from "../actions/sentDecision.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { MAX_CHARS } from "./format.ts";
import { specDoc, specScope } from "./specDoc.ts";
import { draftKey, readDraft, resetStoreForTest, type StoredText, writeDraft } from "./store.ts";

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

beforeEach(() => {
  localStorage.clear();
  resetStoreForTest();
});
afterEach(() => {
  // 已送出的決定與按鈕鎖是模組層級的：上一條送出的不帶到下一條。
  clearSentDecisions();
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  clearSpecDecisions();
});

const note = (doc: string, over: Partial<StoredText> = {}): StoredText => ({
  kind: "text",
  id: "n1",
  doc,
  quote: "要匯出哪幾欄？",
  selected: null,
  lines: [1, 1],
  place: "文章開頭",
  nth: 1,
  note: "我想問的是這句",
  ...over,
});

const button = (host: HTMLElement, text: string): HTMLButtonElement | undefined =>
  [...host.querySelectorAll("button")].find((b) => b.textContent === text);

async function click(el: HTMLElement): Promise<void> {
  await act(async () => {
    el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  });
}

async function type(el: HTMLTextAreaElement, value: string): Promise<void> {
  await act(async () => {
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    set.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function mount(node: React.ReactNode): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(<Providers><WithFeed>{node}</WithFeed></Providers>);
  });
  return host;
}

function stubFetch(ok: boolean): { calls: { url: string; body: Record<string, unknown> }[] } {
  const calls: { url: string; body: Record<string, unknown> }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, body: JSON.parse(String(init?.body ?? "{}")) });
      return new Response(JSON.stringify(ok ? { ok: true } : { ok: false, error: "GitHub 說：不行" }), { status: ok ? 200 : 500 });
    }),
  );
  return { calls };
}

function answerTask(): Task {
  return {
    number: 7,
    title: "要做一個匯出",
    body: "原本的話",
    state: "open",
    status_labels: ["fac-needs-info"],
    kind_labels: [],
    line: {
      stations: [{ station: "分辨", visited: true, current: false, skill: "", label_events: [], comments: [{ body: "要匯出哪幾欄？", at: "2026-01-10T09:30:00Z" }], dispatch: null, trace: null }],
      waiting: [],
      waiting_items: [],
    },
    label_events: [],
    place: null,
    pulls: [],
    severity: { level: null, labels: [], conflict: false },
  } as unknown as Task;
}

const SCOPE = { task: 7, station: "分辨" };

describe("回答（手機）", () => {
  it("沒有標註：照原鈕，body 是原本的字", async () => {
    const { calls } = stubFetch(true);
    const host = await mount(<MobileAnswer task={answerTask()} failure={null} number={7} />);
    await type(host.querySelector("textarea")!, "A 欄與 B 欄");
    expect(button(host, "送出回答")).toBeDefined();
    expect(host.textContent).not.toContain("標註");
    await click(button(host, "送出回答")!);
    expect(calls[0].body.body).toBe("A 欄與 B 欄");
  });

  it("有標註：鈕寫「送出回答與 N 個標註」，body 是回答加標註區塊，成功後草稿被清", async () => {
    writeDraft(draftKey(SCOPE, "triage"), [note("triage")]);
    const { calls } = stubFetch(true);
    const host = await mount(<MobileAnswer task={answerTask()} failure={null} number={7} />);
    await type(host.querySelector("textarea")!, "A 欄與 B 欄");
    const send = button(host, "送出回答與 1 個標註")!;
    expect(send).toBeDefined();
    await click(send);
    const body = String(calls[0].body.body);
    expect(body.startsWith("A 欄與 B 欄\n\n## 標註（共 1 個）")).toBe(true);
    expect(body).toContain("**廠主說：**\n\n我想問的是這句");
    expect(readDraft(draftKey(SCOPE, "triage"))).toEqual([]);
  });

  it("送出失敗：顯示 GitHub 原文，草稿還在", async () => {
    writeDraft(draftKey(SCOPE, "triage"), [note("triage")]);
    stubFetch(false);
    const host = await mount(<MobileAnswer task={answerTask()} failure={null} number={7} />);
    await type(host.querySelector("textarea")!, "回答");
    await click(button(host, "送出回答與 1 個標註")!);
    expect(host.textContent).toContain("GitHub 說：不行");
    expect(readDraft(draftKey(SCOPE, "triage"))).toHaveLength(1);
  });

  it("別筆任務的草稿不會送出去", async () => {
    writeDraft(draftKey({ task: 8, station: "分辨" }, "triage"), [note("triage")]);
    const { calls } = stubFetch(true);
    const host = await mount(<MobileAnswer task={answerTask()} failure={null} number={7} />);
    await type(host.querySelector("textarea")!, "回答");
    await click(button(host, "送出回答")!);
    expect(calls[0].body.body).toBe("回答");
    expect(readDraft(draftKey({ task: 8, station: "分辨" }, "triage"))).toHaveLength(1);
  });

  it("標註太長：不能送出並寫明", async () => {
    writeDraft(draftKey(SCOPE, "triage"), [note("triage", { note: "字".repeat(MAX_CHARS) })]);
    const host = await mount(<MobileAnswer task={answerTask()} failure={null} number={7} />);
    await type(host.querySelector("textarea")!, "回答");
    expect(host.textContent).toContain("標註太長，請刪掉幾則");
    expect(button(host, "送出回答與 1 個標註")!.disabled).toBe(true);
  });
});

function feature(): SpecFeature {
  const a = {
    requirements: { generated: true, approved: true },
    design: { generated: true, approved: false },
    tasks: { generated: false, approved: false },
  };
  return {
    name: "console",
    issue: 7,
    spec_json: { content: JSON.stringify({ approvals: a }), sha: "SJ" },
    files: {
      "requirements.md": { content: "需求全文", sha: "R1" },
      "design.md": { content: "# 設計\n\n設計全文", sha: "D1" },
    },
  };
}

describe("規格三道", () => {
  const f = feature();
  const scope = specScope(f);

  it("每一道各自一份草稿鍵", () => {
    expect(specDoc(f, "requirements")).toBe("spec:console:requirements");
    expect(specDoc(f, "design")).toBe("spec:console:design");
    expect(specDoc(f, "tasks")).toBe("spec:console:tasks");
    expect(scope).toEqual({ task: 7, station: "規格" });
  });

  it("任務頁底部列：有標註時核准停用並寫明；退回的 reason 是原因加標註區塊，成功清那一道的草稿", async () => {
    writeDraft(draftKey(scope, specDoc(f, "design")), [note(specDoc(f, "design"), { place: "設計 › 設計" })]);
    // 另一道的草稿不受影響，也不隨這次送出
    writeDraft(draftKey(scope, specDoc(f, "requirements")), [note(specDoc(f, "requirements"), { id: "r" })]);
    const { calls } = stubFetch(true);
    const host = await mount(<SpecBar feature={f} viewing="design" onView={() => {}} onDone={() => {}} />);
    expect(button(host, "核准")!.disabled).toBe(true);
    expect(host.textContent).toContain("有 1 個標註，要先退回或刪掉");
    await click(button(host, "退回")!);
    await type(host.querySelector("textarea")!, "設計要改");
    // 有標註時送出鈕寫「送出退回（帶 N 個標註）」
    await click(button(host, "送出退回（帶 1 個標註）")!);
    const reason = String(calls[0].body.reason);
    expect(calls[0].url).toBe("/api/specs/console/return");
    expect(reason.startsWith("設計要改\n\n## 標註（共 1 個）")).toBe(true);
    expect(reason).toContain("設計 › 設計");
    expect(reason).not.toContain("共 2 個");
    expect(readDraft(draftKey(scope, specDoc(f, "design")))).toEqual([]);
    expect(readDraft(draftKey(scope, specDoc(f, "requirements")))).toHaveLength(1);
  });

  it("刪光標註後核准回到原本條件；沒有標註的退回 reason 一個字不動", async () => {
    const { calls } = stubFetch(true);
    const host = await mount(<SpecBar feature={f} viewing="design" onView={() => {}} onDone={() => {}} />);
    expect(button(host, "核准")!.disabled).toBe(false);
    expect(host.textContent).not.toContain("標註");
    await click(button(host, "退回")!);
    await type(host.querySelector("textarea")!, "設計要改");
    await click(button(host, "送出退回")!);
    expect(calls[0].body.reason).toBe("設計要改");
  });

  it("退回失敗：草稿還在", async () => {
    writeDraft(draftKey(scope, specDoc(f, "design")), [note(specDoc(f, "design"))]);
    stubFetch(false);
    const host = await mount(<SpecBar feature={f} viewing="design" onView={() => {}} onDone={() => {}} />);
    await click(button(host, "退回")!);
    await type(host.querySelector("textarea")!, "設計要改");
    await click(button(host, "送出退回（帶 1 個標註）")!);
    expect(host.textContent).toContain("GitHub 說：不行");
    expect(readDraft(draftKey(scope, specDoc(f, "design")))).toHaveLength(1);
  });

  it("規格頁的核准列也一樣擋", async () => {
    writeDraft(draftKey(scope, specDoc(f, "design")), [note(specDoc(f, "design"))]);
    const host = await mount(<ApprovalBar feature={f} onDone={() => {}} />);
    expect(button(host, "核准")!.disabled).toBe(true);
    expect(host.textContent).toContain("有 1 個標註，要先退回或刪掉");
  });
});
