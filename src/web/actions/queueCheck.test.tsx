// @vitest-environment jsdom
// 佇列還沒定時，合併與退回照 queue_check 畫；「現在誰在動」也是（specs/load-queue-late/ Boundary A）。
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { PullRequest, Task } from "../../shared/model.ts";
import { deriveSeverity } from "../../shared/severity.ts";
import { MobileVerify } from "../mobile/MobileVerify.tsx";
import { ActionDock } from "../task/ActionDock.tsx";
import { Verify } from "../task/stations/Verify.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { TestShell } from "../testing.tsx";
import { applyQueuedLocal } from "./queuedLocal.ts";

const PENDING = "合併佇列還在讀，讀完才能按";
const UNREADABLE = "合併佇列沒讀到，可能已經在排隊";
const REASON = "502 Bad Gateway";

type Check = NonNullable<Task["queue_check"]>;
const pending: Check = { status: "pending" };
const unreadable: Check = { status: "unreadable", reason: REASON };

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
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

const pull = {
  number: 9,
  branch: "task/7",
  state: "open",
  ci: "success",
  head_sha: "bbbbbbb",
  risk_note: null,
  evidence: { body: "## 證據 — bbbbbbb\n證據內文", at: "2026-12-04T00:00:00Z", commit: "bbbbbbb" },
  evidence_valid: true,
  rounds: [],
  impersonated_notes: [],
} as unknown as PullRequest;

function task(check?: Check, over: Partial<Task> = {}): Task {
  return {
    number: 7,
    title: "t",
    body: "",
    state: "open",
    status_labels: ["fac-evidence"],
    kind_labels: [],
    severity: deriveSeverity(["fac-sev-normal"]),
    line: { stations: [], edges: [], waiting: [], waiting_items: [], previous_state: "fac-review-clean", anomaly: false, unknown_labels: [] },
    label_events: [],
    decisions: [],
    place: { box: "驗證關卡", state: "waiting" },
    pulls: [pull],
    ...(check === undefined ? {} : { queue_check: check }),
    ...over,
  } as unknown as Task;
}

function stubFetch(): ReturnType<typeof vi.fn> {
  const f = vi.fn(async (url: string) =>
    String(url).includes("evidence-index") ? new Response(JSON.stringify({ files: [] })) : new Response(JSON.stringify({ ok: true })),
  );
  vi.stubGlobal("fetch", f);
  return f;
}

async function mount(node: React.ReactNode) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  const render = async (next: React.ReactNode): Promise<void> => {
    await act(async () => root.render(<TestShell>{next}</TestShell>));
  };
  await render(node);
  return { host, render };
}

const button = (host: HTMLElement, text: string): HTMLButtonElement | undefined =>
  [...host.querySelectorAll("button")].find((b) => (b.textContent ?? "").trim() === text);
const click = async (el: HTMLElement): Promise<void> => {
  await act(async () => el.click());
};
const count = (host: HTMLElement, text: string): number => (host.textContent ?? "").split(text).length - 1;
const note = (host: HTMLElement): HTMLElement | null => host.querySelector("[data-queue-check]");

const desktop = (t: Task) => <ActionDock task={t} />;
const mobile = (t: Task) => <MobileVerify task={t} repo="o/r" />;

describe("電腦：合併與退回", () => {
  it("還沒讀到：兩顆都不能按，共用一行原因", async () => {
    stubFetch();
    const { host } = await mount(desktop(task(pending)));
    expect(button(host, "合併 PR #9")!.disabled).toBe(true);
    expect(button(host, "退回")!.disabled).toBe(true);
    expect(count(host, PENDING)).toBe(1);
    // 原因跟按鈕在同一條貼底的列裡
    expect(host.querySelector('[data-block="return-bar"]')!.textContent).toContain(PENDING);
  });

  it("讀失敗：兩顆照原條件，旁邊黃字", async () => {
    stubFetch();
    const { host } = await mount(desktop(task(unreadable)));
    expect(button(host, "合併 PR #9")!.disabled).toBe(false);
    expect(button(host, "退回")!.disabled).toBe(false);
    expect(count(host, UNREADABLE)).toBe(1);
    expect(note(host)!.getAttribute("style")).toContain("var(--warn)");
    expect(host.textContent).not.toContain(PENDING);
  });

  it("沒有欄位：兩顆可以按，沒有那一行", async () => {
    stubFetch();
    const { host } = await mount(desktop(task()));
    expect(button(host, "合併 PR #9")!.disabled).toBe(false);
    expect(button(host, "退回")!.disabled).toBe(false);
    expect(note(host)).toBeNull();
  });

  it("合併原本就被擋：照原本不畫合併，還沒讀到時退回一樣不能按", async () => {
    stubFetch();
    const red = { ...pull, ci: "failure" } as PullRequest;
    const { host } = await mount(desktop(task(pending, { pulls: [red] })));
    expect(button(host, "合併 PR #9")).toBeUndefined();
    expect(host.textContent).toContain("CI 是紅的");
    expect(button(host, "退回")!.disabled).toBe(true);
    expect(host.textContent).toContain(PENDING);
  });

  it("退回表單開著時變成還沒讀到：送不出去", async () => {
    const f = stubFetch();
    const view = await mount(desktop(task()));
    await click(button(view.host, "退回")!);
    const field = view.host.querySelector("textarea")!;
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
      set.call(field, "改一下");
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(button(view.host, "送出退回")!.disabled).toBe(false);
    await view.render(desktop(task(pending)));
    expect(button(view.host, "送出退回")!.disabled).toBe(true);
    expect(view.host.textContent).toContain(PENDING);
    await click(button(view.host, "送出退回")!);
    expect(f.mock.calls.filter((c) => String(c[0]).includes("step-back"))).toHaveLength(0);
  });

  it("重讀讀到佇列之後：那一行消失，按鈕恢復", async () => {
    stubFetch();
    const view = await mount(desktop(task(pending)));
    await view.render(desktop(task()));
    expect(button(view.host, "合併 PR #9")!.disabled).toBe(false);
    expect(button(view.host, "退回")!.disabled).toBe(false);
    expect(note(view.host)).toBeNull();
  });
});

describe("手機：合併與退回", () => {
  it("還沒讀到：兩顆都不能按，共用一行原因", async () => {
    stubFetch();
    const { host } = await mount(mobile(task(pending)));
    expect(button(host, "合併 PR")!.disabled).toBe(true);
    expect(button(host, "退回到 fac-ready")!.disabled).toBe(true);
    expect(count(host, PENDING)).toBe(1);
  });

  it("讀失敗：兩顆照原條件，旁邊黃字", async () => {
    stubFetch();
    const { host } = await mount(mobile(task(unreadable)));
    expect(button(host, "合併 PR")!.disabled).toBe(false);
    expect(button(host, "退回到 fac-ready")!.disabled).toBe(false);
    expect(count(host, UNREADABLE)).toBe(1);
  });

  it("沒有欄位：兩顆可以按，沒有那一行", async () => {
    stubFetch();
    const { host } = await mount(mobile(task()));
    expect(button(host, "合併 PR")!.disabled).toBe(false);
    expect(button(host, "退回到 fac-ready")!.disabled).toBe(false);
    expect(note(host)).toBeNull();
  });

  it("合併確認框開著時變成還沒讀到：確認那一顆不能按，沒有送出", async () => {
    const f = stubFetch();
    const view = await mount(mobile(task()));
    await click(button(view.host, "合併 PR")!);
    expect(button(view.host, "確定合併")!.disabled).toBe(false);
    await view.render(mobile(task(pending)));
    expect(button(view.host, "確定合併")!.disabled).toBe(true);
    await click(button(view.host, "確定合併")!);
    expect(f.mock.calls.filter((c) => String(c[0]).includes("/merge"))).toHaveLength(0);
  });
});

describe("現在誰在動", () => {
  const views = {
    "電腦與手機任務頁的驗證站": (t: Task) => <Verify task={t} repo="o/r" />,
    手機驗證畫面: mobile,
  };
  const moving = (host: HTMLElement): HTMLElement | null => host.querySelector('[data-block="moving-now"]');

  for (const [name, view] of Object.entries(views)) {
    it(`${name}：還沒讀到寫「確認是否在合併中」，不寫「待決定」`, async () => {
      stubFetch();
      const { host } = await mount(view(task(pending)));
      expect(moving(host)!.textContent).toContain("現在誰在動");
      expect(moving(host)!.textContent).toContain("確認是否在合併中");
      expect(moving(host)!.textContent).not.toContain("待決定");
    });

    it(`${name}：讀失敗寫出原因；沒有欄位不畫`, async () => {
      stubFetch();
      const m = await mount(view(task(unreadable)));
      expect(moving(m.host)!.textContent).toContain(`讀不到：${REASON}`);
      await m.render(view(task()));
      expect(moving(m.host)).toBeNull();
    });
  }
});

describe("剛送進佇列", () => {
  it("本機補上 queue 時同時拿掉 queue_check；沒送的留著", () => {
    const sent = applyQueuedLocal([task(unreadable)], new Map([[9, 2]]));
    expect(sent[0]!.pulls[0]!.queue).toEqual({ position: 2, state: "QUEUED" });
    expect(sent[0]).not.toHaveProperty("queue_check");
    expect(applyQueuedLocal([task(unreadable)], new Map([[99, 1]]))[0]!.queue_check).toEqual(unreadable);
  });
});
