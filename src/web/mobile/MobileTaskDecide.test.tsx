// @vitest-environment jsdom
import { MantineProvider } from "@mantine/core";
import { readFileSync } from "node:fs";
import { resolve as pathResolve } from "node:path";
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Relations, Task, WaitingItem } from "../../shared/model.ts";
import type { RelationsState } from "../relations/useRelations.ts";
import { SubtaskProvider } from "../relations/SubtaskContext.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { kindText, resolve, type SpecRef } from "./MobileHome.tsx";
import { MobileTask as RawMobileTask, type MobileTaskProps } from "./MobileTask.tsx";

// 手機任務頁頂端的「去決定」（specs/mobile-task-go-decide 的 A）。

function MobileTask(p: MobileTaskProps): ReactNode {
  return (
    <SubtaskProvider tasks={p.tasks ?? []} relations={p.relations}>
      <RawMobileTask {...p} />
    </SubtaskProvider>
  );
}

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function render(node: ReactNode): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createTestRoot(host);
  await act(async () => root.render(<MantineProvider>{node}</MantineProvider>));
  return host;
}

function mk(number: number, over: Partial<Task> = {}): Task {
  return {
    number,
    title: `任務${number}`,
    body: "",
    state: "open",
    status_labels: [],
    kind_labels: [],
    line: { waiting: [], waiting_items: [], stations: [], edges: [], current: null, previous_state: null, anomaly: false, anomaly_reasons: [], unknown_labels: [] },
    label_events: [],
    place: { box: "實作", state: "running", since: "2026-01-10T09:00:00Z" },
    pulls: [],
    severity: { level: "normal", labels: ["fac-sev-normal"], conflict: false },
    ...over,
  } as Task;
}

function waiting(items: WaitingItem[]): Task["line"] {
  return { ...mk(1).line, waiting: items.map((i) => i.text), waiting_items: items };
}

const specItem: WaitingItem = { kind: "spec-gate", text: "規格要核准", gate: "requirements" } as WaitingItem;
const questionItem: WaitingItem = { kind: "triage-question", text: "要問廠主" };
const otherItem: WaitingItem = { kind: "other", text: "別的" };

function rel(): Relations {
  return { status: "ok", parent: null, children: [], blocked_by: [], blocked_by_unlisted: [], blocks: [], mentioned_by: [] };
}

function props(task: Task, specs: SpecRef[] = []): MobileTaskProps {
  const r = rel();
  const relations: RelationsState = { phase: "loaded", status: "ok", relations: { [task.number]: r } };
  return {
    tasks: [task],
    number: task.number,
    raw: String(task.number),
    failure: null,
    relations,
    repo: "acme/widgets",
    onRetry: () => {},
    specs,
    now: "2026-01-10T09:30:00Z",
    relation: r,
  };
}

const decideLink = (host: HTMLElement): HTMLAnchorElement | null =>
  Array.from(host.querySelectorAll<HTMLAnchorElement>('a[data-part="go-decide"]')).find((a) => a.textContent?.includes("去決定")) ?? null;

const cases: { name: string; task: Task; specs: SpecRef[]; href: string }[] = [
  { name: "審查", task: mk(11, { status_labels: ["fac-review-flagged"], line: waiting([{ kind: "other", text: "看風險說明" }]) }), specs: [], href: "#/m/review/11" },
  { name: "驗證", task: mk(12, { status_labels: ["fac-evidence"], line: waiting([{ kind: "other", text: "看證據" }]) }), specs: [], href: "#/m/verify/12" },
  { name: "規格", task: mk(13, { status_labels: ["fac-needs-spec"], line: waiting([specItem]) }), specs: [{ name: "feat-a", issue: 13 }], href: "#/m/spec/feat-a" },
  { name: "分辨站提問", task: mk(14, { status_labels: ["fac-needs-info"], line: waiting([questionItem]) }), specs: [], href: "#/m/answer/14" },
  { name: "待裁決", task: mk(15, { status_labels: ["fac-needs-decision"], line: waiting([questionItem]) }), specs: [], href: "#/m/answer/15" },
];

describe("去決定按鈕", () => {
  for (const c of cases) {
    it(`${c.name}：頂端有連結，href 與首頁卡片相同`, async () => {
      const host = await render(<MobileTask {...props(c.task, c.specs)} />);
      const links = host.querySelectorAll('a[data-part="go-decide"]');
      expect(links).toHaveLength(1);
      const a = decideLink(host)!;
      expect(a.tagName).toBe("A");
      expect(a.getAttribute("href")).toBe(c.href);
      expect(a.getAttribute("href")).toBe((resolve(c.task, c.specs) as { href: string }).href);
      expect(a.textContent).toContain("去決定");
      const small = kindText(resolve(c.task, c.specs));
      if (typeof small === "string") expect(a.textContent).toContain(small);
      else expect(a.textContent).toContain("站的提問");
      expect(host.querySelector("button[data-part='go-decide']")).toBeNull();
    });
  }

  it("審查關卡而 line.waiting 是空的（預覽的真實形狀）：連結照樣在", async () => {
    const task = mk(61, { status_labels: ["fac-review-flagged"] });
    const host = await render(<MobileTask {...props(task)} />);
    expect(decideLink(host)!.getAttribute("href")).toBe("#/m/review/61");
  });

  it("規格關卡而頁面沒給規格清單：讀到清單後連結出現", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(new Response(JSON.stringify({ specs: [{ name: "beta", issue: 62 }] })))),
    );
    const task = mk(62, { status_labels: ["fac-needs-spec"], line: waiting([specItem]) });
    const host = await render(<MobileTask {...props(task)} />);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(host.querySelectorAll('a[data-part="go-decide"]')).toHaveLength(1);
    expect(decideLink(host)!.getAttribute("href")).toBe("#/m/spec/beta");
  });

  it("好幾條同時在等，也只有一個連結", async () => {
    const task = mk(21, { status_labels: ["fac-needs-info"], line: waiting([otherItem, questionItem, { ...questionItem, text: "又一條" }]) });
    const host = await render(<MobileTask {...props(task)} />);
    expect(host.querySelectorAll('a[data-part="go-decide"]')).toHaveLength(1);
    expect(decideLink(host)!.getAttribute("href")).toBe("#/m/answer/21");
  });

  it("沒有在等、已關閉、resolve 回 other：沒有連結", async () => {
    const none = mk(31, { status_labels: ["fac-needs-info"] });
    const closed = mk(32, { state: "closed", status_labels: ["fac-needs-decision"], line: waiting([questionItem]) });
    const other = mk(33, { line: waiting([otherItem]) });
    for (const t of [none, closed, other]) {
      const host = await render(<MobileTask {...props(t)} />);
      expect(host.textContent).not.toContain("去決定");
      document.body.innerHTML = "";
    }
  });

  it("步驟列換到別的站後連結還在，href 不變", async () => {
    const task = mk(41, { status_labels: ["fac-needs-info"], line: waiting([questionItem]) });
    const host = await render(<MobileTask {...props(task)} />);
    const before = decideLink(host)!.getAttribute("href");
    const tabs = Array.from(host.querySelectorAll<HTMLElement>('[role="tab"], [data-part="step"]'));
    for (const t of tabs) await act(async () => t.click());
    expect(decideLink(host)!.getAttribute("href")).toBe(before);
  });

  it("點它不送出請求；進頁推進 60 秒只有讀 1 次歷史", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(() => Promise.resolve(new Response("{}")));
    vi.stubGlobal("fetch", fetchMock);
    const task = mk(51, { status_labels: ["fac-needs-info"], line: waiting([questionItem]) });
    const host = await render(<MobileTask {...props(task)} />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    const a = decideLink(host)!;
    a.addEventListener("click", (e) => e.preventDefault());
    await act(async () => a.click());
    expect(fetchMock.mock.calls).toEqual([["/api/tasks/51/history"]]);
  });

  it("mobile.css 有 min-height: 44px", () => {
    const css = readFileSync(pathResolve(process.cwd(), "src/web/mobile/mobile.css"), "utf8");
    const block = /\.m-task-go\s*\{[^}]*\}/.exec(css)?.[0] ?? "";
    expect(block).toContain("min-height: 44px");
  });
});
