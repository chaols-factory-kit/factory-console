// @vitest-environment jsdom
// 決定成功後，任務頁換成新的規格內容與歷史（specs/stay-after-decision B3）。
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { SpecFeature, Task } from "../../../shared/model.ts";
import { clearSpecDecisions } from "../../actions/decidedSpec.ts";
import { clearSentDecisions } from "../../actions/sentDecision.ts";
import { useSpec } from "../../detail/useSpec.ts";
import type { DocTab } from "../../docs/SpecDocs.tsx";
import { cleanupTestRoots, createTestRoot } from "../../testRoots.ts";
import { TestShell } from "../../testing.tsx";
import { Spec } from "./Spec.tsx";
import { newSpecVersionsCache } from "./useSpecVersions.ts";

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
let versionsOf: Record<string, Version[]> = {};
let current: SpecFeature;
let urls: string[] = [];

beforeEach(() => {
  urls = [];
  versionsOf = {};
  const json = (b: unknown, status = 200): Promise<Response> => Promise.resolve(new Response(JSON.stringify(b), { status }));
  vi.stubGlobal("fetch", (url: string, init?: RequestInit) => {
    if (init?.method === "POST") return json({ ok: true });
    urls.push(url);
    const m = /\/versions\/([^/]+)$/.exec(url);
    if (m !== null) return json({ versions: versionsOf[m[1] as string] ?? [] });
    if (url.startsWith("/api/specs/")) return json(current);
    return json({ specs: [{ name: "demo", issue: 7 }] });
  });
});
afterEach(() => {
  cleanupTestRoots();
  clearSpecDecisions();
  clearSentDecisions();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
  window.sessionStorage.clear();
});

const version = (at: string, req: [boolean, boolean]): Version => ({
  at,
  sha: at,
  content: JSON.stringify({
    updated_at: at,
    approvals: {
      requirements: { generated: req[0], approved: req[1] },
      design: { generated: false, approved: false },
      tasks: { generated: false, approved: false },
    },
  }),
});
const V1 = version("2026-12-01T11:00:00Z", [true, false]);
const APPROVED = version("2026-12-01T12:00:00Z", [true, true]);
const RETURNED = version("2026-12-02T10:00:00Z", [false, false]);
const AGAIN = version("2026-12-03T10:00:00Z", [true, false]);

const feature = (v: Version, doc: string): SpecFeature => ({
  name: "demo",
  issue: 7,
  spec_json: { content: v.content, sha: v.sha },
  files: { "requirements.md": { content: doc, sha: `sha-${doc}` } },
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
        comments: [{ body: "## 廠主：退回 requirements\n\n範圍太大，先砍一半", at: RETURNED.at, from_account: false }],
      },
    ],
  },
  place: { box: "規格關卡", state: "waiting" },
} as unknown as Task;

async function mount(node: () => ReactNode) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  const render = async (): Promise<void> => {
    await act(async () => root.render(<TestShell>{node()}</TestShell>));
    await act(async () => {});
  };
  await render();
  return { host, render };
}

// 規格由外面給：只看版本換了之後歷史跟不跟。
async function mountSpec(first: SpecFeature, waiting: boolean) {
  const cache = newSpecVersionsCache();
  let shown = { feature: first, waiting };
  const m = await mount(() => (
    <Spec task={task} tasks={[]} spec={{ phase: "loaded", feature: shown.feature }} relation={undefined} waiting={shown.waiting} onSpecDone={() => {}} versionsCache={cache} />
  ));
  const set = async (f: SpecFeature, w: boolean): Promise<void> => {
    shown = { feature: f, waiting: w };
    await m.render();
  };
  return { host: m.host, set };
}

const click = async (b: HTMLElement): Promise<void> => {
  await act(async () => b.click());
  await act(async () => {});
};
const rounds = (h: HTMLElement): HTMLElement[] => [...h.querySelectorAll<HTMLElement>(".stepper-round-item")];
const titleIn = (h: HTMLElement, round: number, name: string): HTMLElement => {
  const hit = [...(rounds(h)[round - 1]?.querySelectorAll<HTMLElement>("[data-stepper-title]") ?? [])].find((b) => b.textContent === name);
  if (hit === undefined) throw new Error(`找不到第 ${round} 輪的 ${name}`);
  return hit;
};
const openStep = async (h: HTMLElement, round: number, name: string): Promise<void> => {
  const title = titleIn(h, round, name);
  if (title.getAttribute("aria-expanded") !== "true") await click(title);
};
const button = (h: HTMLElement, label: string): HTMLButtonElement | undefined =>
  [...h.querySelectorAll("button")].find((b) => b.textContent === label);
const decision = (h: HTMLElement, outcome: "approved" | "returned"): Element | null =>
  h.querySelector(`[data-block="spec-decision"][data-outcome="${outcome}"]`);

describe("規格站：版本換了就重讀歷史", () => {
  it("核准：「決定」那一步顯示核准", async () => {
    versionsOf = { "spec.json": [V1] };
    const { host, set } = await mountSpec(feature(V1, "需求全文"), true);
    versionsOf = { "spec.json": [V1, APPROVED] };
    await set(feature(APPROVED, "需求全文"), false);
    await openStep(host, 1, "決定");
    expect(decision(host, "approved")?.textContent).toContain("你核准了");
  });

  it("退回：「決定」那一步顯示退回與原因", async () => {
    versionsOf = { "spec.json": [V1] };
    const { host, set } = await mountSpec(feature(V1, "需求全文"), true);
    versionsOf = { "spec.json": [V1, RETURNED] };
    await set(feature(RETURNED, "需求全文"), false);
    await openStep(host, 1, "決定");
    expect(decision(host, "returned")?.textContent).toContain("範圍太大，先砍一半");
  });

  it("被退回的那一道寫好新版：新的一輪裡是第二版全文，「核准」「退回」可以按", async () => {
    versionsOf = { "spec.json": [V1] };
    const { host, set } = await mountSpec(feature(V1, "第一版全文"), true);
    versionsOf = { "spec.json": [V1, RETURNED] };
    await set(feature(RETURNED, "第一版全文"), false);
    versionsOf = { "spec.json": [V1, RETURNED, AGAIN] };
    await set(feature(AGAIN, "第二版全文"), true);
    expect(rounds(host)).toHaveLength(2);
    expect(rounds(host)[1]!.textContent).toContain("第二版全文");
    expect(button(host, "核准")?.disabled).toBe(false);
    expect(button(host, "退回")?.disabled).toBe(false);
  });

  it("看過舊的一輪之後：只有 spec.json 換版不重讀那一份文件的歷史，文件換了才重讀", async () => {
    versionsOf = { "spec.json": [V1, RETURNED, AGAIN], "requirements.md": [{ at: V1.at, sha: "r1", content: "第一版全文" }] };
    const { host, set } = await mountSpec(feature(AGAIN, "第二版全文"), true);
    await openStep(host, 1, "需求");
    const docReads = (): number => urls.filter((u) => u.endsWith("/versions/requirements.md")).length;
    expect(docReads()).toBe(1);
    await set(feature(APPROVED, "第二版全文"), false);
    expect(docReads()).toBe(1);
    await set(feature(APPROVED, "第三版全文"), false);
    expect(docReads()).toBe(2);
  });
});

describe("規格站接上任務頁的讀取", () => {
  it("按核准成功：不等輪詢，畫面換成已核准", async () => {
    current = feature(V1, "需求全文");
    versionsOf = { "spec.json": [V1] };
    const cache = newSpecVersionsCache();
    function Page({ doc }: { doc: DocTab }): ReactNode {
      const spec = useSpec(task, "t0", "");
      return <Spec doc={doc} task={task} tasks={[]} spec={spec} relation={undefined} waiting onSpecDone={() => {}} versionsCache={cache} />;
    }
    const { host } = await mount(() => <Page doc="requirements" />);
    current = feature(APPROVED, "需求全文");
    versionsOf = { "spec.json": [V1, APPROVED] };
    await click(button(host, "核准")!);
    await openStep(host, 1, "決定");
    expect(decision(host, "approved")).not.toBeNull();
    expect(button(host, "核准")).toBeUndefined();
  });
});
