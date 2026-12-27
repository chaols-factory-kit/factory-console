// @vitest-environment jsdom
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Task } from "../../shared/model.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { TestShell } from "../testing.tsx";
import { Text } from "../Text.tsx";
import { ArticlePullSource, latestPullNumber, TaskPullsProvider, useArticlePull } from "./pullSource.tsx";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

beforeEach(() => {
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
  vi.restoreAllMocks();
});

const flush = (): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, 0))));

async function mount(node: ReactNode): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(<TestShell>{node}</TestShell>);
  });
  await flush();
  return host;
}

const pulls = (...numbers: number[]): Task["pulls"] => numbers.map((number) => ({ number }) as Task["pulls"][number]);
const task = (number: number, ...prs: number[]): Task => ({ number, pulls: pulls(...prs) }) as Task;

const zooms = (host: HTMLElement): HTMLElement[] => [...host.querySelectorAll<HTMLElement>('button[aria-label="放大"]')];
const srcs = (host: HTMLElement): (string | null)[] => [...host.querySelectorAll("img")].map((i) => i.getAttribute("src"));
const click = (el: Element): Promise<void> => act(async () => void el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })));
const lb = (): HTMLElement | null => document.querySelector<HTMLElement>(".ul-lb");

const seen: (number | undefined)[] = [];
function Probe(): ReactNode {
  seen.push(useArticlePull());
  return null;
}
async function valueOf(wrap: (probe: ReactNode) => ReactNode): Promise<number | undefined> {
  seen.length = 0;
  await mount(wrap(<Probe />));
  return seen.at(-1);
}

describe("latestPullNumber", () => {
  it("多個 PR 取編號最大的，跟開著、合併、關掉無關", () => {
    const list = [
      { number: 12, state: "open" },
      { number: 30, state: "closed" },
      { number: 21, state: "merged" },
    ];
    expect(latestPullNumber(list)).toBe(30);
  });

  it("沒有 PR 回 undefined", () => {
    expect(latestPullNumber([])).toBeUndefined();
  });
});

describe("ArticlePullSource", () => {
  it("沒有任何來源時是 undefined", async () => {
    expect(await valueOf((p) => p)).toBeUndefined();
  });

  it("pulls 版提供最大的編號；沒有清單是 undefined", async () => {
    expect(await valueOf((p) => <ArticlePullSource pulls={pulls(3, 9, 4)}>{p}</ArticlePullSource>)).toBe(9);
    expect(await valueOf((p) => <ArticlePullSource pulls={undefined}>{p}</ArticlePullSource>)).toBeUndefined();
  });

  it("巢狀時內層蓋過外層，內層沒有 PR 也一樣蓋掉", async () => {
    const nested = (inner: Task["pulls"]) => (p: ReactNode) => (
      <ArticlePullSource pulls={pulls(1)}>
        <ArticlePullSource pulls={inner}>{p}</ArticlePullSource>
      </ArticlePullSource>
    );
    expect(await valueOf(nested(pulls(2)))).toBe(2);
    expect(await valueOf(nested([]))).toBeUndefined();
  });

  it("issue 版用任務清單查那一筆的最大編號", async () => {
    const all = [task(7, 70, 71), task(8, 80)];
    const by = (issue: number | null) => (p: ReactNode) => (
      <TaskPullsProvider tasks={all}>
        <ArticlePullSource issue={issue}>{p}</ArticlePullSource>
      </TaskPullsProvider>
    );
    expect(await valueOf(by(7))).toBe(71);
    expect(await valueOf(by(null))).toBeUndefined();
    expect(await valueOf(by(999))).toBeUndefined();
  });
});

describe("Text：沒收到 pull 時用來源", () => {
  const within = (node: ReactNode, ...prs: number[]): ReactNode => <ArticlePullSource pulls={pulls(...prs)}>{node}</ArticlePullSource>;

  it("圖載成最新 PR 的證據位址，有放大鈕", async () => {
    const host = await mount(within(<Text>{"![一](a.png)"}</Text>, 5, 6));
    expect(srcs(host)).toEqual(["/api/pulls/6/evidence/a.png"]);
    expect(zooms(host)).toHaveLength(1);
  });

  it("Text 傳了 pull，用傳的那個", async () => {
    const host = await mount(within(<Text pull={3}>{"![一](a.png)"}</Text>, 6));
    expect(srcs(host)).toEqual(["/api/pulls/3/evidence/a.png"]);
  });

  it("來源沒有 PR：圖片未載入，沒有放大鈕", async () => {
    const host = await mount(within(<Text>{"![一](a.png)"}</Text>));
    expect(host.textContent).toContain("圖片未載入");
    expect(srcs(host)).toEqual([]);
    expect(zooms(host)).toHaveLength(0);
  });

  it.each([
    "https://evil.example/x.png",
    "//evil.example/x.png",
    "/etc/x.png",
    "../x.png",
    "a/%2e%2e/x.png",
    "a%5Cx.png",
  ])("不載入 %s", async (src) => {
    const host = await mount(within(<Text>{`![x](${src})`}</Text>, 6));
    expect(host.textContent).toContain("圖片未載入");
    expect(srcs(host)).toEqual([]);
    expect(zooms(host)).toHaveLength(0);
  });

  it("圖載入失敗：壞圖，沒有放大鈕", async () => {
    const host = await mount(within(<Text>{"![一](a.png)"}</Text>, 6));
    await act(async () => void host.querySelector("img")!.dispatchEvent(new Event("error")));
    expect(srcs(host)).toEqual(["/api/pulls/6/evidence/a.png"]);
    expect(zooms(host)).toHaveLength(0);
  });

  it("點圖開光箱；兩張以上有切換與縮圖列", async () => {
    const host = await mount(within(<Text>{"![一](a.png)\n\n![二](b.png)"}</Text>, 6));
    await click(host.querySelectorAll("img")[1]!);
    await flush();
    expect(lb()).not.toBeNull();
    expect(lb()!.querySelector('[aria-label="上一張"]')).not.toBeNull();
    expect(lb()!.querySelector('[data-lb="strip"]')).not.toBeNull();
  });
});

// R4.4：載圖只走控制台自己的證據讀取。整個 src/web 的請求位址不能指到外面。
describe("前端不發外部請求", () => {
  it("fetch、EventSource、WebSocket、sendBeacon 不帶外部網址", () => {
    const root = join(__dirname, "..");
    const files = readdirSync(root, { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f));
    const external = /(?:\bfetch|\bEventSource|\bWebSocket|\bsendBeacon)\s*\(\s*["'`](?:[a-z]+:)?\/\//i;
    expect(files.length).toBeGreaterThan(0);
    expect(files.filter((f) => external.test(readFileSync(join(root, f), "utf8")))).toEqual([]);
  });
});
