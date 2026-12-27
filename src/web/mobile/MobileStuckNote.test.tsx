// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { MantineProvider } from "@mantine/core";
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PullRequest, Task } from "../../shared/model.ts";
import type { QueueEvent } from "../../shared/queue.ts";
import { formatTime } from "../time.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { MobileStuckNote } from "./MobileStuckNote.tsx";

// 手機任務頁頂端的 PR 卡住提示與合併佇列經過（specs/mobile-task-info 的 Requirement 2、3、6）。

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

let urls: string[] = [];
let reply: () => Promise<Response>;

const trail = (events: QueueEvent[]): (() => Promise<Response>) => async () =>
  new Response(JSON.stringify({ status: "ok", events, enqueued: 0, removed: 0 }));

beforeEach(() => {
  urls = [];
  reply = trail([]);
  vi.stubGlobal("fetch", (input: unknown) => {
    urls.push(String(input));
    return reply();
  });
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const pull = (over: Partial<PullRequest> = {}): PullRequest =>
  ({ number: 9, state: "open", ci: "failure", head_sha: "bbbbbbb1234567", ...over }) as PullRequest;

const task = (over: Partial<Task> = {}): Task => ({ number: 7, state: "open", ...over }) as Task;

const halted = (merged_at: string | null = null): Partial<Task> =>
  ({ dispatch_stopped: { at: "2026-01-01T00:00:00Z", merged_at } }) as Partial<Task>;

async function render(node: ReactNode): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createTestRoot(host);
  await act(async () => root.render(<MantineProvider>{node}</MantineProvider>));
  return host;
}

const note = (host: HTMLElement): HTMLElement | null => host.querySelector<HTMLElement>("[data-part='stuck']");
const toggle = (host: HTMLElement): HTMLButtonElement => host.querySelector<HTMLButtonElement>("button[data-part='queue-toggle']")!;
const rows = (host: HTMLElement): HTMLElement[] => [...host.querySelectorAll<HTMLElement>("[data-part='stuck'] li")];
const click = async (el: HTMLElement): Promise<void> => {
  await act(async () => el.click());
};

async function opened(events: QueueEvent[]): Promise<HTMLElement> {
  reply = trail(events);
  const host = await render(<MobileStuckNote task={task()} pull={pull()} />);
  await click(toggle(host));
  return host;
}

const ev = (i: number, over: Partial<QueueEvent> = {}): QueueEvent => ({
  at: `2026-01-10T0${i}:00:00Z`,
  kind: "enqueued",
  reason: null,
  ci_url: null,
  ...over,
});

describe("提示出現與不出現", () => {
  it.each([
    ["CI 失敗", {}, {}, "CI 失敗，PR 卡住了"],
    ["派工停手", { ci: "success" }, halted(), "派工停手，PR 還沒合併"],
    ["兩者都有", {}, halted(), "CI 失敗，PR 卡住了"],
  ] as const)("%s：第一行粗體寫原因，下面是經過的按鈕", async (_name, p, t, text) => {
    const host = await render(<MobileStuckNote task={task(t)} pull={pull(p)} />);
    const box = note(host)!;
    expect(box.firstElementChild!.tagName).toBe("STRONG");
    expect(box.firstElementChild!.textContent).toBe(text);
    expect(box.children[1]).toBe(toggle(host));
    expect(toggle(host).textContent).toBe("看合併佇列的經過");
  });

  it.each([
    ["沒卡住", { ci: "success" }, {}],
    ["CI 跑著", { ci: "pending" }, {}],
    ["已合併", { state: "merged" }, halted()],
    ["已關掉", { state: "closed" }, halted()],
    ["派工停手之後有 PR 合併", { ci: "success" }, halted("2026-01-02T00:00:00Z")],
  ] as const)("%s：沒有提示", async (_name, p, t) => {
    const host = await render(<MobileStuckNote task={task(t)} pull={pull(p)} />);
    expect(note(host)).toBeNull();
    expect(host.querySelector("button")).toBeNull();
  });
});

describe("合併佇列的經過", () => {
  it("剛打開是收著的；沒點是 0 次請求；展開、收起、再展開一共 1 次", async () => {
    reply = trail([ev(1)]);
    const host = await render(<MobileStuckNote task={task()} pull={pull()} />);
    expect(toggle(host).getAttribute("type")).toBe("button");
    expect(toggle(host).getAttribute("aria-expanded")).toBe("false");
    expect(rows(host)).toHaveLength(0);
    expect(urls).toEqual([]);

    await click(toggle(host));
    expect(urls).toEqual(["/api/tasks/7/queue"]);
    expect(toggle(host).textContent).toBe("收起合併佇列的經過");
    expect(toggle(host).getAttribute("aria-expanded")).toBe("true");
    expect(rows(host)).toHaveLength(1);

    await click(toggle(host));
    expect(rows(host)).toHaveLength(0);
    expect(toggle(host).textContent).toBe("看合併佇列的經過");

    await click(toggle(host));
    expect(rows(host)).toHaveLength(1);
    expect(urls).toHaveLength(1);
  });

  it("還在讀：寫讀取中", async () => {
    reply = () => new Promise<Response>(() => {});
    const host = await render(<MobileStuckNote task={task()} pull={pull()} />);
    await click(toggle(host));
    expect(note(host)!.querySelector("[role='status']")!.textContent).toBe("讀取中");
  });

  it("讀取失敗：寫讀取失敗與原因", async () => {
    reply = async () => new Response(JSON.stringify({ status: "unreadable", reason: "逾時" }));
    const host = await render(<MobileStuckNote task={task()} pull={pull()} />);
    await click(toggle(host));
    expect(note(host)!.querySelector("[role='alert']")!.textContent).toBe("讀取失敗：逾時");
  });

  it("還沒進過佇列", async () => {
    const host = await opened([]);
    expect(note(host)!.textContent).toContain("還沒進過合併佇列");
    expect(rows(host)).toHaveLength(0);
  });

  it("最近的在上面，寫時間與送進或被移出；被移出寫原因與那一次的 CI", async () => {
    const host = await opened([ev(1), ev(2, { kind: "removed", reason: "CI 沒過", ci_url: "https://ci.example/1" })]);
    const [newest, oldest] = rows(host);
    expect(newest!.textContent).toContain(formatTime("2026-01-10T02:00:00Z").slice(5));
    expect(newest!.textContent).not.toContain("2026-");
    expect(newest!.querySelector(".chip")!.textContent).toBe("被移出");
    expect(newest!.textContent).toContain("CI 沒過");
    const a = newest!.querySelector("a")!;
    expect(a.textContent).toBe("那一次的 CI");
    expect(a.getAttribute("href")).toBe("https://ci.example/1");
    expect(a.getAttribute("target")).toBe("_blank");
    expect(a.getAttribute("rel")).toBe("noreferrer noopener");
    expect(oldest!.querySelector(".chip")!.textContent).toBe("送進");
    expect(oldest!.textContent).toContain(formatTime("2026-01-10T01:00:00Z").slice(5));
    expect(oldest!.textContent).not.toContain("沒有寫原因");
    expect(oldest!.querySelector("a")).toBeNull();
  });

  it.each([null, ""])("被移出沒有原因（%j）：寫沒有寫原因", async (reason) => {
    const host = await opened([ev(1, { kind: "removed", reason })]);
    expect(rows(host)[0]!.textContent).toContain("沒有寫原因");
  });

  it("超過 6 列：列最近 6 列、寫總數，展開全部不重讀", async () => {
    const host = await opened(Array.from({ length: 8 }, (_, i) => ev(i + 1)));
    expect(rows(host)).toHaveLength(6);
    expect(note(host)!.textContent).toContain("共 8 筆，列出最近 6 筆");
    expect(rows(host)[0]!.textContent).toContain(formatTime("2026-01-10T08:00:00Z").slice(5));
    const all = host.querySelector<HTMLButtonElement>("button[data-part='queue-all']")!;
    expect(all.textContent).toBe("展開全部");
    expect(all.getAttribute("type")).toBe("button");
    await click(all);
    expect(rows(host)).toHaveLength(8);
    expect(host.querySelector("[data-part='queue-all']")).toBeNull();
    expect(urls).toHaveLength(1);
  });

  it("剛好 6 列：沒有展開全部", async () => {
    const host = await opened(Array.from({ length: 6 }, (_, i) => ev(i + 1)));
    expect(rows(host)).toHaveLength(6);
    expect(host.querySelector("[data-part='queue-all']")).toBeNull();
    expect(note(host)!.textContent).not.toContain("列出最近");
  });

  it("很長的原因整段寫出，不截斷", async () => {
    const long = "很長的原因".repeat(50);
    const host = await opened([ev(1, { kind: "removed", reason: long })]);
    expect(rows(host)[0]!.textContent).toContain(long);
    expect(rows(host)[0]!.textContent).not.toContain("…");
  });

  it("原因是文字節點，不當 HTML", async () => {
    const reason = '<img src=x onerror="alert(1)"> **粗**';
    const host = await opened([ev(1, { kind: "removed", reason })]);
    expect(rows(host)[0]!.textContent).toContain(reason);
    expect(host.querySelector("img")).toBeNull();
  });

  it("沒有區塊標題、次數、問號、外框卡片", async () => {
    const host = await opened([ev(1), ev(2, { kind: "removed" })]);
    expect(host.querySelector("h1, h2, h3, h4")).toBeNull();
    expect(host.textContent).not.toMatch(/送進 \d+ 次|被踢/);
    expect(host.querySelector("[data-block='queue-trail'], .mantine-Card-root")).toBeNull();
    expect([...host.querySelectorAll("button")]).toEqual([toggle(host)]);
  });
});

describe("mobile.css", () => {
  const rule = (selector: string): string => {
    const css = readFileSync("src/web/mobile/mobile.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const found = css.split("}").find((r) => r.split("{")[0]!.split(",").some((s) => s.trim() === selector));
    expect(found, `mobile.css 沒有 ${selector}`).toBeDefined();
    return found!.split("{")[1]!;
  };

  it.each([".m-task-stuck button", ".m-task .m-task-trail a"])("%s 高 44px", (selector) => {
    expect(rule(selector)).toMatch(/min-height:\s*44px/);
  });

  it("提示是紅底加紅色左框，顏色用 Mantine 變數", () => {
    const body = rule(".m-task-stuck");
    expect(body).toContain("background: var(--mantine-color-red-light)");
    expect(body).toContain("border-left: 3px solid var(--mantine-color-red-6)");
  });
});
