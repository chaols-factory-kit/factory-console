// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { Details } from "./Details.tsx";
import { initialLoad, reduceLoad, type LoadAction, type LoadState } from "./useLoad.ts";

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

const calls: string[] = [];

beforeEach(() => {
  calls.length = 0;
  vi.stubGlobal("fetch", async (url: string) => {
    calls.push(String(url));
    return new Response("nope", { status: 500 });
  });
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

function apply(actions: LoadAction[], at = 1000): LoadState {
  return actions.reduce((s, a) => reduceLoad(s, a, at), initialLoad(0));
}

async function show(state: LoadState): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(
      <Providers forceColorScheme="light">
        <Details lines={state.lines} now={2000} failed={state.failed} />
      </Providers>,
    );
  });
  return host;
}

const toggle = (host: HTMLElement): HTMLButtonElement => host.querySelector<HTMLButtonElement>("button[aria-expanded]")!;
const rows = (host: HTMLElement): HTMLElement[] => [...host.querySelectorAll<HTMLElement>("[data-key]")];
const click = async (el: HTMLElement): Promise<void> => {
  await act(async () => {
    el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
};

describe("Details", () => {
  it("一，預設 aria-expanded 是 false、列表不可見", async () => {
    const host = await show(initialLoad(0));
    const b = toggle(host);
    expect(b.getAttribute("type")).toBe("button");
    expect(b.getAttribute("aria-expanded")).toBe("false");
    expect(rows(host)).toHaveLength(0);
  });

  it("二，點一下變 true、八行都在、分兩組、後四行有「不擋進入」", async () => {
    const host = await show(initialLoad(0));
    await click(toggle(host));
    expect(toggle(host).getAttribute("aria-expanded")).toBe("true");
    const all = rows(host);
    expect(all.map((r) => r.dataset.key)).toEqual(["console", "tasks", "pulls", "timeline", "queue", "specs", "traces", "relations"]);
    const groups = [...host.querySelectorAll<HTMLElement>("[data-group]")];
    expect(groups.map((g) => g.dataset.group)).toEqual(["blocking", "later"]);
    expect(groups[0]!.textContent).toContain("擋住進入");
    expect(groups[1]!.textContent).toContain("進去之後再讀");
    expect([...groups[0]!.querySelectorAll("[data-key]")].map((r) => r.getAttribute("data-key"))).toEqual([
      "console", "tasks", "pulls", "timeline",
    ]);
    for (const r of all) {
      const later = ["queue", "specs", "traces", "relations"].includes(r.dataset.key!);
      expect(r.textContent?.includes("不擋進入"), r.dataset.key).toBe(later);
    }
  });

  it("每行顯示名稱、說明、狀態、筆數、秒數", async () => {
    const s = apply([
      { type: "run", key: "console" },
      { type: "done", key: "console", total: null, repo: "o/r" },
      { type: "count", key: "pulls", done: 48, total: 120 },
    ]);
    const host = await show(s);
    await click(toggle(host));
    const pulls = host.querySelector<HTMLElement>('[data-key="pulls"]')!;
    expect(pulls.textContent).toContain("PR 與 CI 狀態");
    expect(pulls.textContent).toContain("每個 PR 的審查、留言、CI");
    expect(pulls.textContent).toContain("48／120");
    expect(pulls.querySelector(".ic svg.tabler-icon-loader-2")).not.toBeNull();
    expect(host.querySelector('[data-key="console"]')!.textContent).toMatch(/\d+\.\ds/);
  });

  it("展開鈕的圖示：aria-expanded 為 false 與 true 時方向不同，styles.css 沒有 content 符號", async () => {
    const host = await show(initialLoad(0));
    const chev = () => toggle(host).querySelector<HTMLElement>(".chev")!;
    expect(chev().querySelector("svg.tabler-icon-chevron-right")).not.toBeNull();
    expect(toggle(host).getAttribute("aria-expanded")).toBe("false");
    expect(chev().getAttribute("data-open")).toBe("false");
    await click(toggle(host));
    expect(toggle(host).getAttribute("aria-expanded")).toBe("true");
    expect(chev().getAttribute("data-open")).toBe("true");
    const css = readFileSync(join(import.meta.dirname, "..", "styles.css"), "utf8");
    expect(css).not.toContain('content: "▸"');
    expect(css).toMatch(/\.details-toggle \.chev\[data-open="true"\]\s*\{\s*transform: rotate\(90deg\)/);
  });

  it("三，收起來那一行寫「詳細　3／8」，0 項寫「0／8」", async () => {
    expect(toggle(await show(initialLoad(0))).textContent).toBe("詳細　0／8");
    document.body.innerHTML = "";
    const s = apply([
      { type: "done", key: "console", total: null },
      { type: "done", key: "tasks", total: 1 },
      { type: "done", key: "specs", total: 2 },
    ]);
    expect(toggle(await show(s)).textContent).toBe("詳細　3／8");
  });

  it("四，擋住進入的一類 fail：沒點就是展開、原因原文、再點一下收起", async () => {
    const reason = "GitHub 回 403 <b>bold</b>\n第二行";
    const s = apply([{ type: "run", key: "pulls" }, { type: "fail", key: "pulls", reason }]);
    const host = await show(s);
    expect(toggle(host).getAttribute("aria-expanded")).toBe("true");
    const why = host.querySelector(".why")!;
    expect(why.textContent).toBe(reason);
    expect(why.querySelector("b")).toBeNull();
    await click(toggle(host));
    expect(toggle(host).getAttribute("aria-expanded")).toBe("false");
    expect(rows(host)).toHaveLength(0);
  });

  it("不擋進入的一類 fail：不自動展開", async () => {
    const s = apply([{ type: "run", key: "specs" }, { type: "fail", key: "specs", reason: "x" }]);
    const host = await show(s);
    expect(toggle(host).getAttribute("aria-expanded")).toBe("false");
  });

  it("讀的途中擋住進入的一類失敗：自動展開，之後可以再收", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createTestRoot(host);
    const render = async (s: LoadState): Promise<void> => {
      await act(async () => {
        root.render(
          <Providers forceColorScheme="light">
            <Details lines={s.lines} now={2000} failed={s.failed} />
          </Providers>,
        );
      });
    };
    await render(apply([{ type: "run", key: "pulls" }]));
    expect(toggle(host).getAttribute("aria-expanded")).toBe("false");
    await render(apply([{ type: "run", key: "pulls" }, { type: "fail", key: "pulls", reason: "壞了" }]));
    expect(toggle(host).getAttribute("aria-expanded")).toBe("true");
    await click(toggle(host));
    expect(toggle(host).getAttribute("aria-expanded")).toBe("false");
  });

  it("五，點展開與收合都沒有呼叫 fetch", async () => {
    const host = await show(initialLoad(0));
    await click(toggle(host));
    await click(toggle(host));
    expect(toggle(host).getAttribute("aria-expanded")).toBe("false");
    expect(calls).toEqual([]);
  });
});
