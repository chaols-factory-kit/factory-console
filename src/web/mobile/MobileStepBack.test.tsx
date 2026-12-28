// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Task } from "../../shared/model.ts";
import { deriveSeverity } from "../../shared/severity.ts";
import { Providers } from "../Providers.tsx";
import { clearSentDecisions } from "../actions/sentDecision.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { WithFeed } from "../feedback/WithFeed.tsx";
import { MobileStepBack } from "./MobileStepBack.tsx";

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

function task(over: Partial<Task> & { prev?: string | null; anomaly?: boolean; level?: string } = {}): Task {
  const { prev = "fac-in-pr", anomaly = false, level = "fac-sev-normal", ...rest } = over;
  return {
    number: 7,
    title: "t",
    body: "",
    state: "open",
    status_labels: ["fac-evidence"],
    kind_labels: [],
    line: { stations: [], waiting: [], waiting_items: [], previous_state: prev, anomaly: anomaly ? "x" : null },
    label_events: [],
    place: null,
    pulls: [],
    severity: deriveSeverity([level]),
    ...rest,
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
          <MobileStepBack task={t} />
        </WithFeed>
      </Providers>,
    );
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

function stubFetch(status = 200, body: unknown = { ok: true }): ReturnType<typeof vi.fn> {
  const f = vi.fn(async () => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal("fetch", f);
  return f;
}

describe("MobileStepBack", () => {
  it("預設收起，展開前沒有按鈕", async () => {
    const host = await mount(task());
    const d = host.querySelector("details")!;
    expect(d.open).toBe(false);
    expect(host.textContent).toContain("fac-ready");
  });

  it("按退回只出確認，零次送出；取消不送", async () => {
    const f = stubFetch();
    const host = await mount(task());
    host.querySelector("details")!.open = true;
    await click(button(host, "退回到 fac-ready")!);
    expect(f).toHaveBeenCalledTimes(0);
    expect(host.textContent).toContain("會把這一筆從 fac-evidence 退回 fac-ready");
    await click(button(host, "取消")!);
    expect(f).toHaveBeenCalledTimes(0);
    expect(button(host, "確定退回")).toBeUndefined();
  });

  it("確定退回恰一次，body 與電腦版相同，成功不重讀", async () => {
    const f = stubFetch();
    const reload = vi.fn();
    vi.stubGlobal("location", { ...window.location, reload });
    const host = await mount(task());
    host.querySelector("details")!.open = true;
    await click(button(host, "退回到 fac-ready")!);
    await click(button(host, "確定退回")!);
    expect(f).toHaveBeenCalledTimes(1);
    const [path, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(path).toBe("/api/tasks/7/step-back");
    expect(JSON.parse(init.body as string)).toEqual({ from: "fac-evidence", to: "fac-ready" });
    expect(reload).not.toHaveBeenCalled();
    expect(host.textContent).toContain("已退回");
    expect(host.textContent).not.toContain("回待決定");
    expect(host.querySelector('a[href="#/m"]')).toBeNull();
  });

  it("按下去那一刻是「✓ 已送出」，沒有「送出中」", async () => {
    let release: (r: Response) => void = () => {};
    vi.stubGlobal("fetch", () => new Promise<Response>((res) => (release = res)));
    const host = await mount(task());
    host.querySelector("details")!.open = true;
    await click(button(host, "退回到 fac-ready")!);
    await click(button(host, "確定退回")!);
    const sent = host.querySelector('button[data-state="sent"]') as HTMLButtonElement;
    expect(sent.textContent).toContain("已送出");
    expect(sent.disabled).toBe(true);
    expect(host.textContent).not.toContain("送出中");
    await act(async () => release(new Response(JSON.stringify({ ok: true }))));
  });

  it("失敗顯示「送出失敗：原文」", async () => {
    stubFetch(409, { ok: false, error: "STALE 變了" });
    const host = await mount(task());
    host.querySelector("details")!.open = true;
    await click(button(host, "退回到 fac-ready")!);
    await click(button(host, "確定退回")!);
    expect(host.textContent).toContain("送出失敗：STALE 變了");
    expect(host.querySelector('a[href="#/m"]')).toBeNull();
  });

  it("四格都出現，含 major", async () => {
    for (const level of ["fac-sev-normal", "fac-sev-notice", "fac-sev-important", "fac-sev-major"]) {
      const host = await mount(task({ level }));
      expect(button(host, "退回到 fac-ready")).not.toBeUndefined();
      document.body.innerHTML = "";
    }
  });

  it("審查站：確認字句寫退回 fac-ready，送出的 to 是 fac-ready", async () => {
    for (const label of ["fac-review-clean", "fac-review-flagged"]) {
      // 每一輪是一次獨立的決定：上一輪的按鈕鎖不帶過來。
      clearSentDecisions();
      const f = stubFetch();
      const host = await mount(task({ status_labels: [label] }));
      host.querySelector("details")!.open = true;
      await click(button(host, "退回到 fac-ready")!);
      expect(host.textContent).toContain(`會把這一筆從 ${label} 退回 fac-ready`);
      await click(button(host, "確定退回")!);
      const [, init] = f.mock.calls[0] as unknown as [string, RequestInit];
      expect(JSON.parse(init.body as string)).toEqual({ from: label, to: "fac-ready" });
      document.body.innerHTML = "";
    }
  });

  it("驗證、審查的上一個標籤是 null 也能退回 fac-ready", async () => {
    const host = await mount(task({ prev: null }));
    expect(button(host, "退回到 fac-ready")).not.toBeUndefined();
  });

  it("其他站照舊退回上一個標籤", async () => {
    const f = stubFetch();
    const host = await mount(task({ status_labels: ["fac-ready"], prev: "fac-triage" }));
    host.querySelector("details")!.open = true;
    await click(button(host, "退回到 fac-triage")!);
    expect(host.textContent).toContain("會把這一筆從 fac-ready 退回 fac-triage");
    await click(button(host, "確定退回")!);
    const [, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(init.body as string)).toEqual({ from: "fac-ready", to: "fac-triage" });
  });

  it("不能退回時不出按鈕並寫原因", async () => {
    const closed = await mount(task({ state: "closed" } as Partial<Task>));
    expect(button(closed, "退回到")).toBeUndefined();
    expect(closed.textContent).toContain("已關掉");
    document.body.innerHTML = "";
    const anomaly = await mount(task({ anomaly: true }));
    expect(button(anomaly, "退回到")).toBeUndefined();
    expect(anomaly.textContent).toContain("異常");
    document.body.innerHTML = "";
    const two = await mount(task({ status_labels: ["fac-evidence", "fac-ready"] }));
    expect(button(two, "退回到")).toBeUndefined();
    expect(two.textContent).toContain("狀態標籤");
    document.body.innerHTML = "";
    const none = await mount(task({ status_labels: ["fac-ready"], prev: null }));
    expect(button(none, "退回到")).toBeUndefined();
    expect(none.textContent).toContain("沒有上一個");
  });
});
