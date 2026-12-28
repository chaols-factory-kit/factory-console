// @vitest-environment jsdom
// 拆單的「對應需求」：做成連結、換到需求標亮、回到拆單。見 specs/task-split-order/design.md 的 B5。
import { join, resolve } from "node:path";
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { SpecFeature, Task } from "../../shared/model.ts";
import { createApp } from "../../server/app.ts";
import { loadDispatchTable } from "../../server/line/table.ts";
import { dispatchStatePath, readDispatchState } from "../../server/local/dispatch-state.ts";
import { createSeedSource } from "../../server/source/seed.ts";
import { toAnnotation } from "../article-annotate/locate.ts";
import { specDoc, specScope } from "../article-annotate/specDoc.ts";
import { draftKey, resetStoreForTest, writeDraft } from "../article-annotate/store.ts";
import { ReqJumpContext, type ReqJumpState } from "../docs/reqJump.ts";
import { TasksDoc } from "../docs/TasksDoc.tsx";
import { withSpecLoad } from "../load/specLoadStub.ts";
import { MobileSpec } from "../mobile/MobileSpec.tsx";
import { Providers } from "../Providers.tsx";
import { TaskDrawerProvider, useTaskDrawer } from "../taskDrawer/TaskDrawerContext.tsx";
import { TaskLinkDrawer } from "../taskDrawer/TaskLinkDrawer.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { TestShell } from "../testing.tsx";
import { TaskPage } from "./TaskPage.tsx";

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

// 捲到哪一個元素。
let scrolled: Element[] = [];
let scrollBy = vi.fn();

beforeEach(() => {
  scrolled = [];
  scrollBy = vi.fn();
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push(this);
  };
  window.scrollBy = scrollBy as never;
});

// history.back() 與下一個畫格都不是同步的。
const settle = async (): Promise<void> => {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 20));
    await new Promise((r) => requestAnimationFrame(() => r(null)));
  });
};

afterEach(async () => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  await new Promise((r) => setTimeout(r, 20));
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const REQUIREMENTS = [
  "# 需求文件",
  "",
  "## Requirement 1: 清單",
  "",
  "#### Acceptance Criteria",
  "",
  "1. The 甲 shall 一。",
  "2. The 乙 shall 二。",
  "3. The 丙 shall 三。",
  "",
  "## Requirement 2: 篩選",
  "",
  "#### Acceptance Criteria",
  "",
  "1. The 丁 shall 四。",
  "",
].join("\n");

const TASKS = [
  "# 實作任務", // 1
  "", // 2
  "- [ ] 1. 預覽內容", // 3
  "- [ ] 1.1 清單的資料", // 4
  "  - _Requirements: 2.1, 1.2, 3.9, 2.1_", // 5
  "- [ ] 1.2 補初始資料", // 6
  "  - _Requirements: 5.1, 5.2_", // 7
  "- [ ] 2. 其他", // 8
  "  - _Requirements: 範圍界定「預覽的初始資料」_", // 9
  "",
].join("\n");

const feature = (issue: number | null = 1): SpecFeature => ({
  name: "demo",
  issue,
  spec_json: {
    sha: "s",
    content: JSON.stringify({
      approvals: {
        requirements: { generated: true, approved: true },
        design: { generated: true, approved: true },
        tasks: { generated: true, approved: false },
      },
    }),
  },
  files: {
    "requirements.md": { content: REQUIREMENTS, sha: "a" },
    "design.md": { content: "設計全文", sha: "b" },
    "tasks.md": { content: TASKS, sha: "c" },
  },
});

async function render(node: ReactNode): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(node);
  });
  await act(async () => {});
  return host;
}

const click = async (el: Element, init: MouseEventInit = {}): Promise<MouseEvent> => {
  const e = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, ...init });
  await act(async () => {
    el.dispatchEvent(e);
  });
  await settle();
  return e;
};

// 兩下之間瀏覽器還沒退完。
const twice = async (el: HTMLElement): Promise<void> => {
  await act(async () => {
    el.click();
    el.click();
  });
  await settle();
  await settle();
};

const links = (h: Element): HTMLAnchorElement[] => [...h.querySelectorAll<HTMLAnchorElement>("a[data-req-ids]")];
const hits = (h: Element): string[] => [...h.querySelectorAll("[data-req-hit]")].map((e) => e.getAttribute("data-req")!);
const bar = (h: Element): HTMLElement | null => h.querySelector<HTMLElement>("[data-req-bar]");
const button = (h: Element, text: string): HTMLButtonElement =>
  [...h.querySelectorAll("button")].find((b) => b.textContent === text) as HTMLButtonElement;

function jumpStub(over: Partial<ReqJumpState> = {}): ReqJumpState {
  return { active: null, restore: null, open: vi.fn(), back: vi.fn(), drop: vi.fn(), restored: vi.fn(), ...over };
}

const doc = (jump: ReqJumpState, props: { linked?: boolean; issue?: number | null; mobile?: boolean; annotate?: boolean } = {}): ReactNode => (
  <Providers>
    <ReqJumpContext.Provider value={jump}>
      <TasksDoc
        feature={feature(props.issue === undefined ? 1 : props.issue)}
        annotate={props.annotate ?? true}
        mobile={props.mobile ?? false}
        linked={props.linked ?? true}
      />
    </ReqJumpContext.Provider>
  </Providers>
);

describe("「對應需求」那一行", () => {
  it.each([
    ["要核准的那一版", true],
    ["沒在等核准的那一版", false],
  ])("%s：有條號的整行是一個連結，重複的只算一次；沒有條號的是一般文字", async (_name, annotate) => {
    const h = await render(doc(jumpStub(), { annotate }));
    expect(links(h).map((a) => [a.textContent, a.dataset.reqIds, a.dataset.reqFrom, a.dataset.reqLine, a.getAttribute("href")])).toEqual([
      ["對應需求：2.1、1.2、3.9、2.1", "2.1,1.2,3.9", "1.1 清單的資料", "5", "#/task/1/spec/requirements"],
      ["對應需求：5.1、5.2", "5.1,5.2", "1.2 補初始資料", "7", "#/task/1/spec/requirements"],
    ]);
    // 原稿的連結是一般字體，不是斜體
    expect(links(h).map((a) => a.querySelector("em"))).toEqual([null, null]);
    const plain = [...h.querySelectorAll("em")].find((e) => e.textContent === "對應需求：範圍界定「預覽的初始資料」")!;
    expect(plain.closest("a")).toBeNull();
  });

  it("手機的連結指到手機的規格頁", async () => {
    const h = await render(doc(jumpStub(), { mobile: true }));
    expect(links(h)[0]!.getAttribute("href")).toBe("#/m/spec/demo");
  });

  it("舊的輪次與沒有來源任務的規格沒有連結", async () => {
    expect(links(await render(doc(jumpStub(), { linked: false, annotate: false })))).toEqual([]);
    expect(links(await render(doc(jumpStub(), { issue: null })))).toEqual([]);
  });

  it("沒有修飾鍵的點擊換成跳到需求", async () => {
    const jump = jumpStub();
    const h = await render(doc(jump));
    const e = await click(links(h)[0]!);
    expect(e.defaultPrevented).toBe(true);
    expect(jump.open).toHaveBeenCalledWith({ from: "1.1 清單的資料", ids: ["2.1", "1.2", "3.9"], line: 5, top: 0 });
  });

  it.each([["ctrlKey"], ["metaKey"], ["shiftKey"], ["altKey"]])("有修飾鍵（%s）的點擊放行", async (key) => {
    const jump = jumpStub();
    const h = await render(doc(jump));
    const e = await click(links(h)[0]!, { [key]: true });
    expect(e.defaultPrevented).toBe(false);
    expect(jump.open).not.toHaveBeenCalled();
  });

  it("別人擋掉的點擊不理", async () => {
    const jump = jumpStub();
    const h = await render(doc(jump));
    const a = links(h)[0]!;
    a.addEventListener("click", (e) => e.preventDefault());
    await click(a);
    expect(jump.open).not.toHaveBeenCalled();
  });

  // 瀏覽器不讓人從連結裡面拖著選字，拖完放開照樣送出點擊。
  const press = (el: Element, clientX: number): void => {
    el.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0, clientX, clientY: 10 }));
  };

  it("在連結上按住拖一段再放開，不跳走", async () => {
    const jump = jumpStub();
    const h = await render(doc(jump));
    const a = links(h)[0]!;
    press(a, 10);
    const e = await click(a, { detail: 1, clientX: 120, clientY: 10 });
    expect(e.defaultPrevented).toBe(true);
    expect(jump.open).not.toHaveBeenCalled();
  });

  it.each([
    ["手抖幾個像素", { detail: 1, clientX: 12, clientY: 10 }],
    ["用鍵盤按", { detail: 0 }],
  ])("%s照樣跳", async (_name, init) => {
    const jump = jumpStub();
    const h = await render(doc(jump));
    const a = links(h)[0]!;
    press(a, 10);
    await click(a, init);
    expect(jump.open).toHaveBeenCalledTimes(1);
  });

  it("回來之後把那一個連結捲回原本的高度", async () => {
    const jump = jumpStub({ restore: { from: "1.2 補初始資料", ids: ["5.1"], line: 7, top: -120 } });
    await render(doc(jump));
    await settle();
    // jsdom 量到的位置是 0：要往下捲 0 - (-120)
    expect(scrollBy).toHaveBeenCalledWith(0, 120);
    expect(jump.restored).toHaveBeenCalled();
  });

  // 任務頁右上的目錄按鈕第一個畫格之後才長出來：內容變窄，上面的字多折一行。
  it("第一個畫格之後版面才長高：照長高之後的位置捲", async () => {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (f: FrameRequestCallback) => frames.push(f));
    vi.stubGlobal("cancelAnimationFrame", () => {});
    const frame = (): Promise<void> =>
      act(async () => {
        for (const f of frames.splice(0)) f(0);
      });
    let top = 0;
    const rect = vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(() => ({ top, left: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0 }) as DOMRect);
    await render(doc(jumpStub({ restore: { from: "1.2 補初始資料", ids: ["5.1"], line: 7, top: -120 } })));
    await frame();
    top = 22;
    await frame();
    expect(scrollBy.mock.calls).toEqual([[0, 142]]);
    rect.mockRestore();
  });
});

describe("「對應需求」那一行有標註", () => {
  const proto = Range.prototype as unknown as { getClientRects?: () => unknown[] };
  const NOTE = "這一行的標註";

  beforeEach(() => {
    localStorage.clear();
    resetStoreForTest();
    // jsdom 不排版：標註的黃底固定在左上角 100×20。
    proto.getClientRects = () => [{ left: 0, top: 0, right: 100, bottom: 20, width: 100, height: 20 }];
    const f = feature();
    const d = specDoc(f, "tasks");
    writeDraft(draftKey(specScope(f), d), [toAnnotation(TASKS, { lines: [5, 5], selected: null }, d, NOTE)]);
  });
  afterEach(() => {
    delete proto.getClientRects;
    localStorage.clear();
    resetStoreForTest();
  });

  const tap = async (a: Element, clientX: number): Promise<MouseEvent> => {
    a.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0, clientX, clientY: 10 }));
    return click(a, { detail: 1, clientX, clientY: 10 });
  };
  const card = (): Element | null => document.querySelector("[data-annotate-card]");

  it.each([
    ["電腦", false],
    ["手機", true],
  ])("%s：點黃底打開標註卡片，不跳走", async (_name, mobile) => {
    const jump = jumpStub();
    const h = await render(doc(jump, { mobile }));
    const e = await tap(links(h)[0]!, 50);
    expect(card()?.textContent).toContain(NOTE);
    expect(jump.open).not.toHaveBeenCalled();
    // 連網址也不換
    expect(e.defaultPrevented).toBe(true);
  });

  it.each([
    ["電腦", false],
    ["手機", true],
  ])("%s：點那一行沒有標註的地方照樣跳", async (_name, mobile) => {
    const jump = jumpStub();
    const h = await render(doc(jump, { mobile }));
    await tap(links(h)[0]!, 500);
    expect(jump.open).toHaveBeenCalledTimes(1);
    expect(card()).toBeNull();
  });

  it("有修飾鍵的點擊，點在黃底上也放行", async () => {
    const jump = jumpStub();
    const h = await render(doc(jump));
    const e = await click(links(h)[0]!, { ctrlKey: true, clientX: 50, clientY: 10 });
    expect(e.defaultPrevented).toBe(false);
  });
});

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const app = createApp({
  port: 4870,
  repo: "seed/example",
  source: "seed",
  hasCredential: () => false,
  webRoot: "/nonexistent",
  reader: createSeedSource(join(ROOT, "seed")),
  line: {
    table: loadDispatchTable(ROOT),
    account: "seed-owner",
    dispatchRecords: () => readDispatchState(dispatchStatePath({ source: "seed", local_path: ROOT, seedDir: join(ROOT, "seed") })),
    traces: () => ({ get: () => [] }),
  },
});
const seed = ((await (await app.request("/api/tasks", { headers: { Host: "127.0.0.1:4870" } })).json()) as { tasks: Task[] }).tasks;

// 停在拆任務關卡的一筆：從 seed 的一筆開著的任務改。
function gateTask(): Task {
  const t = structuredClone(seed.find((x) => x.state === "open" && x.line != null && x.place !== null)!);
  t.place = { ...t.place!, box: "規格關卡" as never, state: "waiting" };
  t.status_labels = [];
  t.pulls = [];
  t.decisions = [];
  return t;
}

describe("任務頁：跳到需求再回來", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status: 404 })),
    );
  });

  async function open(spec: (n: number) => SpecFeature = feature): Promise<HTMLElement> {
    const task = gateTask();
    window.history.replaceState(null, "", `#/task/${task.number}/spec-tasks`);
    const h = await render(
      <Providers>
        <TaskPage
          number={task.number}
          raw={String(task.number)}
          tasks={[task]}
          now="2026-01-01T00:00:00Z"
          repo="seed-owner/example"
          station="spec-tasks"
          spec={{ phase: "loaded", feature: spec(task.number) }}
        />
      </Providers>,
    );
    await settle();
    return h;
  }

  // 三道都核准了：拆單那一步收著，最後一步是「決定」。
  const approved = (n: number): SpecFeature => ({
    ...feature(n),
    spec_json: {
      sha: "s",
      content: JSON.stringify({
        approvals: Object.fromEntries(["requirements", "design", "tasks"].map((g) => [g, { generated: true, approved: true }])),
      }),
    },
  });

  it("舊的輪次的拆單是全文，沒有連結", async () => {
    const tasksGate = (generated: boolean): string =>
      JSON.stringify({
        approvals: {
          requirements: { generated: true, approved: true },
          design: { generated: true, approved: true },
          tasks: { generated, approved: false },
        },
      });
    const versions: Record<string, unknown[]> = {
      "spec.json": [
        { at: "2026-12-01T11:00:00Z", sha: "a1", content: tasksGate(true) },
        { at: "2026-12-02T10:00:00Z", sha: "a2", content: tasksGate(false) },
        { at: "2026-12-03T10:00:00Z", sha: "a3", content: tasksGate(true) },
      ],
      "tasks.md": [
        { at: "2026-12-01T10:59:00Z", sha: "t1", content: "- [ ] 1. 舊的那一版\n  - _Requirements: 1.1_\n" },
        { at: "2026-12-03T09:59:00Z", sha: "t2", content: TASKS },
      ],
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const file = /\/versions\/([^/?]+)/.exec(url)?.[1];
        const v = file === undefined ? undefined : versions[file];
        return new Response(JSON.stringify({ versions: v ?? [] }), { status: v === undefined ? 404 : 200 });
      }),
    );
    const h = await open();
    await click(h.querySelector('.stepper-round-item [data-stepper-title][aria-expanded="false"]')!);
    const old = h.querySelectorAll(".stepper-round-item")[0]!;
    expect(old.textContent).toContain("舊的那一版");
    expect(old.textContent).toContain("對應需求：1.1");
    expect(links(old)).toEqual([]);
  });

  it("拆單那一步原本收著：回來之後照樣打開", async () => {
    const h = await open(approved);
    expect(links(h)).toEqual([]);
    const step = [...h.querySelectorAll<HTMLElement>("[data-stepper-title]")].find((b) => b.textContent === "拆單")!;
    await click(step);
    await click(links(h)[0]!);
    expect(shownDocs(h)).toEqual(["requirements"]);
    scrollBy.mockClear();
    await click(button(h, "回到拆單"));
    await settle();
    expect(shownDocs(h)).toEqual(["tasks"]);
    expect(links(h)).toHaveLength(2);
    expect(scrollBy).toHaveBeenCalledTimes(1);
  });

  const shownDoc = (h: Element): string | null => h.querySelector('[data-block="spec-docs"] [role="tabpanel"]')?.getAttribute("data-doc") ?? null;
  const shownDocs = (h: Element): string[] =>
    [...h.querySelectorAll('[data-block="spec-docs"] [role="tabpanel"]')].map((e) => e.getAttribute("data-doc")!);

  it("點了換到需求、那一步打開、列出的標亮，最上面寫從哪來；網址不變", async () => {
    const h = await open();
    const hash = window.location.hash;
    await click(links(h)[0]!);
    expect(shownDocs(h)).toEqual(["requirements"]);
    expect(window.location.hash).toBe(hash);
    expect(hits(h)).toEqual(["1.2", "2.1"]);
    expect(h.querySelectorAll("li[data-req]")).toHaveLength(4);
    expect(bar(h)!.textContent).toContain("「1.1 清單的資料」對應的 3 條");
    expect(bar(h)!.textContent).toContain("找不到：3.9");
    // 捲到列出順序裡第一條找得到的
    expect(scrolled.at(-1)!.getAttribute("data-req")).toBe("2.1");
  });

  it("全部找不到：照樣換過去，一句都不標，寫出是哪幾條，捲到最上面那一行", async () => {
    const h = await open();
    await click(links(h)[1]!);
    expect(shownDoc(h)).toBe("requirements");
    expect(hits(h)).toEqual([]);
    expect(bar(h)!.textContent).toContain("「1.2 補初始資料」對應的 2 條");
    expect(bar(h)!.textContent).toContain("找不到：5.1、5.2");
    expect(scrolled.at(-1)!.contains(bar(h))).toBe(true);
  });

  it.each([
    ["按「回到拆單」", async (h: HTMLElement) => click(button(h, "回到拆單"))],
    [
      "按上一頁",
      async () => {
        window.history.back();
        await settle();
      },
    ],
  ])("%s：回到拆單，拆單那一步打開並捲回原位置", async (_name, back) => {
    const h = await open();
    await click(links(h)[0]!);
    scrollBy.mockClear();
    await back(h);
    await settle();
    expect(shownDocs(h)).toEqual(["tasks"]);
    expect(bar(h)).toBeNull();
    expect(links(h)).toHaveLength(2);
    expect(scrollBy).toHaveBeenCalledTimes(1);
  });

  it("快速連點兩下「回到拆單」：只退一筆；下一次跳過去照樣回得來", async () => {
    const h = await open();
    await click(links(h)[0]!);
    const back = vi.spyOn(window.history, "back");
    await twice(button(h, "回到拆單"));
    expect(back).toHaveBeenCalledTimes(1);
    expect(shownDocs(h)).toEqual(["tasks"]);
    await click(links(h)[0]!);
    await click(button(h, "回到拆單"));
    await settle();
    expect(back).toHaveBeenCalledTimes(2);
    expect(shownDocs(h)).toEqual(["tasks"]);
    back.mockRestore();
  });

  it.each([["spec-design"], ["spec-tasks"]])("左欄換到別的地方（%s）：標亮與最上面那一行都不在", async (step) => {
    const h = await open();
    await click(links(h)[0]!);
    scrollBy.mockClear();
    await click(h.querySelector(`[role="tablist"][aria-label="任務的站"] [data-step="${step}"]`)!);
    await settle();
    expect(bar(h)).toBeNull();
    expect(hits(h)).toEqual([]);
    // 不是「回來」：不捲回原位置
    expect(scrollBy).not.toHaveBeenCalled();
  });

  it("跳過去之後點左欄的「需求」：停在需求，沒有標亮", async () => {
    const h = await open();
    await click(links(h)[0]!);
    await click(h.querySelector('[role="tablist"][aria-label="任務的站"] [data-step="spec-requirements"]')!);
    expect(window.location.hash).toContain("/spec/requirements");
    expect(bar(h)).toBeNull();
    expect(hits(h)).toEqual([]);
  });
});

describe("手機的任務抽屜", () => {
  let realMatchMedia: typeof window.matchMedia;
  beforeEach(() => {
    realMatchMedia = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: query.includes("max-width"),
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    })) as typeof window.matchMedia;
    globalThis.ResizeObserver ??= class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
  });
  afterEach(() => {
    window.matchMedia = realMatchMedia;
    window.history.replaceState(null, "");
  });

  function Opener({ n }: { n: number }): ReactNode {
    const drawer = useTaskDrawer();
    return (
      <button type="button" onClick={() => drawer?.open(n)}>
        開抽屜
      </button>
    );
  }

  const drawerEl = (): HTMLElement | null => document.querySelector<HTMLElement>('[role="dialog"][aria-label^="任務 #"]');

  it.each([
    ["按叉叉", async () => void (await click(drawerEl()!.querySelector('[aria-label="關閉"]')!))],
    [
      "按 Esc",
      async () => {
        await act(async () => {
          document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
        });
        await settle();
      },
    ],
  ])("點過「對應需求」再%s：瀏覽紀錄回到打開抽屜之前那一筆", async (_name, close) => {
    await jumpInDrawer();
    await close();
    await settle();
    expect(drawerEl()).toBeNull();
    expect(window.history.state).toEqual({ before: true });
  });

  it("快速連點兩下「回到拆單」：抽屜還開著，停在拆單", async () => {
    await jumpInDrawer();
    // jsdom 連退兩次只退一筆，看不出抽屜會被關掉，所以數退了幾次。
    const back = vi.spyOn(window.history, "back");
    await twice(button(drawerEl()!, "回到拆單"));
    expect(back).toHaveBeenCalledTimes(1);
    expect(drawerEl()).not.toBeNull();
    expect(links(drawerEl()!)).toHaveLength(2);
    expect(window.history.state).toEqual({ before: true, overlay: 1 });
    await click(drawerEl()!.querySelector('[aria-label="關閉"]')!);
  });

  // 開抽屜、到拆單、點第一行「對應需求」。
  async function jumpInDrawer(): Promise<void> {
    const task = gateTask();
    const json = (body: unknown): Response => new Response(JSON.stringify(body), { status: 200 });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: unknown) => {
        const path = String(url).split("?")[0];
        if (path === "/api/specs") return json({ specs: [{ name: "demo", issue: task.number }] });
        if (path === "/api/specs/demo") return json(feature(task.number));
        return new Response("{}", { status: 404 });
      }),
    );
    window.history.replaceState({ before: true }, "", "#/");
    const h = await render(
      <Providers>
        <TaskDrawerProvider repo="seed-owner/example">
          <Opener n={task.number} />
          <TaskLinkDrawer tasks={[task]} relations={{ phase: "loading" }} now="2026-01-01T00:00:00Z" repo="seed-owner/example" pollAt={null} seedQuery="" settled />
        </TaskDrawerProvider>
      </Providers>,
    );
    await click(button(h, "開抽屜"));
    await click(drawerEl()!.querySelector('[role="tablist"][aria-label="任務的站"] [data-step="spec-tasks"]')!);
    await click(links(drawerEl()!)[0]!);
    expect(bar(drawerEl()!)).not.toBeNull();
    expect(window.history.state).toEqual({ before: true, overlay: 2 });
  }
});

describe("手機規格核准頁", () => {
  async function open(): Promise<HTMLElement> {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => withSpecLoad(() => new Response(JSON.stringify(feature(1)), { status: 200 }))(url, init)),
    );
    const h = await render(
      <TestShell>
        <MobileSpec name="demo" tasks={[{ number: 1, title: "一筆任務" } as unknown as Task]} relations={{ phase: "loading" }} />
      </TestShell>,
    );
    await settle();
    return h;
  }
  const tab = (h: Element): string | null => h.querySelector('article [role="tabpanel"]')!.getAttribute("data-doc");
  const tabButton = (h: Element, name: string): HTMLElement =>
    [...h.querySelectorAll<HTMLElement>('article [role="tab"]')].find((b) => b.textContent!.startsWith(name))!;

  it("點了換到需求分頁並標亮；「回到拆單」回到拆單", async () => {
    const h = await open();
    expect(tab(h)).toBe("tasks");
    await click(links(h)[0]!);
    expect(tab(h)).toBe("requirements");
    expect(hits(h)).toEqual(["1.2", "2.1"]);
    scrollBy.mockClear();
    await click(button(h, "回到拆單"));
    await settle();
    expect(tab(h)).toBe("tasks");
    expect(bar(h)).toBeNull();
    expect(scrollBy).toHaveBeenCalledTimes(1);
  });

  it("快速連點兩下「回到拆單」：停在拆單，只退一筆", async () => {
    const h = await open();
    await click(links(h)[0]!);
    const back = vi.spyOn(window.history, "back");
    await twice(button(h, "回到拆單"));
    expect(back).toHaveBeenCalledTimes(1);
    expect(tab(h)).toBe("tasks");
    back.mockRestore();
  });

  // 瀏覽器退回那一筆時會放回它記的捲動位置。退得比下一個畫格晚，拆單先捲就被它蓋掉。
  it("「回到拆單」：瀏覽器退完那一筆，拆單才捲回去", async () => {
    const h = await open();
    await click(links(h)[0]!);
    const order: string[] = [];
    const realBack = window.history.back.bind(window.history);
    const slow = vi.spyOn(window.history, "back").mockImplementation(() => void setTimeout(realBack, 60));
    const browser = (): void => void order.push("瀏覽器放回它記的位置");
    window.addEventListener("popstate", browser);
    scrollBy.mockImplementation(() => order.push("拆單捲回原位置"));
    await click(button(h, "回到拆單"));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 100));
    });
    await settle();
    window.removeEventListener("popstate", browser);
    slow.mockRestore();
    expect(order).toEqual(["瀏覽器放回它記的位置", "拆單捲回原位置"]);
    expect(tab(h)).toBe("tasks");
  });

  it.each([["點分頁"], ["看這一道的全文"]])("換走（%s）：標亮與最上面那一行都不在", async (how) => {
    const h = await open();
    await click(links(h)[0]!);
    await click(how === "點分頁" ? tabButton(h, "設計") : button(h, "看這一道的全文"));
    expect(bar(h)).toBeNull();
    expect(tab(h)).toBe(how === "點分頁" ? "design" : "tasks");
    await click(tabButton(h, "需求"));
    expect(hits(h)).toEqual([]);
  });
});
