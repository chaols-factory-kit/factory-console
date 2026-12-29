// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { PullRequest, Task } from "../../shared/model.ts";
import { deriveSeverity } from "../../shared/severity.ts";
import { clearSentDecisions } from "../actions/sentDecision.ts";
import { settings, stubMatchMedia } from "../settings/gateTestKit.tsx";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { WithFeed } from "../feedback/WithFeed.tsx";
import { MobileReview } from "./MobileReview.tsx";

beforeAll(stubMatchMedia);
afterEach(() => {
  // 已送出的決定與按鈕鎖是模組層級的：上一條送出的不帶到下一條。
  clearSentDecisions();
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  window.sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const NOTE = "## 風險說明 — abc1234\n這一筆落在好撤銷 × 小範圍\n1. 改了登入頁\n2. 動到設定檔";

function pull(over: Partial<PullRequest> = {}): PullRequest {
  return {
    number: 90,
    branch: "task/7",
    state: "open",
    ci: "success",
    head_sha: "sha-1",
    risk_note: { body: NOTE, at: "2026-12-17T01:00:00Z", commit: "abc1234" },
    evidence: null,
    evidence_valid: false,
    impersonated_notes: [],
    ...over,
  } as PullRequest;
}

function task(over: Partial<Task> & { level?: string } = {}): Task {
  const { level = "fac-sev-normal", ...rest } = over;
  return {
    number: 7,
    title: "改登入頁",
    body: "",
    state: "open",
    status_labels: ["fac-review-flagged"],
    kind_labels: [],
    gate_labels: [],
    line: { stations: [], waiting: [], waiting_items: [], previous_state: "fac-in-pr", anomaly: null },
    label_events: [],
    place: null,
    pulls: [pull()],
    severity: deriveSeverity([level]),
    ...rest,
  } as unknown as Task;
}

async function render(t: Task, s = settings(), gate: "known" | "loading" | "failed" = "known"): Promise<{ host: HTMLElement; rerender: (t: Task) => Promise<void> }> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  const draw = async (x: Task): Promise<void> => {
    await act(async () => {
      root.render(
        <Providers>
          <WithFeed>
            <MobileReview task={x} repo="o/r" settings={s} parent={null} parentGate={gate} />
          </WithFeed>
        </Providers>,
      );
    });
  };
  await draw(t);
  return { host, rerender: draw };
}

const button = (host: HTMLElement, text: string): HTMLButtonElement | undefined =>
  [...host.querySelectorAll("button")].find((b) => (b.textContent ?? "").includes(text));

async function click(el: Element | undefined): Promise<void> {
  await act(async () => {
    (el as HTMLElement).dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  });
}

async function open(el: Element): Promise<void> {
  await act(async () => {
    (el as HTMLDetailsElement).open = true;
    el.dispatchEvent(new Event("toggle"));
  });
}

function stubFetch(handler: (url: string, init?: RequestInit) => Response = () => new Response(JSON.stringify({ ok: true }))): ReturnType<typeof vi.fn> {
  const f = vi.fn(async (url: string, init?: RequestInit) => handler(url, init));
  vi.stubGlobal("fetch", f);
  return f;
}

const posts = (f: ReturnType<typeof vi.fn>): [string, RequestInit][] =>
  (f.mock.calls as unknown as [string, RequestInit][]).filter(([, init]) => init?.method === "POST");

const DIFF = "diff --git a/src/a.ts b/src/a.ts\n--- a/src/a.ts\n+++ b/src/a.ts\n@@\n+x\ndiff --git a/docs/b.md b/docs/b.md\n+y\n";

describe("手機審查畫面：第一屏", () => {
  it("有編號、格、CI、風險說明全部點、看過了", async () => {
    stubFetch();
    const { host } = await render(task());
    const t = host.textContent ?? "";
    expect(t).toContain("#7");
    expect(t).toContain("改登入頁");
    expect(t).toContain("CI：成功");
    expect(t).toContain("這一筆落在好撤銷 × 小範圍");
    expect(t).toContain("改了登入頁");
    expect(t).toContain("動到設定檔");
    expect(button(host, "看過了")).not.toBeUndefined();
  });

  it("風險說明當文字節點，不當 HTML", async () => {
    stubFetch();
    const body = "## 風險說明 — abc1234\n格\n<script>window.x=1</script><img src=x onerror=alert(1)>";
    const { host } = await render(task({ pulls: [pull({ risk_note: { body, at: "", commit: "abc1234" } })] }));
    expect(host.querySelector("script")).toBeNull();
    expect(host.querySelector("img[onerror]")).toBeNull();
  });

  it("clean：寫「clean，沒有要看的點」", async () => {
    stubFetch();
    const body = "## 風險說明 — abc1234\nclean";
    const { host } = await render(task({ status_labels: ["fac-review-clean"], pulls: [pull({ risk_note: { body, at: "", commit: "abc1234" } })] }));
    expect(host.textContent).toContain("clean，沒有要看的點");
  });

  it("risk_note 為 null：寫讀不到，沒有看過了", async () => {
    stubFetch();
    const { host } = await render(task({ pulls: [pull({ risk_note: null })] }));
    expect(host.textContent).toContain("讀不到程式檢查結果");
    expect(button(host, "看過了")).toBeUndefined();
  });

  it("主任務還沒讀到：不畫看過了，寫讀取中", async () => {
    stubFetch();
    const { host } = await render(task(), settings(), "loading");
    expect(button(host, "看過了")).toBeUndefined();
    expect(host.querySelector("[data-part='review-parent-unknown']")?.textContent).toBe("讀取中");
  });

  it("主任務讀不到：不畫看過了，寫讀不到主任務的資料", async () => {
    stubFetch();
    const { host } = await render(task(), settings(), "failed");
    expect(button(host, "看過了")).toBeUndefined();
    expect(host.querySelector("[data-part='review-parent-unknown']")?.textContent).toBe("讀不到主任務的資料");
  });

  it("主任務已知：照舊有看過了，沒有讀取中", async () => {
    stubFetch();
    const { host } = await render(task());
    expect(button(host, "看過了")).not.toBeUndefined();
    expect(host.querySelector("[data-part='review-parent-unknown']")).toBeNull();
  });

  it("major 與沒分級：有看過了與讀 diff，沒讀完時停用", async () => {
    stubFetch((url) => (url.endsWith("/diff") ? new Response(DIFF) : new Response("{}")));
    for (const level of ["fac-sev-major", "none"]) {
      const { host } = await render(task({ level }));
      expect(button(host, "看過了")!.disabled, level).toBe(true);
      expect(host.textContent, level).toContain("還有 2 個檔案沒讀");
      expect(host.querySelector(".m-diff"), level).not.toBeNull();
      expect(host.querySelector("details.m-review-files"), level).toBeNull();
      document.body.innerHTML = "";
    }
  });

  it("normal、notice、important：不出現讀 diff，照舊", async () => {
    const f = stubFetch();
    for (const level of ["fac-sev-normal", "fac-sev-notice", "fac-sev-important"]) {
      const { host } = await render(task({ level }));
      expect(host.querySelector(".m-diff"), level).toBeNull();
      expect(host.querySelector("details.m-review-files"), level).not.toBeNull();
      expect(button(host, "看過了")!.disabled, level).toBe(false);
      document.body.innerHTML = "";
    }
    expect(f).toHaveBeenCalledTimes(0);
  });

  it("major 讀完每個檔案：可按，body 帶 seen，只一個 POST", async () => {
    const f = stubFetch((url) => (url.endsWith("/diff") ? new Response(DIFF) : new Response(JSON.stringify({ ok: true }))));
    const { host } = await render(task({ level: "fac-sev-major" }));
    for (const label of ["標成讀過", "標成讀過"]) await click(button(host, label));
    expect(button(host, "看過了")!.disabled).toBe(false);
    await click(button(host, "看過了"));
    const p = posts(f);
    expect(p).toHaveLength(1);
    expect(JSON.parse(p[0]![1].body as string)).toEqual({ seen: ["fac-review-flagged"] });
  });

  it("major 檔案數 0：視為讀完，可按", async () => {
    stubFetch((url) => (url.endsWith("/diff") ? new Response("") : new Response("{}")));
    const { host } = await render(task({ level: "fac-sev-major" }));
    expect(host.textContent).toContain("沒有改動的檔案");
    expect(button(host, "看過了")!.disabled).toBe(false);
  });

  it("major diff 讀失敗：停用並寫原因", async () => {
    stubFetch(() => new Response("爛了", { status: 500 }));
    const { host } = await render(task({ level: "fac-sev-major" }));
    expect(button(host, "看過了")!.disabled).toBe(true);
    expect(host.textContent).toContain("讀不到改動檔案");
  });

  it("major 讀完後 PR 有新 commit：停用，評論不送並寫畫面已過期", async () => {
    const f = stubFetch((url) => (url.endsWith("/diff") ? new Response(DIFF) : new Response("{}")));
    const { host, rerender } = await render(task({ level: "fac-sev-major" }));
    for (const label of ["標成讀過", "標成讀過"]) await click(button(host, label));
    await rerender(task({ level: "fac-sev-major", pulls: [pull({ head_sha: "sha-2" })] }));
    expect(button(host, "看過了")!.disabled).toBe(true);
    expect(host.textContent).toContain("畫面已過期，請重新整理");
    expect(posts(f)).toHaveLength(0);
  });

  it("major 沒讀完：評論與退回照常可用", async () => {
    stubFetch((url) => (url.endsWith("/diff") ? new Response(DIFF) : new Response("{}")));
    const { host } = await render(task({ level: "fac-sev-major" }));
    expect(button(host, "送出評論")!.disabled).toBe(false);
    expect(button(host, "退回到")!.disabled).toBe(false);
  });

  it("設定說這一關不停時沒有看過了", async () => {
    stubFetch();
    const { host } = await render(task({ gate_labels: ["fac-gate-reviewed"] }));
    expect(button(host, "看過了")).toBeUndefined();
  });

  it("兩個 PR：各一段，看過了只有一顆", async () => {
    stubFetch();
    const { host } = await render(task({ pulls: [pull(), pull({ number: 91, branch: "task/7b" })] }));
    expect(host.querySelectorAll(".m-review-pull")).toHaveLength(2);
    expect([...host.querySelectorAll("button")].filter((b) => b.textContent === "看過了")).toHaveLength(1);
  });
});

describe("手機審查畫面：看過了", () => {
  it("body 帶 seen，成功不重讀，沒有回待決定連結", async () => {
    const f = stubFetch();
    const reload = vi.fn();
    vi.stubGlobal("location", { ...window.location, reload });
    const { host } = await render(task());
    await click(button(host, "看過了"));
    const p = posts(f);
    expect(p).toHaveLength(1);
    expect(p[0]![0]).toBe("/api/tasks/7/reviewed");
    expect(JSON.parse(p[0]![1].body as string)).toEqual({ seen: ["fac-review-flagged"] });
    expect(reload).not.toHaveBeenCalled();
    expect(host.textContent).toContain("已標記看過了");
    expect(host.textContent).not.toContain("回待決定");
    expect(host.querySelector('a[href="#/m"]')).toBeNull();
  });

  it("失敗顯示「送出失敗：原文」", async () => {
    stubFetch(() => new Response(JSON.stringify({ ok: false, error: "GitHub 說不行" }), { status: 502 }));
    const { host } = await render(task());
    await click(button(host, "看過了"));
    expect(host.textContent).toContain("送出失敗：GitHub 說不行");
  });
});

describe("手機審查畫面：評論", () => {
  async function openComment(host: HTMLElement): Promise<HTMLTextAreaElement> {
    await open(host.querySelector("details.m-review-comment")!);
    return host.querySelector("textarea")!;
  }

  async function type(el: HTMLTextAreaElement, v: string): Promise<void> {
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
      set.call(el, v);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    });
  }

  it("收起；空白評論不送並提示", async () => {
    const f = stubFetch();
    const { host } = await render(task());
    expect(host.querySelector<HTMLDetailsElement>("details.m-review-comment")!.open).toBe(false);
    const ta = await openComment(host);
    await type(ta, "   ");
    await click(button(host, "送出評論"));
    expect(posts(f)).toHaveLength(0);
    expect(host.textContent).toContain("請填評論內容");
  });

  it("送出：只送這個 PR 的 body", async () => {
    const f = stubFetch();
    const { host } = await render(task());
    await type(await openComment(host), " 看過，有疑問 ");
    await click(button(host, "送出評論"));
    const p = posts(f);
    expect(p).toHaveLength(1);
    expect(p[0]![0]).toBe("/api/pulls/90/review");
    expect(JSON.parse(p[0]![1].body as string)).toEqual({ body: "看過，有疑問" });
  });

  it("狀態標籤在載入後變了：不送，寫畫面已過期", async () => {
    const f = stubFetch();
    const { host, rerender } = await render(task());
    await type(await openComment(host), "意見");
    await rerender(task({ status_labels: ["fac-evidence"] }));
    await click(button(host, "送出評論"));
    expect(posts(f)).toHaveLength(0);
    expect(host.textContent).toContain("畫面已過期，請重新整理");
  });

  it("送出中三個按鈕停用", async () => {
    let release: (r: Response) => void = () => {};
    const f = vi.fn(
      () =>
        new Promise<Response>((res) => {
          release = res;
        }),
    );
    vi.stubGlobal("fetch", f);
    const { host } = await render(task());
    await type(await openComment(host), "意見");
    host.querySelector("details.m-step-back")!.setAttribute("open", "");
    await click(button(host, "送出評論"));
    expect(button(host, "看過了")!.disabled).toBe(true);
    const sent = host.querySelector('button[data-state="sent"]') as HTMLButtonElement;
    expect(sent.textContent).toContain("已送出");
    expect(sent.disabled).toBe(true);
    expect(host.textContent).not.toContain("送出中");
    expect(button(host, "退回到")!.disabled).toBe(true);
    await act(async () => {
      release(new Response(JSON.stringify({ ok: true })));
    });
  });
});

describe("手機審查畫面：改動檔案", () => {
  it("收起時零次 diff 請求，展開一次，只列路徑", async () => {
    const f = stubFetch((url) => (url.endsWith("/diff") ? new Response(DIFF) : new Response(JSON.stringify({ ok: true }))));
    const { host } = await render(task());
    expect(f).toHaveBeenCalledTimes(0);
    const d = host.querySelector("details.m-review-files")!;
    await open(d);
    await open(d);
    const diffCalls = f.mock.calls.filter(([u]) => String(u).endsWith("/api/pulls/90/diff"));
    expect(diffCalls).toHaveLength(1);
    expect(host.textContent).toContain("src/a.ts");
    expect(host.textContent).toContain("docs/b.md");
    expect(host.textContent).not.toContain("+x");
  });

  it("檔案清單還在讀：畫占位，不寫讀取中", async () => {
    stubFetch(() => new Promise<Response>(() => {}) as never);
    const { host } = await render(task());
    await open(host.querySelector("details.m-review-files")!);
    const d = host.querySelector("details.m-review-files")!;
    expect(d.textContent).not.toContain("讀取中");
    expect(d.querySelector('[role="status"] .skel')).not.toBeNull();
  });

  it("diff 讀失敗：寫原因", async () => {
    stubFetch(() => new Response("爛了", { status: 500 }));
    const { host } = await render(task());
    await open(host.querySelector("details.m-review-files")!);
    expect(host.textContent).toContain("讀改動檔案失敗");
  });
});

describe("手機審查畫面：退回與預算", () => {
  it("退回區在", async () => {
    stubFetch();
    const { host } = await render(task());
    expect(host.querySelector("details.m-step-back")).not.toBeNull();
  });

  it("major 閒置推進 60 秒：/diff 只一次、POST 零次", async () => {
    vi.useFakeTimers();
    const f = stubFetch((url) => (url.endsWith("/diff") ? new Response(DIFF) : new Response("{}")));
    await render(task({ level: "fac-sev-major" }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(f.mock.calls.filter(([u]) => String(u).endsWith("/diff"))).toHaveLength(1);
    expect(posts(f)).toHaveLength(0);
  });

  it("閒置推進 60 秒：/diff 與任何 POST 零次增加", async () => {
    vi.useFakeTimers();
    const f = stubFetch();
    await render(task());
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(f).toHaveBeenCalledTimes(0);
  });
});

describe("手機樣式（審查畫面）", () => {
  const css = readFileSync(join(import.meta.dirname, "mobile.css"), "utf8");
  it("審查畫面的按鈕 min-height 48px", () => {
    expect(css).toMatch(/\.m-review\s+button[^{]*\{[^}]*min-height:\s*48px/);
    expect(css).toMatch(/\.m-review\s+summary[^{]*\{[^}]*min-height:\s*48px/);
  });
});
