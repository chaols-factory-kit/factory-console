// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { SpecFeature, Task } from "../../../shared/model.ts";
import { Providers } from "../../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../../testRoots.ts";
import type { DocTab } from "../../docs/SpecDocs.tsx";
import { Spec } from "./Spec.tsx";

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

let urls: string[] = [];
let posts: { url: string; body: unknown }[] = [];
let versionsOf: Record<string, { at: string; sha: string; content: string }[]> = {};

beforeEach(() => {
  urls = [];
  posts = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: { method?: string; body?: string }) => {
      if (init?.method === "POST") {
        posts.push({ url, body: JSON.parse(init.body ?? "null") });
        return { ok: true, status: 200, json: async () => ({ ok: true }) };
      }
      urls.push(url);
      const m = /\/versions\/([^/]+)$/.exec(url);
      const v = m === null ? undefined : versionsOf[m[1] as string];
      return { ok: v !== undefined, status: v === undefined ? 404 : 200, json: async () => ({ versions: v ?? [] }) };
    }),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
});

const json = (approvals: unknown, extra: object = {}): string => JSON.stringify({ approvals, ...extra });
const gates = (req: [boolean, boolean], design: [boolean, boolean] = [false, false]) => ({
  requirements: { generated: req[0], approved: req[1] },
  design: { generated: design[0], approved: design[1] },
  tasks: { generated: false, approved: false },
});

const feature = (spec: string, files: Record<string, string>): SpecFeature => ({
  name: "demo",
  issue: 7,
  spec_json: { content: spec, sha: "sj" },
  files: Object.fromEntries(Object.entries(files).map(([k, v]) => [k, { content: v, sha: `sha-${k}` }])),
});

const task = {
  number: 7,
  title: "一筆任務",
  decisions: [],
  pulls: [],
  status_labels: [],
  line: {
    stations: [
      {
        station: "規格",
        label_events: [{ action: "labeled", label: "fac-needs-spec", at: "2026-12-01T09:00:00Z" }],
        comments: [{ body: "## 廠主：退回 requirements\n\n範圍太大，先砍一半", at: "2026-12-02T10:00:00Z", from_account: false }],
      },
    ],
  },
  place: { box: "規格關卡", state: "waiting" },
} as unknown as Task;

// 第 1 輪寫好又被退回，第 2 輪寫好、現在等核准。
const RETURNED_ONCE = [
  { at: "2026-12-01T11:00:00Z", sha: "a1", content: json(gates([true, false])) },
  { at: "2026-12-02T10:00:00Z", sha: "a2", content: json(gates([false, false])) },
  { at: "2026-12-03T10:00:00Z", sha: "a3", content: json(gates([true, false])) },
];
const REQ_VERSIONS = [
  { at: "2026-12-01T10:59:00Z", sha: "r1", content: "第一版全文" },
  { at: "2026-12-03T09:59:00Z", sha: "r2", content: "第二版全文" },
];

async function mount(feat: SpecFeature, waiting: boolean, doc: DocTab | null = null, t: Task = task): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(
      <Providers>
        <Spec task={t} tasks={[]} spec={{ phase: "loaded", feature: feat }} relation={undefined} waiting={waiting} onSpecDone={() => {}} doc={doc} />
      </Providers>,
    );
  });
  await act(async () => {});
  return host;
}

const titles = (h: HTMLElement): HTMLElement[] => [...h.querySelectorAll<HTMLElement>("[data-stepper-title]")];
const titleOf = (h: HTMLElement, round: number, name: string): HTMLElement => {
  const r = h.querySelectorAll<HTMLElement>(".stepper-round-item")[round - 1];
  const hit = [...(r?.querySelectorAll<HTMLElement>("[data-stepper-title]") ?? [])].find((b) => b.textContent === name);
  if (hit === undefined) throw new Error(`找不到第 ${round} 輪的 ${name}`);
  return hit;
};
const click = async (b: HTMLElement): Promise<void> => {
  await act(async () => b.click());
};
const docFetches = (): string[] => urls.filter((u) => !u.endsWith("/spec.json"));

describe("規格站中欄 stepper", () => {
  const feat = () => feature(RETURNED_ONCE[2]!.content, { "requirements.md": "第二版全文" });

  beforeEach(() => {
    versionsOf = { "spec.json": RETURNED_ONCE, "requirements.md": REQ_VERSIONS };
  });

  it("預設只展開最後一輪的最後一步；等核准時文件展開、底部有待核准、核准與退回，沒有「決定」那一步", async () => {
    const h = await mount(feat(), true);
    const open = titles(h).filter((b) => b.getAttribute("aria-expanded") === "true");
    expect(open).toHaveLength(1);
    expect(open[0]).toBe(titleOf(h, 2, "需求"));
    const round2 = h.querySelectorAll<HTMLElement>(".stepper-round-item")[1]!;
    expect([...round2.querySelectorAll("[data-stepper-title]")].map((b) => b.textContent)).not.toContain("決定");
    expect(h.textContent).toContain("第二版全文");
    const bar = h.querySelector('[data-block="spec-bar"]')!;
    expect(bar.closest("[data-stepper-body]")).toBe(titleOf(h, 2, "需求").closest(".stepper-step")!.querySelector("[data-stepper-body]"));
    expect(bar.textContent).toContain("需求與畫面：待核准");
    const names = [...bar.querySelectorAll("button")].map((b) => b.textContent);
    expect(names).toContain("核准");
    expect(names).toContain("退回");
    await click([...bar.querySelectorAll("button")].find((b) => b.textContent === "退回")!);
    expect(h.querySelector('textarea[aria-label="退回原因"]')).not.toBeNull();
  });

  it("按鈕列（R8）：平常兩顆沒有原因欄；按退回有原因欄、沒有核准、沒字時送出退回停用；貼底與 1px 線", async () => {
    const h = await mount(feat(), true);
    const bar = h.querySelector('[data-block="return-bar"]')!;
    const labels = (): string[] => [...bar.querySelectorAll("button")].map((b) => b.textContent ?? "");
    expect(labels()).toEqual(["核准", "退回"]);
    expect(bar.querySelector("textarea")).toBeNull();
    expect(bar.getAttribute("data-sticky")).toBe("bottom");
    expect(bar.getAttribute("data-rule")).toBe("1px");
    await click([...bar.querySelectorAll("button")].find((b) => b.textContent === "退回")!);
    expect(bar.querySelector('textarea[aria-label="退回原因"]')).not.toBeNull();
    expect(labels()).not.toContain("核准");
    const send = [...bar.querySelectorAll("button")].find((b) => b.textContent === "送出退回") as HTMLButtonElement;
    expect(send.disabled).toBe(true);
  });

  it("沒有展開文件步驟時，除了 spec.json 之外一次歷史版本都不讀", async () => {
    await mount(feat(), true);
    expect(docFetches()).toHaveLength(0);
  });

  it("第 1 輪展開決定：「你退回了」加退回原因全文", async () => {
    const h = await mount(feat(), true);
    await click(titleOf(h, 1, "決定"));
    const d = h.querySelector('[data-block="spec-decision"][data-outcome="returned"]');
    expect(d?.textContent).toContain("你退回了");
    expect(d?.textContent).toContain("範圍太大，先砍一半");
  });

  it("第 1 輪的需求是第 1 版全文，第 2 輪（預設展開）是第 2 版；同一份檔案最多讀 1 次", async () => {
    const h = await mount(feat(), true);
    await click(titleOf(h, 1, "需求"));
    expect(h.textContent).toContain("第一版全文");
    expect(h.textContent).toContain("第二版全文");
    // 收合再展開，不再讀。
    await click(titleOf(h, 1, "需求"));
    await click(titleOf(h, 1, "需求"));
    expect(docFetches()).toEqual(["/api/specs/demo/versions/requirements.md"]);
  });

  it("拆單舊的輪次是那一版的全文，沒有勾選方塊", async () => {
    const tasksGates = (generated: boolean) => json({ ...gates([true, true], [true, true]), tasks: { generated, approved: false } });
    versionsOf = {
      "spec.json": [
        { at: "2026-12-01T11:00:00Z", sha: "t1", content: tasksGates(true) },
        { at: "2026-12-02T10:00:00Z", sha: "t2", content: tasksGates(false) },
        { at: "2026-12-03T10:00:00Z", sha: "t3", content: tasksGates(true) },
      ],
      "tasks.md": [
        { at: "2026-12-01T10:59:00Z", sha: "v1", content: "# 大標題\n\n第一版的順序\n\n- [ ] 1. 舊的項目\n  - 舊細節\n" },
        { at: "2026-12-03T09:59:00Z", sha: "v2", content: "- [ ] 1. 新的項目\n" },
      ],
    };
    const h = await mount(feature(tasksGates(true), { "tasks.md": "- [ ] 1. 新的項目\n" }), true, "tasks");
    await click(titleOf(h, 1, "拆單"));
    const old = h.querySelectorAll<HTMLElement>(".stepper-round-item")[0]!;
    expect(old.querySelector("h2")?.textContent).toBe("1. 舊的項目");
    expect(old.textContent).toContain("第一版的順序");
    expect(old.textContent).toContain("舊細節");
    expect(old.querySelector("input, details, .annotate-host")).toBeNull();
    expect(old.textContent).not.toContain("大標題");
  });

  it("自動核准有「決定」：寫「自動核准」，不引用原話", async () => {
    const pre = json(gates([true, true]), { preapproved: true });
    versionsOf = { "spec.json": [{ at: "2026-12-01T11:00:00Z", sha: "p1", content: pre }] };
    const t = { ...task, decisions: [{ station: "spec", at: "2026-12-01T11:00:00Z", what: "核准", result: "核准", who: "owner", quote: "不該出現" }] } as unknown as Task;
    const h = await mount(feature(pre, { "requirements.md": "全文" }), false, null, t);
    expect(titles(h).map((b) => b.textContent)).toContain("決定");
    const d = h.querySelector('[data-block="spec-decision"]');
    expect(d?.textContent).toContain("自動核准");
    expect(d?.textContent).not.toContain("不該出現");
    expect(h.querySelector('[data-block="spec-bar"]')).toBeNull();
  });

  const APPROVED_AFTER_RETURN = [
    { at: "2026-12-01T11:00:00Z", sha: "a1", content: json(gates([true, false])) },
    { at: "2026-12-02T10:00:00Z", sha: "a2", content: json(gates([false, false])) },
    { at: "2026-12-03T10:00:00Z", sha: "a3", content: json(gates([true, false])) },
    { at: "2026-12-03T10:20:00Z", sha: "a4", content: json(gates([true, true])) },
  ];
  const decided = (quote: string | undefined): Task =>
    ({
      ...task,
      place: { box: "設計", state: "queued" },
      decisions: [{ station: "spec", at: "2026-12-03T10:20:00Z", what: "核准", result: "核准", who: "owner", gate: "requirements", ...(quote === undefined ? {} : { quote }) }],
    }) as unknown as Task;

  it("核准有原話：「你核准了」加原話", async () => {
    versionsOf = { "spec.json": APPROVED_AFTER_RETURN, "requirements.md": REQ_VERSIONS };
    const f = feature(APPROVED_AFTER_RETURN[3]!.content, { "requirements.md": "第二版全文" });
    const h = await mount(f, false, null, decided("2468 requirements 核准"));
    const d = h.querySelector('[data-block="spec-decision"][data-outcome="approved"]');
    expect(d?.textContent).toContain("你核准了");
    expect(d?.textContent).toContain("2468 requirements 核准");
    expect(h.querySelector('[data-block="spec-bar"]')).toBeNull();
  });

  it("核准沒有原話：「你核准了」，不畫引用", async () => {
    versionsOf = { "spec.json": APPROVED_AFTER_RETURN, "requirements.md": REQ_VERSIONS };
    const f = feature(APPROVED_AFTER_RETURN[3]!.content, { "requirements.md": "第二版全文" });
    const h = await mount(f, false, null, decided(undefined));
    const d = h.querySelector('[data-block="spec-decision"][data-outcome="approved"]');
    expect(d?.textContent).toContain("你核准了");
    expect(d?.querySelector(".stepper-quote")).toBeNull();
  });

  it("代決定的那一道：「代你核准了」加原話", async () => {
    versionsOf = { "spec.json": APPROVED_AFTER_RETURN, "requirements.md": REQ_VERSIONS };
    const f = feature(APPROVED_AFTER_RETURN[3]!.content, { "requirements.md": "第二版全文" });
    const t = decided("不在的時候幫我跑");
    t.decisions = t.decisions!.map((d) => ({ ...d, who: "proxy" as const, action: "核准" as const }));
    const h = await mount(f, false, null, t);
    const d = h.querySelector('[data-block="spec-decision"][data-outcome="approved"]');
    expect(d?.textContent).toContain("代你核准了");
    expect(d?.textContent).toContain("不在的時候幫我跑");
  });

  it("代決定的退回：「代你退回了」，不拿核准那一筆的原話", async () => {
    const base = { station: "spec" as const, what: "決定", result: "", gate: "requirements" as const };
    const t = {
      ...task,
      decisions: [
        { ...base, at: "2026-12-02T09:59:00Z", who: "proxy", action: "決定" },
        { ...base, at: "2026-12-02T09:59:30Z", who: "owner", action: "核准", quote: "不該出現" },
      ],
    } as unknown as Task;
    const h = await mount(feature(RETURNED_ONCE[2]!.content, { "requirements.md": "第二版全文" }), true, null, t);
    await click(titleOf(h, 1, "決定"));
    const d = h.querySelector('[data-block="spec-decision"][data-outcome="returned"]');
    expect(d?.textContent).toContain("代你退回了");
    expect(d?.textContent).not.toContain("不該出現");
  });

  it("需求與畫面同一道：兩份等核准時都有按鈕", async () => {
    const h = await mount(feat(), true, "screen");
    expect(h.querySelector('[data-block="spec-bar"]')).not.toBeNull();
  });

  it("等設計時設計全文展開、底部有按鈕；需求那一頁沒有按鈕", async () => {
    const spec = json(gates([true, true], [true, false]));
    versionsOf = {
      "spec.json": [
        { at: "2026-12-01T11:00:00Z", sha: "b1", content: json(gates([true, false])) },
        { at: "2026-12-02T11:00:00Z", sha: "b2", content: json(gates([true, true])) },
        { at: "2026-12-03T11:00:00Z", sha: "b3", content: spec },
      ],
    };
    const f = feature(spec, { "requirements.md": "需", "design.md": "設計全文" });
    const design = await mount(f, true, "design");
    expect(design.textContent).toContain("設計全文");
    expect(design.querySelector('[data-block="spec-bar"]')?.textContent).toContain("設計：待核准");
    expect(titles(design).map((b) => b.textContent)).not.toContain("決定");
    document.body.innerHTML = "";
    const req = await mount(f, true, "requirements");
    expect(req.querySelector('[data-block="spec-bar"]')).toBeNull();
    expect([...req.querySelectorAll("button")].some((b) => b.textContent === "看這一道的全文")).toBe(false);
  });

  it("點左欄的設計：中欄是設計自己的 stepper，沒有需求的輪", async () => {
    const spec = json(gates([true, true], [true, false]));
    versionsOf = {
      "spec.json": [
        { at: "2026-12-01T11:00:00Z", sha: "b1", content: json(gates([true, false])) },
        { at: "2026-12-02T11:00:00Z", sha: "b2", content: json(gates([true, true])) },
        { at: "2026-12-03T11:00:00Z", sha: "b3", content: spec },
      ],
    };
    const h = await mount(feature(spec, { "requirements.md": "需", "design.md": "設計全文" }), true, "design");
    const names = titles(h).map((b) => b.textContent);
    expect(names).toContain("設計");
    expect(names).not.toContain("需求");
    expect(h.querySelectorAll(".stepper-round-item")).toHaveLength(1);
  });

  it("核准送出的路徑與 body 與改動前相同", async () => {
    const h = await mount(feat(), true);
    const ok = [...h.querySelectorAll<HTMLElement>('[data-block="spec-bar"] button')].find((b) => b.textContent === "核准")!;
    await click(ok);
    expect(posts).toEqual([{ url: "/api/specs/demo/approve", body: { gate: "requirements", sha: "sj", doc_sha: "sha-requirements.md" } }]);
  });
});
