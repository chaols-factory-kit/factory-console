// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { SpecFeature, Task } from "../../../shared/model.ts";
import type { DocTab } from "../../docs/SpecDocs.tsx";
import { Providers } from "../../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../../testRoots.ts";
import { Spec } from "./Spec.tsx";
import { newSpecVersionsCache } from "./useSpecVersions.ts";

// 頁面開著時規格往前走：歷史版本要跟著重讀，中間欄不能空白（#3073）。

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

type Version = { at: string; sha: string; content: string };
let urls: string[] = [];
let versionsOf: Record<string, Version[]> = {};
// 非 null：歷史版本的請求照它回（卡住、失敗）。
let override: (() => Promise<unknown>) | null = null;

const ok = (versions: Version[]) => ({ ok: true, status: 200, json: async () => ({ versions }) });

beforeEach(() => {
  urls = [];
  versionsOf = {};
  override = null;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      urls.push(url);
      const m = /\/versions\/([^/]+)$/.exec(url);
      if (m !== null && override !== null) return override();
      const v = m === null ? undefined : versionsOf[m[1] as string];
      return v === undefined ? { ok: false, status: 404, json: async () => ({}) } : ok(v);
    }),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
});

type Gate = [boolean, boolean];
// 每一版帶自己的 updated_at，跟真的 spec.json 一樣。
const spec = (at: string, req: Gate, design: Gate = [false, false], tasks: Gate = [false, false]): string =>
  JSON.stringify({
    updated_at: at,
    approvals: {
      requirements: { generated: req[0], approved: req[1] },
      design: { generated: design[0], approved: design[1] },
      tasks: { generated: tasks[0], approved: tasks[1] },
    },
  });
const version = (at: string, req: Gate, design?: Gate, tasks?: Gate): Version => ({ at, sha: at, content: spec(at, req, design, tasks) });

const feature = (v: Version, files: Record<string, string>): SpecFeature => ({
  name: "demo",
  issue: 7,
  spec_json: { content: v.content, sha: v.sha },
  files: Object.fromEntries(Object.entries(files).map(([k, c]) => [k, { content: c, sha: `sha-${c}` }])),
});

const task = {
  number: 7,
  title: "一筆任務",
  decisions: [],
  pulls: [],
  status_labels: [],
  line: { stations: [{ station: "規格", label_events: [{ action: "labeled", label: "fac-needs-spec", at: "2026-12-01T09:00:00Z" }], comments: [] }] },
  place: { box: "規格", state: "queued" },
} as unknown as Task;

const V1 = version("2026-12-01T11:00:00Z", [true, false]);
const V2 = version("2026-12-01T12:00:00Z", [true, true]);
const V3 = version("2026-12-01T13:00:00Z", [true, true], [true, false]);
const REQ = { "requirements.md": "需求全文" };
const BOTH = { ...REQ, "design.md": "設計全文" };

// 停在關卡上的任務：派工不在「規格」框，排不出「還在寫」的那一輪。
const atGate = { ...task, place: { box: "規格關卡", state: "waiting" } } as unknown as Task;

async function mount(first: SpecFeature, waiting: boolean, doc: DocTab | null = null, of: Task = task) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  const cache = newSpecVersionsCache();
  const render = async (feat: SpecFeature, wait: boolean): Promise<void> => {
    await act(async () => {
      root.render(
        <Providers>
          <Spec task={of} tasks={[]}spec={{ phase: "loaded", feature: feat }} relation={undefined} waiting={wait} onSpecDone={() => {}} doc={doc} versionsCache={cache} />
        </Providers>,
      );
    });
    await act(async () => {});
  };
  await render(first, waiting);
  return { host, render };
}

const buttons = (h: HTMLElement): string[] => [...h.querySelectorAll("button")].map((b) => b.textContent ?? "");
const loading = (h: HTMLElement): Element | null => h.querySelector('[role="status"][aria-label="讀取中"]');
const rounds = (h: HTMLElement): number => h.querySelectorAll(".stepper-round-item").length;
const bar = (h: HTMLElement): Element | null => h.querySelector('[data-block="spec-bar"]');
const titles = (h: HTMLElement): string[] => [...h.querySelectorAll("[data-stepper-title]")].map((b) => b.textContent ?? "");

describe("規格站：頁面開著時下一道寫好了", () => {
  it("核准需求後留在同一頁，設計寫好：不重掛就看得到設計全文，按鈕在全文那一步裡", async () => {
    versionsOf = { "spec.json": [V1] };
    const { host, render } = await mount(feature(V1, REQ), true);
    versionsOf = { "spec.json": [V1, V2] };
    await render(feature(V2, REQ), false);
    versionsOf = { "spec.json": [V1, V2, V3] };
    await render(feature(V3, BOTH), true);
    expect(host.textContent).toContain("設計全文");
    expect(bar(host)?.textContent).toContain("設計：待核准");
    expect(bar(host)?.closest("[data-stepper-body]")?.textContent).toContain("設計全文");
  });

  it("新的歷史還沒讀到：顯示讀取中，沒有「核准」「退回」", async () => {
    versionsOf = { "spec.json": [V1, V2] };
    const { host, render } = await mount(feature(V2, REQ), false, "design");
    override = () => new Promise(() => {});
    await render(feature(V3, BOTH), true);
    expect(loading(host)).not.toBeNull();
    expect(buttons(host)).not.toContain("核准");
    expect(buttons(host)).not.toContain("退回");
  });

  it("新的歷史讀不到：寫原因，全文照樣在", async () => {
    versionsOf = { "spec.json": [V1, V2] };
    const { host, render } = await mount(feature(V2, REQ), false, "design");
    override = async () => {
      throw new Error("斷線");
    };
    await render(feature(V3, BOTH), true);
    expect(host.textContent).toContain("讀不到規格的歷史版本：斷線");
    expect(host.textContent).toContain("設計全文");
    expect(buttons(host)).toContain("核准");
  });

  it("第一次就讀不到歷史：照舊只放現在這一版，不寫原因", async () => {
    const { host } = await mount(feature(V3, BOTH), true);
    expect(host.textContent).toContain("設計全文");
    expect(host.textContent).not.toContain("讀不到規格的歷史版本");
  });

  it("重讀到的歷史還沒跟上現在這一版：全文照樣在", async () => {
    versionsOf = { "spec.json": [V1, V2] };
    const { host, render } = await mount(feature(V2, REQ), false, "design");
    await render(feature(V3, BOTH), true);
    expect(host.textContent).toContain("設計全文");
    expect(bar(host)?.closest("[data-stepper-body]")?.textContent).toContain("設計全文");
  });

  it("退回後重寫：多出新的一輪", async () => {
    const back = version("2026-12-02T10:00:00Z", [false, false]);
    const again = version("2026-12-03T10:00:00Z", [true, false]);
    versionsOf = { "spec.json": [V1] };
    const { host, render } = await mount(feature(V1, { "requirements.md": "第一版全文" }), true);
    expect(rounds(host)).toBe(1);
    versionsOf = { "spec.json": [V1, back] };
    await render(feature(back, { "requirements.md": "第一版全文" }), false);
    versionsOf = { "spec.json": [V1, back, again] };
    await render(feature(again, { "requirements.md": "第二版全文" }), true);
    expect(rounds(host)).toBe(2);
    expect(host.textContent).toContain("第二版全文");
  });

  // 手上的歷史停在「退回」那一版，現在這一版又寫好了。
  const RETURNED = [
    {
      name: "需求",
      doc: "requirements" as const,
      file: "requirements.md",
      before: [V1],
      back: version("2026-12-02T10:00:00Z", [false, false]),
      again: version("2026-12-03T10:00:00Z", [true, false]),
    },
    {
      name: "設計",
      doc: "design" as const,
      file: "design.md",
      before: [V1, V2, V3],
      back: version("2026-12-02T10:00:00Z", [true, true], [false, false]),
      again: version("2026-12-03T10:00:00Z", [true, true], [true, false]),
    },
  ];

  async function returnedThenRewritten(c: (typeof RETURNED)[number], history: () => Promise<unknown>) {
    versionsOf = { "spec.json": [...c.before, c.back] };
    const { host, render } = await mount(feature(c.back, { ...REQ, [c.file]: "第一版全文" }), false, c.doc, atGate);
    expect(rounds(host)).toBe(1);
    override = history;
    await render(feature(c.again, { ...REQ, [c.file]: "第二版全文" }), true);
    return host;
  }

  it.each(RETURNED)("規格關卡（$name）：退回後重寫、歷史還在重讀，讀取中，沒有「核准」「退回」", async (c) => {
    const host = await returnedThenRewritten(c, () => new Promise(() => {}));
    expect(loading(host)).not.toBeNull();
    expect(buttons(host)).not.toContain("核准");
    expect(buttons(host)).not.toContain("退回");
  });

  it.each(RETURNED)("規格關卡（$name）：退回後重寫、歷史讀不到，寫原因，新的一輪裡有第二版全文與按鈕", async (c) => {
    const host = await returnedThenRewritten(c, async () => {
      throw new Error("斷線");
    });
    expect(host.textContent).toContain("讀不到規格的歷史版本：斷線");
    expect(rounds(host)).toBe(2);
    const body = bar(host)?.closest("[data-stepper-body]");
    expect(body?.textContent).toContain("第二版全文");
    expect(buttons(host)).toContain("核准");
    expect(buttons(host)).toContain("退回");
  });

  it("規格關卡（拆單）：拆單剛寫好，歷史讀到前沒有「核准」「退回」，讀到後跟全文一起出現", async () => {
    const before = version("2026-12-01T14:00:00Z", [true, true], [true, true]);
    const written = version("2026-12-01T15:00:00Z", [true, true], [true, true], [true, false]);
    versionsOf = { "spec.json": [V1, V2, V3, before] };
    const { host, render } = await mount(feature(before, BOTH), false, "tasks", atGate);
    let arrive = (): void => {};
    override = () =>
      new Promise((resolve) => {
        arrive = () => resolve(ok([V1, V2, V3, before, written]));
      });
    await render(feature(written, { ...BOTH, "tasks.md": "- [ ] 1. 第一項\n  - 拆單細節全文\n" }), true);
    expect(loading(host)).not.toBeNull();
    expect(buttons(host)).not.toContain("核准");
    expect(buttons(host)).not.toContain("退回");
    await act(async () => arrive());
    await act(async () => {});
    const body = bar(host)?.closest("[data-stepper-body]");
    expect(body?.textContent).toContain("第一項");
    expect(body?.textContent).toContain("拆單細節全文");
    expect(buttons(host)).toContain("核准");
    expect(buttons(host)).toContain("退回");
  });

  it("舊的一輪看過之後又寫了新版：那一份的歷史重讀，上一輪是它自己的全文", async () => {
    const back1 = version("2026-12-02T10:00:00Z", [false, false]);
    const two = version("2026-12-03T10:00:00Z", [true, false]);
    const back2 = version("2026-12-04T10:00:00Z", [false, false]);
    const r1 = { at: "2026-12-01T10:59:00Z", sha: "r1", content: "第一版全文" };
    const r2 = { at: "2026-12-03T09:59:00Z", sha: "r2", content: "第二版全文" };
    const open = async (h: HTMLElement, round: number): Promise<void> => {
      const item = h.querySelectorAll(".stepper-round-item")[round - 1]!;
      const title = [...item.querySelectorAll<HTMLElement>("[data-stepper-title]")].find((b) => b.textContent === "需求")!;
      if (title.getAttribute("aria-expanded") !== "true") await act(async () => title.click());
      await act(async () => {});
    };
    versionsOf = { "spec.json": [V1, back1], "requirements.md": [r1] };
    const { host, render } = await mount(feature(back1, { "requirements.md": "第一版全文" }), false);
    await open(host, 1);
    versionsOf = { "spec.json": [V1, back1, two, back2], "requirements.md": [r1, r2] };
    await render(feature(back2, { "requirements.md": "第二版全文" }), false);
    await open(host, 2);
    expect(host.querySelectorAll(".stepper-round-item")[1]!.textContent).toContain("第二版全文");
  });

  it("以前的輪次的需求也畫成左右對照", async () => {
    const md = (what: string): string => `### Requirement 1: 甲\n\n#### Acceptance Criteria\n\n1. When 甲, the 畫面 shall ${what}。\n`;
    const back = version("2026-12-02T10:00:00Z", [false, false]);
    versionsOf = { "spec.json": [V1, back], "requirements.md": [{ at: "2026-12-01T10:59:00Z", sha: "r1", content: md("舊的一版") }] };
    const { host } = await mount(feature(back, { "requirements.md": md("新的一版") }), false);
    const item = host.querySelectorAll(".stepper-round-item")[0]!;
    const title = [...item.querySelectorAll<HTMLElement>("[data-stepper-title]")].find((b) => b.textContent === "需求")!;
    if (title.getAttribute("aria-expanded") !== "true") await act(async () => title.click());
    await act(async () => {});
    expect(item.querySelector("[data-criteria-row='split']")!.textContent).toContain("舊的一版");
  });

  it("按核准之後歷史還在重讀：已經看得到的全文不換成讀取中", async () => {
    versionsOf = { "spec.json": [V1] };
    const { host, render } = await mount(feature(V1, REQ), true);
    override = () => new Promise(() => {});
    await render(feature(V2, REQ), false);
    expect(host.textContent).toContain("需求全文");
    expect(loading(host)).toBeNull();
    expect(titles(host)).toContain("需求");
  });

  it("請求預算：spec.json 沒變時輪詢重畫幾次都不再讀，變了只讀 1 次", async () => {
    versionsOf = { "spec.json": [V1] };
    const { render } = await mount(feature(V1, REQ), true);
    await render(feature(V1, REQ), true);
    expect(urls).toHaveLength(1);
    versionsOf = { "spec.json": [V1, V2] };
    await render(feature(V2, REQ), false);
    await render(feature(V2, REQ), false);
    expect(urls).toHaveLength(2);
  });
});
