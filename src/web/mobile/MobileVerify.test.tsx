// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { PullRequest, Task } from "../../shared/model.ts";
import { deriveSeverity } from "../../shared/severity.ts";
import { applyQueuedLocal } from "../actions/queuedLocal.ts";
import { clearSentDecisions } from "../actions/sentDecision.ts";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { WithFeed } from "../feedback/WithFeed.tsx";
import { MobileVerify } from "./MobileVerify.tsx";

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
  // 已送出的決定與按鈕鎖是模組層級的：上一條送出的不帶到下一條。
  clearSentDecisions();
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

function pull(n: number, over: Partial<PullRequest> = {}): PullRequest {
  return {
    number: n,
    state: "open",
    ci: "success",
    head_sha: `sha${n}`,
    risk_note: { body: "## 風險說明 — abc\n第一點" },
    evidence: { body: `## 證據 — ${n}\n證據內文` },
    evidence_valid: true,
    ...over,
  } as unknown as PullRequest;
}

function task(level: string | null, pulls: PullRequest[], labels = ["fac-evidence"]): Task {
  return {
    number: 7,
    title: "t",
    body: "",
    state: "open",
    status_labels: labels,
    kind_labels: [],
    line: { stations: [], waiting: [], waiting_items: [], previous_state: "fac-in-pr", anomaly: null },
    label_events: [],
    place: null,
    pulls,
    severity: deriveSeverity(level === null ? [] : [level]),
  } as unknown as Task;
}

async function mount(t: Task): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(
      <Providers>
        <WithFeed>
          <MobileVerify task={t} repo="o/r" />
        </WithFeed>
      </Providers>,
    );
  });
  return host;
}

const button = (host: HTMLElement, text: string): HTMLButtonElement | undefined =>
  [...host.querySelectorAll("button")].find((b) => (b.textContent ?? "").trim() === text);

async function click(el: HTMLElement): Promise<void> {
  await act(async () => {
    el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  });
}

function stubFetch(status = 200, body: unknown = { ok: true }): ReturnType<typeof vi.fn> {
  const f = vi.fn(async (url: string) =>
    String(url).includes("evidence-index") ? new Response(JSON.stringify({ files: [] })) : new Response(JSON.stringify(body), { status }),
  );
  vi.stubGlobal("fetch", f);
  return f;
}

const DIFF = [
  "diff --git a/a.ts b/a.ts",
  "--- a/a.ts",
  "+++ b/a.ts",
  "@@ -1 +1 @@",
  "-x",
  "+y",
  "diff --git a/b.ts b/b.ts",
  "--- a/b.ts",
  "+++ b/b.ts",
  "@@ -1 +1 @@",
  "-p",
  "+q",
  "",
].join("\n");

function stubDiffFetch(): ReturnType<typeof vi.fn> {
  const f = vi.fn(async (url: string) => {
    const u = String(url);
    if (u.includes("evidence-index")) return new Response(JSON.stringify({ files: [] }));
    if (u.endsWith("/diff")) return new Response(DIFF);
    return new Response(JSON.stringify({ ok: true }));
  });
  vi.stubGlobal("fetch", f);
  return f;
}

const posts =(f: ReturnType<typeof vi.fn>): unknown[][] =>
  f.mock.calls.filter((c) => (c[1] as RequestInit | undefined)?.method === "POST");

describe("MobileVerify", () => {
  it("按「合併 PR」只出確認，零次送出；取消不送", async () => {
    const f = stubFetch();
    const host = await mount(task("fac-sev-normal", [pull(11)]));
    expect(host.textContent).toContain("證據內文");
    await click(button(host, "合併 PR")!);
    expect(posts(f)).toHaveLength(0);
    expect(host.textContent).toContain("上線站不回滾");
    await click(button(host, "取消")!);
    expect(posts(f)).toHaveLength(0);
    expect(button(host, "確定合併")).toBeUndefined();
  });

  it("確定合併恰一次，body 帶 headSha，成功後全部停用", async () => {
    const f = stubFetch(200, { ok: true, queued: true, position: 2 });
    const reload = vi.fn();
    vi.stubGlobal("location", { ...window.location, reload });
    const host = await mount(task("fac-sev-normal", [pull(11)]));
    await click(button(host, "合併 PR")!);
    await click(button(host, "確定合併")!);
    const sent = posts(f);
    expect(sent).toHaveLength(1);
    expect(sent[0]![0]).toBe("/api/pulls/11/merge");
    expect(JSON.parse((sent[0]![1] as RequestInit).body as string)).toEqual({ headSha: "sha11" });
    // 送進佇列的不寫「已合併」；「合併中」那一行等畫面拿到的 task 帶 queue（下面那一段記號）
    expect(host.textContent).not.toContain("已合併");
    expect(button(host, "確定合併")).toBeUndefined();
    expect(button(host, "合併 PR")!.disabled).toBe(true);
    expect(reload).not.toHaveBeenCalled();
    // 跟桌面同一段：記下「已進佇列」，輪詢回來之前畫面先讀得到
    const marked = applyQueuedLocal([task("fac-sev-normal", [pull(11)])]);
    expect(marked[0]!.pulls[0]!.queue).toEqual({ position: 2, state: "QUEUED" });
  });

  it("按下去那一刻是「✓ 已送出」，沒有「送出中」，也沒有回待決定連結", async () => {
    let release: (r: Response) => void = () => {};
    vi.stubGlobal("fetch", (url: string) =>
      String(url).includes("evidence-index")
        ? Promise.resolve(new Response(JSON.stringify({ files: [] })))
        : new Promise<Response>((res) => (release = res)),
    );
    const host = await mount(task("fac-sev-normal", [pull(11)]));
    await click(button(host, "合併 PR")!);
    await click(button(host, "確定合併")!);
    const sent = host.querySelector('button[data-state="sent"]') as HTMLButtonElement;
    expect(sent.textContent).toContain("已送出");
    expect(host.textContent).not.toContain("送出中");
    expect(host.textContent).not.toContain("回待決定");
    await act(async () => release(new Response(JSON.stringify({ ok: true }))));
  });

  it("important 沒勾「我認帳」時確定合併停用", async () => {
    const f = stubFetch();
    const host = await mount(task("fac-sev-important", [pull(11)]));
    await click(button(host, "合併 PR")!);
    expect(button(host, "確定合併")!.disabled).toBe(true);
    await click(host.querySelector('input[type="checkbox"]')!);
    expect(button(host, "確定合併")!.disabled).toBe(false);
    await click(button(host, "確定合併")!);
    expect(posts(f)).toHaveLength(1);
  });

  it("major 與沒分級：合併 PR 停用到讀完，讀完要勾我認帳，送出恰一次", async () => {
    for (const level of ["fac-sev-major", null]) {
      // 每一輪是一次獨立的決定：上一輪的按鈕鎖不帶過來。
      clearSentDecisions();
      const f = stubDiffFetch();
      const host = await mount(task(level, [pull(11)]));
      expect(button(host, "合併 PR")!.disabled, String(level)).toBe(true);
      expect(host.textContent).toContain("還有 2 個檔案沒讀");
      const marks = [...host.querySelectorAll("details.m-diff-file")];
      await click(button(marks[0] as HTMLElement, "標成讀過")!);
      expect(host.textContent).toContain("還有 1 個檔案沒讀");
      expect(button(host, "合併 PR")!.disabled).toBe(true);
      await click(button(marks[1] as HTMLElement, "標成讀過")!);
      expect(host.textContent).not.toContain("個檔案沒讀");
      await click(button(host, "合併 PR")!);
      expect(button(host, "確定合併")!.disabled).toBe(true);
      await click(host.querySelector('input[type="checkbox"]')!);
      await click(button(host, "確定合併")!);
      expect(posts(f)).toHaveLength(1);
      document.body.innerHTML = "";
      window.sessionStorage.clear();
    }
  });

  it("major 讀完仍要有證據與 CI 不是失敗", async () => {
    stubDiffFetch();
    const host = await mount(task("fac-sev-major", [pull(11, { ci: "failure" })]));
    for (const m of host.querySelectorAll("details.m-diff-file")) await click(button(m as HTMLElement, "標成讀過")!);
    expect(button(host, "合併 PR")!.disabled).toBe(true);
    expect(host.textContent).toContain("CI 是紅的");
    window.sessionStorage.clear();
  });

  it("兩個 PR 各自的 diff 各自擋", async () => {
    stubDiffFetch();
    const host = await mount(task("fac-sev-major", [pull(11), pull(12)]));
    const arts = [...host.querySelectorAll("article")] as HTMLElement[];
    for (const m of arts[0]!.querySelectorAll("details.m-diff-file")) await click(button(m as HTMLElement, "標成讀過")!);
    expect(button(arts[0]!, "合併 PR")!.disabled).toBe(false);
    expect(button(arts[1]!, "合併 PR")!.disabled).toBe(true);
    window.sessionStorage.clear();
  });

  it("normal 與 notice 不讀 diff、不勾；important 要勾但不讀 diff", async () => {
    for (const level of ["fac-sev-normal", "fac-sev-notice", "fac-sev-important"]) {
      const f = stubDiffFetch();
      const host = await mount(task(level, [pull(11)]));
      expect(f.mock.calls.some((c) => String(c[0]).endsWith("/diff")), level).toBe(false);
      await click(button(host, "合併 PR")!);
      expect(host.querySelector('input[type="checkbox"]') !== null, level).toBe(level === "fac-sev-important");
      document.body.innerHTML = "";
    }
  });

  it("沒有證據：沒有「合併 PR」並寫沒有證據", async () => {
    stubFetch();
    const host = await mount(task("fac-sev-normal", [pull(11, { evidence: null, evidence_valid: false })]));
    expect(host.textContent).toContain("沒有證據");
    expect(button(host, "合併 PR")).toBeUndefined();
  });

  it("CI 紅：停用並寫原因", async () => {
    stubFetch();
    const host = await mount(task("fac-sev-normal", [pull(11, { ci: "failure" })]));
    expect(button(host, "合併 PR")!.disabled).toBe(true);
    expect(host.textContent).toContain("CI 是紅的");
  });

  it("head sha 變了：顯示 server 的原文，保留勾選", async () => {
    stubFetch(409, { ok: false, error: "STALE head 變了" });
    const host = await mount(task("fac-sev-important", [pull(11)]));
    await click(button(host, "合併 PR")!);
    await click(host.querySelector('input[type="checkbox"]')!);
    await click(button(host, "確定合併")!);
    expect(host.textContent).toContain("送出失敗：STALE head 變了");
    await click(button(host, "合併 PR")!);
    expect((host.querySelector('input[type="checkbox"]') as HTMLInputElement).checked).toBe(true);
  });

  it("兩個 PR：開第二個確認會收掉第一個", async () => {
    stubFetch();
    const host = await mount(task("fac-sev-normal", [pull(11), pull(12)]));
    const merges = [...host.querySelectorAll("button")].filter((b) => b.textContent === "合併 PR");
    expect(merges).toHaveLength(2);
    await click(merges[0]!);
    await click(merges[1]!);
    expect(host.querySelectorAll('[aria-label="確認合併"]')).toHaveLength(1);
  });

  // a 在 b 前面
  const before = (a: Element, b: Element): boolean => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

  function stubIndex(): void {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        String(url).includes("evidence-index")
          ? new Response(JSON.stringify({ files: [{ name: "a.png", kind: "image" }, { name: "b.png", kind: "image" }] }))
          : new Response(JSON.stringify({ ok: true })),
      ),
    );
  }

  const withImage = (n: number): PullRequest => pull(n, { evidence: { body: "證據內文\n\n![圖](a.png)" } as PullRequest["evidence"] });

  it("順序：頁首、每一個 PR 一段證據全文、其他截圖與錄影；兩個 PR 各自照順序", async () => {
    stubIndex();
    const host = await mount(task("fac-sev-normal", [withImage(11), withImage(12)]));
    const arts = [...host.querySelectorAll("article")];
    expect(arts).toHaveLength(2);
    for (const art of arts) {
      const text = art.querySelector(".m-verify-evidence .text")!;
      const others = art.querySelector('[data-block="verify-thumbs"]')!;
      expect(before(text, others)).toBe(true);
      expect([...art.querySelectorAll(".ul-thumbs")].every((t) => before(text, t))).toBe(true);
      expect(others.querySelector("summary")!.textContent).toBe("其他截圖與錄影（1）");
      expect(before(others, button(art as HTMLElement, "合併 PR")!)).toBe(true);
    }
  });

  it("不能標註時也只列文章沒用到的，不再一張一張原尺寸列出", async () => {
    stubIndex();
    const host = await mount(task("fac-sev-normal", [withImage(11)], ["fac-in-pr"]));
    expect(host.querySelector('[data-block="verify-thumbs"] summary')?.textContent).toBe("其他截圖與錄影（1）");
    expect(host.querySelector("figure.evidence-file")).toBeNull();
    const text = host.querySelector(".m-verify-evidence .text")!;
    expect(before(text, host.querySelector('[data-block="verify-thumbs"]')!)).toBe(true);
  });

  it("閒置推進 60 秒，不新增請求", async () => {
    vi.useFakeTimers();
    try {
      const f = stubFetch();
      await mount(task("fac-sev-normal", [pull(11)]));
      const before = f.mock.calls.length;
      await act(async () => {
        vi.advanceTimersByTime(60_000);
      });
      expect(f.mock.calls.length).toBe(before);
      expect(posts(f)).toHaveLength(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("mobile.css：驗證畫面按鈕 min-height 48px", () => {
    const css = readFileSync(join(process.cwd(), "src/web/mobile/mobile.css"), "utf8");
    expect(css).toMatch(/\.m-verify button\s*\{[^}]*min-height:\s*48px/);
  });
});
