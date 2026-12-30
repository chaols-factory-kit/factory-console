// @vitest-environment jsdom
import { MantineProvider } from "@mantine/core";
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import type { Relations, Task } from "../../shared/model.ts";
import type { RelationView } from "../relations/useRelations.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { MobileTaskLists } from "./MobileTaskLists.tsx";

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
});

async function render(node: ReactNode): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createTestRoot(host);
  await act(async () => root.render(<MantineProvider>{node}</MantineProvider>));
  return host;
}

function mk(number: number, over: Partial<Task> = {}): Task {
  return { number, title: `任務${number}`, body: "", state: "open", decisions: [], ...over } as Task;
}

function rel(over: Partial<Relations> = {}): RelationView {
  return { status: "ok", parent: null, children: [], blocked_by: [], blocked_by_unlisted: [], blocks: [], mentioned_by: [], ...over } as RelationView;
}

const decisions = (host: HTMLElement): HTMLDetailsElement => host.querySelector<HTMLDetailsElement>('details[data-section="decisions"]')!;

describe("手機任務頁：子任務、擋住別人、決定", () => {
  it("有子任務各一行可點；標題從清單找，找不到只寫編號", async () => {
    const task = mk(5);
    const host = await render(<MobileTaskLists task={task} tasks={[task, mk(8, { title: "子一" })]} relation={rel({ children: [8, 9] })} />);
    const a = host.querySelector<HTMLAnchorElement>('a[href="#/m/task/8"]')!;
    expect(a.textContent).toBe("#8 子一");
    expect(host.querySelector('a[href="#/m/task/9"]')!.textContent).toBe("#9");
    expect(host.textContent).not.toContain("沒有子任務");
  });

  it("沒有子任務寫沒有子任務", async () => {
    const task = mk(5);
    const host = await render(<MobileTaskLists task={task} tasks={[task]} relation={rel()} />);
    expect(host.textContent).toContain("沒有子任務");
  });

  it("擋住別人各一行；沒有就不畫那一區", async () => {
    const task = mk(5);
    const host = await render(<MobileTaskLists task={task} tasks={[task]} relation={rel({ blocks: [11, 12] })} />);
    expect(host.querySelectorAll('[data-part="blocks"] a')).toHaveLength(2);
    const none = await render(<MobileTaskLists task={task} tasks={[task]} relation={rel()} />);
    expect(none.querySelector('[data-part="blocks"]')).toBeNull();
  });

  it("決定預設沒有 open，標題有筆數，列出時間、做了什麼、結果", async () => {
    const task = mk(5, { decisions: [{ station: "spec", at: "2026-01-02T03:04:05Z", what: "核准規格", result: "通過", who: "auto" }] } as never);
    const host = await render(<MobileTaskLists task={task} tasks={[task]} relation={rel()} />);
    expect(decisions(host).open).toBe(false);
    expect(decisions(host).querySelector("summary")!.textContent).toBe("決定（1）");
    expect(decisions(host).querySelectorAll('summary .m-decisions-arrow[aria-hidden="true"] svg')).toHaveLength(2);
    expect(decisions(host).querySelector(".m-decision-station")!.textContent).toBe("規格");
    expect(decisions(host).textContent).toContain("自動核准");
    expect(decisions(host).textContent).toContain("通過");
  });

  it("決定空的寫沒有決定", async () => {
    const task = mk(5);
    const host = await render(<MobileTaskLists task={task} tasks={[task]} relation={rel()} />);
    expect(decisions(host).querySelector("summary")!.textContent).toContain("決定（0）");
    expect(decisions(host).textContent).toContain("沒有決定");
  });

  it("unreadable 與 no-credential 寫讀不到，不寫沒有子任務", async () => {
    const task = mk(5);
    const un = await render(<MobileTaskLists task={task} tasks={[task]} relation={rel({ status: "unreadable", reason: "逾時" })} />);
    expect(un.textContent).toContain("讀不到：逾時");
    expect(un.textContent).not.toContain("沒有子任務");
    const nc = await render(<MobileTaskLists task={task} tasks={[task]} relation={rel({ status: "no-credential" })} />);
    expect(nc.textContent).toContain("讀不到：沒有原因文字");
    expect(nc.textContent).not.toContain("沒有子任務");
  });

  it("讀取中用讀取骨架，不寫沒有子任務", async () => {
    const task = mk(5);
    const host = await render(<MobileTaskLists task={task} tasks={[task]} relation={{ status: "loading" } as RelationView} />);
    expect(host.querySelector('[role="status"]')).not.toBeNull();
    expect(host.textContent).not.toContain("沒有子任務");
  });

  it("父任務與被擋住不在這裡重畫", async () => {
    const task = mk(5);
    const host = await render(<MobileTaskLists task={task} tasks={[task]} relation={rel({ parent: 1, blocked_by: [2], blocked_by_unlisted: [3] })} />);
    for (const n of [1, 2, 3]) expect(host.querySelector(`a[href="#/m/task/${n}"]`)).toBeNull();
  });

  it("決定不貼當時問的字；結果當文字節點放", async () => {
    const task = mk(5, { decisions: [{ station: "spec", at: "2026-01-02T03:04:05Z", what: "<img onerror=x>", result: "<script>", who: "owner" }] } as never);
    const host = await render(<MobileTaskLists task={task} tasks={[task]} relation={rel()} />);
    expect(host.querySelector("img, script")).toBeNull();
    expect(host.textContent).not.toContain("<img");
    expect(host.textContent).toContain("<script>");
    expect(host.textContent).toContain("你核准");
  });
});
