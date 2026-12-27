// @vitest-environment jsdom
// 證據全文的分章接上標註與驗證畫面。見 specs/evidence-article-layout/design.md 6.3。
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PullRequest, Task } from "../../shared/model.ts";
import { deriveSeverity } from "../../shared/severity.ts";
import { WithFeed } from "../feedback/WithFeed.tsx";
import { MobileVerify } from "../mobile/MobileVerify.tsx";
import { Providers } from "../Providers.tsx";
import { Review } from "../task/stations/Review.tsx";
import { Verify } from "../task/stations/Verify.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { AnnotatableText } from "./AnnotatableText.tsx";
import { draftKey, readDraft, resetStoreForTest, writeDraft } from "./store.ts";

const MD = "## 證據 — abc\n\n### 待確認\n\n要判斷的事。\n\n### 驗證紀錄\n\n- 第一條紀錄。\n- 第二條紀錄。\n";
const scope = { task: 7, station: "驗證" };
const KEY = draftKey(scope, "verify:11");

const proto = Range.prototype as unknown as { getClientRects?: () => unknown[] };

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
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 500 })));
});
afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  delete proto.getClientRects;
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

async function mount(node: ReactNode): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(
      <Providers>
        <WithFeed>{node}</WithFeed>
      </Providers>,
    );
  });
  return host;
}

async function click(el: Element): Promise<void> {
  await act(async () => {
    el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  });
}

describe("驗證紀錄裡的標註", () => {
  it("預設收合；展開後選字加得了標註；收合再展開還標得出來", async () => {
    const painted = new Map<string, { ranges: Range[] }>();
    vi.stubGlobal("CSS", { highlights: painted });
    vi.stubGlobal(
      "Highlight",
      class {
        priority = 0;
        ranges: Range[];
        constructor(...r: Range[]) {
          this.ranges = r;
        }
      },
    );
    proto.getClientRects = () => [{ left: 0, top: 0, right: 100, bottom: 20, width: 100, height: 20 }];
    const host = await mount(
      <AnnotatableText doc="verify:11" markdown={MD} scope={scope} textProps={{ chapters: true }} mobile={false} />,
    );
    const details = host.querySelector<HTMLDetailsElement>('details[data-chapter="record"]')!;
    expect(details.open).toBe(false);

    await click(details.querySelector("summary")!);
    expect(details.open).toBe(true);

    const li = details.querySelector("li")!;
    const r = document.createRange();
    r.setStart(li.firstChild!, 0);
    r.setEnd(li.firstChild!, 3);
    const sel = document.getSelection()!;
    sel.removeAllRanges();
    sel.addRange(r);
    await act(async () => {
      document.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
    });
    const button = (label: string): HTMLButtonElement =>
      [...document.querySelectorAll("button")].find((b) => b.textContent === label)!;
    await click(button("加標註"));
    const ta = document.querySelector("textarea")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(ta, "這一條不對");
      ta.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await click(button("加上"));

    expect(readDraft(KEY)).toMatchObject([{ note: "這一條不對", selected: "第一條", lines: [9, 9] }]);
    const marked = (): string[] => painted.get("notes")?.ranges.map((x) => x.toString()) ?? [];
    expect(marked()).toEqual(["第一條"]);

    await click(details.querySelector("summary")!);
    expect(details.open).toBe(false);
    await click(details.querySelector("summary")!);
    expect(details.open).toBe(true);
    expect(marked()).toEqual(["第一條"]);
    // 內容一直留在 DOM 裡，範圍還指著同一個節點
    expect(painted.get("notes")!.ranges[0]!.startContainer).toBe(li.firstChild);
  });

  it("收合時看不到的標註點不出來；展開後點得出來", async () => {
    // 瀏覽器對收合起來的字照樣回矩形，所以後面那一章的同一個位置會誤中
    proto.getClientRects = () => [{ left: 0, top: 0, right: 100, bottom: 20, width: 100, height: 20 }];
    writeDraft(KEY, [
      { kind: "text", id: "n1", doc: "verify:11", quote: "- 第一條紀錄。", selected: null, lines: [9, 9], place: "PR #11 › 驗證紀錄", nth: 1, note: "這一條不對" },
    ]);
    const host = await mount(
      <AnnotatableText doc="verify:11" markdown={`${MD}\n### 後面那一章\n\n後面的字。\n`} scope={scope} textProps={{ chapters: true }} mobile={false} />,
    );
    const details = host.querySelector<HTMLDetailsElement>('details[data-chapter="record"]')!;
    const after = [...host.querySelectorAll("p")].find((p) => p.textContent === "後面的字。")!;
    const card = (): Element | null => document.querySelector("[data-annotate-card]");

    await click(after);
    expect(card()).toBeNull();

    await click(details.querySelector("summary")!);
    await click(details.querySelector("li")!);
    expect(card()?.textContent).toContain("這一條不對");
  });
});

function pull(n: number, over: Partial<PullRequest> = {}): PullRequest {
  return {
    number: n,
    state: "open",
    ci: "success",
    head_sha: `sha${n}`,
    risk_note: { body: MD, at: "2026-01-10T09:30:00Z", commit: "abcdef0123" },
    evidence: { body: MD, at: "2026-01-10T09:30:00Z", commit: "abcdef0123" },
    evidence_valid: true,
    ...over,
  } as unknown as PullRequest;
}

function task(labels: string[], pulls: PullRequest[] = [pull(11)]): Task {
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
    severity: deriveSeverity(["fac-sev-normal"]),
  } as unknown as Task;
}

const chaptersIn = (el: Element): (string | null)[] =>
  [...el.querySelectorAll("[data-chapter]")].map((x) => x.getAttribute("data-chapter"));

describe("只有證據全文分章", () => {
  it("任務頁最新一輪（可標註）", async () => {
    const host = await mount(<Verify task={task(["fac-evidence"])} repo="o/r" />);
    expect(chaptersIn(host.querySelector(".annotate-root")!)).toEqual(["ask", "record"]);
  });

  it("任務頁舊的輪次（只讀）", async () => {
    const old = { commit: "0000000aaa", risk_note: null, evidence_valid: true, evidence: { body: MD, at: "2026-01-09T09:30:00Z", commit: "0000000aaa" } };
    const last = { commit: "abcdef0123", risk_note: null, evidence_valid: true, evidence: { body: "## 證據 — 新\n", at: "2026-01-10T09:30:00Z", commit: "abcdef0123" } };
    const host = await mount(<Verify task={task(["fac-evidence"], [pull(11, { rounds: [old, last] })])} repo="o/r" />);
    // 第 1 輪預設收合，展開它與裡面的證據那一步
    for (const b of [...host.querySelectorAll<HTMLElement>('[aria-expanded="false"]')]) await click(b);
    for (const b of [...host.querySelectorAll<HTMLElement>('[aria-expanded="false"]')]) await click(b);
    const readOnly = [...host.querySelectorAll(".verify-pull .text")].filter((t) => t.closest(".annotate-root") === null);
    expect(readOnly.map(chaptersIn)).toEqual([["ask", "record"]]);
  });

  it("手機驗證關卡頁", async () => {
    const host = await mount(<MobileVerify task={task(["fac-evidence"])} repo="o/r" />);
    expect(chaptersIn(host.querySelector(".m-verify-evidence")!)).toEqual(["ask", "record"]);
  });

  it("風險說明有同名標題也不分章", async () => {
    const host = await mount(<Review task={task(["fac-review-flagged"])} repo="o/r" />);
    expect(host.textContent).toContain("要判斷的事。");
    expect(host.querySelector("[data-chapter]")).toBeNull();
  });
});
