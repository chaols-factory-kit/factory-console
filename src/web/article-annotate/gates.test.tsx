// @vitest-environment jsdom
// 接上審查與驗證。見 specs/article-annotate/design.md 6.7、6.8。
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PullRequest, Task } from "../../shared/model.ts";
import { deriveSeverity } from "../../shared/severity.ts";
import { Merge } from "../actions/Merge.tsx";
import { clearSentDecisions } from "../actions/sentDecision.ts";
import { StepBack } from "../actions/StepBack.tsx";
import { Reviewed } from "../decide/Reviewed.tsx";
import { MobileReview } from "../mobile/MobileReview.tsx";
import { MobileStepBack } from "../mobile/MobileStepBack.tsx";
import { MobileVerify } from "../mobile/MobileVerify.tsx";
import { settings } from "../settings/gateTestKit.tsx";
import { WithFeed } from "../feedback/WithFeed.tsx";
import { Providers } from "../Providers.tsx";
import { Review } from "../task/stations/Review.tsx";
import { Verify } from "../task/stations/Verify.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { reviewDoc, reviewDocs, reviewScope, verifyDoc, verifyScope } from "./gateDoc.ts";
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
});

const note = (doc: string, over: Partial<StoredText> = {}): StoredText => ({
  kind: "text",
  id: "n1",
  doc,
  quote: "第一點",
  selected: null,
  lines: [2, 2],
  place: "文章開頭",
  nth: 1,
  note: "這一點我不同意",
  ...over,
});

function pull(n: number, over: Partial<PullRequest> = {}): PullRequest {
  return {
    number: n,
    state: "open",
    ci: "success",
    head_sha: `sha${n}`,
    risk_note: { body: "## 風險說明 — abc\n\n落在小範圍\n\n第一點", at: "2026-01-10T09:30:00Z", commit: "abcdef0123" },
    evidence: { body: `## 證據 — ${n}\n\n證據內文`, at: "2026-01-10T09:30:00Z", commit: "abcdef0123" },
    evidence_valid: true,
    ...over,
  } as unknown as PullRequest;
}

function task(labels: string[], pulls: PullRequest[] = [pull(11)], level = "fac-sev-normal"): Task {
  return {
    number: 7,
    title: "t",
    body: "",
    state: "open",
    status_labels: labels,
    gate_labels: [],
    kind_labels: [],
    line: { stations: [], waiting: [], waiting_items: [], previous_state: "fac-in-pr", anomaly: null },
    label_events: [],
    place: null,
    pulls,
    severity: deriveSeverity([level]),
  } as unknown as Task;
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

const button = (host: HTMLElement, text: string): HTMLButtonElement | undefined =>
  [...host.querySelectorAll("button")].find((b) => (b.textContent ?? "").includes(text));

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

function stubFetch(ok = true): { calls: { url: string; body: Record<string, unknown> }[] } {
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

const RS = reviewScope(7);
const VS = verifyScope(7);

describe("草稿鍵", () => {
  it("一個 PR 一份，鍵含任務編號、站、PR 編號", () => {
    expect(draftKey(RS, reviewDoc(11))).toBe("factory-console:annotate:7:審查:review:11");
    expect(draftKey(VS, verifyDoc(11))).toBe("factory-console:annotate:7:驗證:verify:11");
    expect(reviewDocs(task([], [pull(11), pull(12)]))).toEqual(["review:11", "review:12"]);
  });
});

describe("審查", () => {
  it("風險說明可標註；沒有標註時沒有「標註」兩個字", async () => {
    const host = await mount(<Review task={task(["fac-review-flagged"])} repo="o/r" />);
    expect(host.querySelector(".annotate-root")).not.toBeNull();
    expect(host.querySelector(".annotate-root [data-src]")).not.toBeNull();
  });

  it("有標註時「看過了」停用並寫明；刪光後回原條件", async () => {
    const t = task(["fac-review-flagged"]);
    writeDraft(draftKey(RS, reviewDoc(11)), [note(reviewDoc(11))]);
    const host = await mount(<Reviewed task={t} settings={settings()} />);
    expect(button(host, "看過了")!.disabled).toBe(true);
    expect(host.textContent).toContain("有 1 個標註，要先退回或刪掉");
    await act(async () => {
      writeDraft(draftKey(RS, reviewDoc(11)), []);
    });
    expect(button(host, "看過了")!.disabled).toBe(false);
    expect(host.textContent).not.toContain("標註");
  });

  it("別筆任務的草稿不擋", async () => {
    writeDraft(draftKey(reviewScope(8), reviewDoc(11)), [note(reviewDoc(11))]);
    const host = await mount(<Reviewed task={task(["fac-review-flagged"])} settings={settings()} />);
    expect(button(host, "看過了")!.disabled).toBe(false);
  });

  it("手機：有標註時「看過了」停用並寫明", async () => {
    writeDraft(draftKey(RS, reviewDoc(11)), [note(reviewDoc(11))]);
    const host = await mount(<MobileReview task={task(["fac-review-flagged"])} repo="o/r" settings={settings()} parent={null} />);
    expect(host.querySelector(".annotate-root")).not.toBeNull();
    expect(button(host, "看過了")!.disabled).toBe(true);
    expect(host.textContent).toContain("有 1 個標註，要先退回或刪掉");
  });
});

describe("驗證", () => {
  it("證據全文可標註", async () => {
    const host = await mount(<Verify task={task(["fac-evidence"])} repo="o/r" />);
    expect(host.querySelector(".annotate-root")).not.toBeNull();
  });

  it("有標註時合併鈕停用並寫明；刪光後回原條件", async () => {
    const t = task(["fac-evidence"]);
    writeDraft(draftKey(VS, verifyDoc(11)), [note(verifyDoc(11))]);
    const host = await mount(<Merge task={t} pull={t.pulls[0]!} />);
    expect(button(host, "合併 PR #11")!.disabled).toBe(true);
    expect(host.textContent).toContain("有 1 個標註，要先退回或刪掉");
    await act(async () => {
      writeDraft(draftKey(VS, verifyDoc(11)), []);
    });
    expect(button(host, "合併 PR #11")!.disabled).toBe(false);
    expect(host.textContent).not.toContain("標註");
  });

  it("審查的草稿不擋合併", async () => {
    writeDraft(draftKey(RS, reviewDoc(11)), [note(reviewDoc(11))]);
    const t = task(["fac-evidence"]);
    const host = await mount(<Merge task={t} pull={t.pulls[0]!} />);
    expect(button(host, "合併 PR #11")!.disabled).toBe(false);
  });

  it("手機：有標註時合併停用並寫明", async () => {
    writeDraft(draftKey(VS, verifyDoc(11)), [note(verifyDoc(11))]);
    const host = await mount(<MobileVerify task={task(["fac-evidence"])} repo="o/r" />);
    expect(host.querySelector(".annotate-root")).not.toBeNull();
    expect(button(host, "合併 PR")!.disabled).toBe(true);
    expect(host.textContent).toContain("有 1 個標註，要先退回或刪掉");
  });
});

describe("退回帶字（電腦）", () => {
  it("審查：body 是原因加標註，成功清審查與驗證草稿，不動別筆", async () => {
    writeDraft(draftKey(RS, reviewDoc(11)), [note(reviewDoc(11))]);
    writeDraft(draftKey(VS, verifyDoc(11)), [note(verifyDoc(11), { id: "v" })]);
    writeDraft(draftKey(reviewScope(8), reviewDoc(11)), [note(reviewDoc(11), { id: "o" })]);
    const { calls } = stubFetch(true);
    vi.stubGlobal("location", { ...window.location, reload: vi.fn() });
    const host = await mount(<StepBack task={task(["fac-review-flagged"])} />);
    await type(host.querySelector("textarea")!, "風險寫得不對");
    await click(button(host, "退回")!);
    expect(calls[0]!.url).toBe("/api/tasks/7/step-back");
    const body = String(calls[0]!.body.body);
    expect(body.startsWith("風險寫得不對\n\n## 標註（共 1 個）")).toBe(true);
    expect(body).not.toContain("共 2 個");
    expect(readDraft(draftKey(RS, reviewDoc(11)))).toEqual([]);
    expect(readDraft(draftKey(VS, verifyDoc(11)))).toEqual([]);
    expect(readDraft(draftKey(reviewScope(8), reviewDoc(11)))).toHaveLength(1);
  });

  it("驗證：只帶驗證的標註", async () => {
    writeDraft(draftKey(RS, reviewDoc(11)), [note(reviewDoc(11))]);
    writeDraft(draftKey(VS, verifyDoc(11)), [note(verifyDoc(11), { id: "v", note: "證據缺一塊" })]);
    const { calls } = stubFetch(true);
    vi.stubGlobal("location", { ...window.location, reload: vi.fn() });
    const host = await mount(<StepBack task={task(["fac-evidence"])} />);
    await click(button(host, "退回")!);
    const body = String(calls[0]!.body.body);
    expect(body).toContain("證據缺一塊");
    expect(body).not.toContain("這一點我不同意");
  });

  it("其他站：沒有原因輸入框，請求不帶 body", async () => {
    const { calls } = stubFetch(true);
    vi.stubGlobal("location", { ...window.location, reload: vi.fn() });
    const host = await mount(<StepBack task={task(["fac-in-pr"])} />);
    expect(host.querySelector("textarea")).toBeNull();
    await click(button(host, "退回")!);
    expect(calls[0]!.body).toEqual({ from: "fac-in-pr", to: "fac-in-pr" });
  });

  it("沒有字也沒有標註：不帶 body", async () => {
    const { calls } = stubFetch(true);
    vi.stubGlobal("location", { ...window.location, reload: vi.fn() });
    const host = await mount(<StepBack task={task(["fac-evidence"])} />);
    await click(button(host, "退回")!);
    expect("body" in calls[0]!.body).toBe(false);
  });

  it("留言失敗：顯示 GitHub 原文，草稿還在", async () => {
    writeDraft(draftKey(RS, reviewDoc(11)), [note(reviewDoc(11))]);
    stubFetch(false);
    const host = await mount(<StepBack task={task(["fac-review-flagged"])} />);
    await click(button(host, "退回")!);
    expect(host.textContent).toContain("GitHub 說：不行");
    expect(readDraft(draftKey(RS, reviewDoc(11)))).toHaveLength(1);
  });
});

describe("退回帶字（手機）", () => {
  it("審查：確認後 body 是原因加標註，成功清草稿", async () => {
    writeDraft(draftKey(RS, reviewDoc(11)), [note(reviewDoc(11))]);
    const { calls } = stubFetch(true);
    const host = await mount(<MobileStepBack task={task(["fac-review-clean"])} />);
    host.querySelector("details")!.open = true;
    await type(host.querySelector("textarea")!, "風險寫得不對");
    await click(button(host, "退回到")!);
    expect(host.textContent).toContain("帶 1 個標註");
    await click(button(host, "確定退回")!);
    const body = String(calls[0]!.body.body);
    expect(body.startsWith("風險寫得不對\n\n## 標註（共 1 個）")).toBe(true);
    expect(readDraft(draftKey(RS, reviewDoc(11)))).toEqual([]);
  });

  it("其他站：沒有輸入框，不帶 body", async () => {
    const { calls } = stubFetch(true);
    const host = await mount(<MobileStepBack task={task(["fac-in-pr"])} />);
    host.querySelector("details")!.open = true;
    expect(host.querySelector("textarea")).toBeNull();
    await click(button(host, "退回到")!);
    await click(button(host, "確定退回")!);
    expect("body" in calls[0]!.body).toBe(false);
  });

  it("失敗：顯示原文，草稿還在", async () => {
    writeDraft(draftKey(VS, verifyDoc(11)), [note(verifyDoc(11))]);
    stubFetch(false);
    const host = await mount(<MobileStepBack task={task(["fac-evidence"])} />);
    host.querySelector("details")!.open = true;
    await click(button(host, "退回到")!);
    await click(button(host, "確定退回")!);
    expect(host.textContent).toContain("GitHub 說：不行");
    expect(readDraft(draftKey(VS, verifyDoc(11)))).toHaveLength(1);
  });
});
