// @vitest-environment jsdom
import { MantineProvider } from "@mantine/core";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import type { Task } from "../../shared/model.ts";
import { SubtaskProvider } from "../relations/SubtaskContext.tsx";
import { CrumbTitle } from "./CrumbTitle.tsx";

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
  document.body.innerHTML = "";
});

const task = (number: number, title: string): Task => ({ number, title }) as Task;
const relOf = (child: number, r: object): never =>
  ({
    phase: "loaded",
    status: "ok",
    relations: {
      [child]: { status: "ok", parent: null, children: [], blocked_by: [], blocked_by_unlisted: [], blocks: [], mentioned_by: [], ...r },
    },
  }) as never;

async function mount(
  tasks: Task[],
  relations: never,
  props: Partial<Parameters<typeof CrumbTitle>[0]> & { number: number; title: string },
): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createRoot(host).render(
      <MantineProvider>
        <SubtaskProvider tasks={tasks} relations={relations}>
          <CrumbTitle {...props} />
        </SubtaskProvider>
      </MantineProvider>,
    );
  });
  return host;
}

const parent = task(10, "示範主任務的完整標題");
const child = task(11, "demo-feature 第 3 塊：任務頁頂端");

describe("CrumbTitle", () => {
  it("子任務：主任務編號、主任務標題、斜線、編號、標題，同一個容器；沒有「主任務」與 #", async () => {
    const host = await mount([parent, child], relOf(11, { parent: 10 }), { number: 11, title: child.title });
    const text = host.querySelector(".crumb-text")!;
    expect(text.textContent).toBe("10示範主任務的完整標題/11任務頁頂端");
    expect(host.textContent).not.toContain("主任務：");
    expect(host.textContent).not.toContain("#");
    const a = host.querySelector<HTMLAnchorElement>("a.crumb-parent")!;
    expect(a.getAttribute("href")).toBe("#/task/10");
    expect(a.getAttribute("title")).toBe("#10 示範主任務的完整標題");
    expect(host.querySelector(".crumb-sep")?.getAttribute("aria-hidden")).toBe("true");
    expect(host.querySelector(".crumb-self")?.getAttribute("title")).toBe(child.title);
  });

  it("hrefOf 換掉連結目標", async () => {
    const host = await mount([parent, child], relOf(11, { parent: 10 }), {
      number: 11,
      title: child.title,
      hrefOf: (n) => `#/m/task/${n}`,
    });
    expect(host.querySelector("a.crumb-parent")?.getAttribute("href")).toBe("#/m/task/10");
  });

  it("讀不到主任務全名：只有主任務編號，仍是連結", async () => {
    const host = await mount([task(10, ""), child], relOf(11, { parent: 10 }), { number: 11, title: child.title });
    const a = host.querySelector("a.crumb-parent")!;
    expect(a.textContent).toBe("10");
    expect(a.getAttribute("title")).toBe("#10");
    expect(host.querySelector(".crumb-sep")).not.toBeNull();
  });

  it("不是子任務、關係 loading、failed、主任務不在清單：沒有斜線與主任務段，標題逐字相同", async () => {
    const plain = "一般任務的標題";
    const cases: [string, Task[], never][] = [
      ["沒有主任務", [parent, task(11, plain)], relOf(11, { parent: null })],
      ["loading", [parent, task(11, plain)], { phase: "loading" } as never],
      ["failed", [parent, task(11, plain)], { phase: "loaded", status: "failed" } as never],
      ["主任務不在清單", [task(11, plain)], relOf(11, { parent: 10 })],
    ];
    for (const [name, list, rel] of cases) {
      document.body.innerHTML = "";
      const host = await mount(list, rel, { number: 11, title: plain });
      expect(host.querySelector(".crumb-parent"), name).toBeNull();
      expect(host.querySelector(".crumb-sep"), name).toBeNull();
      expect(host.querySelector(".crumb-self-title")?.textContent, name).toBe(plain);
    }
  });

  it("標題含 <script>：當純文字，沒有 script 元素", async () => {
    const evil = task(10, "<script>alert(1)</script>");
    const host = await mount([evil, child], relOf(11, { parent: 10 }), { number: 11, title: child.title });
    expect(host.querySelector("script")).toBeNull();
    expect(host.querySelector(".crumb-parent-title")?.textContent).toBe("<script>alert(1)</script>");
  });

  it("GitHub 圖示：有傳才畫，在標題右邊，新分頁開", async () => {
    const host = await mount([child], relOf(11, {}), { number: 11, title: child.title, github: { href: "https://github.com/o/r/issues/11" } });
    const gh = host.querySelector<HTMLAnchorElement>('a[data-part="github"]')!;
    expect(gh.getAttribute("href")).toBe("https://github.com/o/r/issues/11");
    expect(gh.getAttribute("target")).toBe("_blank");
    expect(gh.getAttribute("aria-label")).toBe("在 GitHub 開啟");
    expect(gh.previousElementSibling?.className).toBe("crumb-text");
    document.body.innerHTML = "";
    const none = await mount([child], relOf(11, {}), { number: 11, title: child.title });
    expect(none.querySelector('a[data-part="github"]')).toBeNull();
  });
});
