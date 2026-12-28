// @vitest-environment jsdom
// 接上驗證關卡：只有 fac-evidence 才開證據標註；退回帶標示圖。見 specs/media-annotate/design.md 6.5、6.7。
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PullRequest, Task } from "../../shared/model.ts";
import { deriveSeverity } from "../../shared/severity.ts";
import { Merge } from "../actions/Merge.tsx";
import { StepBack } from "../actions/StepBack.tsx";
import { annotateOf, mediaDoc, verifyScope } from "../article-annotate/gateDoc.ts";
import { draftKey, readDraft, resetStoreForTest, writeDraft } from "../article-annotate/store.ts";
import type { MediaAnnotation as StoredMedia } from "../article-annotate/types.ts";
import { MobileStepBack } from "../mobile/MobileStepBack.tsx";
import { WithFeed } from "../feedback/WithFeed.tsx";
import { Providers } from "../Providers.tsx";
import { clearSentDecisions } from "../actions/sentDecision.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";

const opened = vi.hoisted(() => ({ fail: false }));
vi.mock("./openSource.ts", async (orig) => ({
  ...(await orig<typeof import("./openSource.ts")>()),
  openMediaSource: async () => ({ naturalWidth: 100, naturalHeight: 50 }),
}));
vi.mock("./renderMark.ts", async (orig) => ({
  ...(await orig<typeof import("./renderMark.ts")>()),
  renderMark: async () =>
    opened.fail
      ? { ok: false, reason: "畫布壞了" }
      : { ok: true, blob: new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])]) },
}));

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
beforeEach(() => {
  localStorage.clear();
  resetStoreForTest();
  opened.fail = false;
});
afterEach(() => {
  // 已送出的決定與按鈕鎖是模組層級的：上一條送出的不帶到下一條。
  clearSentDecisions();
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const media = (over: Partial<StoredMedia> = {}): StoredMedia => ({
  kind: "media",
  id: "m1",
  doc: mediaDoc(11),
  place: "shot.png",
  file: "shot.png",
  rect: { x: 1, y: 2, w: 30, h: 20 },
  size: { w: 100, h: 50 },
  t: null,
  note: "這裡不對",
  ...over,
});

function task(labels: string[]): Task {
  const pull = {
    number: 11,
    state: "open",
    ci: "success",
    head_sha: "sha11",
    risk_note: null,
    evidence: { body: "## 證據 — 11\n\n內文", at: "2026-01-10T09:30:00Z", commit: "abcdef0123" },
    evidence_valid: true,
  } as unknown as PullRequest;
  return {
    number: 7,
    title: "t",
    body: "",
    state: "open",
    status_labels: labels,
    gate_labels: [],
    kind_labels: [],
    line: { stations: [], waiting: [], waiting_items: [], previous_state: "fac-in-pr", anomaly: null },
    label_events: [],
    place: null,
    pulls: [pull],
    severity: deriveSeverity(["fac-sev-normal"]),
  } as unknown as Task;
}

async function mount(node: React.ReactNode): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(<Providers><WithFeed>{node}</WithFeed></Providers>);
  });
  return host;
}

const button = (host: HTMLElement, text: string): HTMLButtonElement | undefined =>
  [...host.querySelectorAll("button")].find((b) => (b.textContent ?? "").includes(text));

async function click(el: HTMLElement): Promise<void> {
  await act(async () => {
    el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  });
}

function stubFetch(ok = true): { calls: { url: string; body: Record<string, unknown> }[] } {
  const calls: { url: string; body: Record<string, unknown> }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, body: JSON.parse(String(init?.body ?? "{}")) });
      return new Response(JSON.stringify(ok ? { ok: true } : { ok: false, error: "GitHub 說：不行" }), { status: ok ? 200 : 500 });
    }),
  );
  return { calls };
}

const VS = verifyScope(7);
const key = draftKey(VS, mediaDoc(11));

describe("annotateOf", () => {
  it("只有 fac-evidence 才傳 annotate", () => {
    expect(annotateOf(task(["fac-evidence"]))).toEqual({ task: 7 });
    for (const l of ["fac-in-pr", "fac-review-clean", "fac-review-flagged", "fac-ready"]) {
      expect(annotateOf(task([l]))).toBeUndefined();
    }
  });
});

describe("有證據標註", () => {
  it("合併被擋並寫明", async () => {
    writeDraft(key, [media()]);
    const t = task(["fac-evidence"]);
    const host = await mount(<Merge task={t} pull={t.pulls[0]!} />);
    expect(button(host, "合併 PR #11")!.disabled).toBe(true);
    expect(host.textContent).toContain("有 1 個標註，要先退回或刪掉");
  });
});

describe("退回帶圖", () => {
  it("電腦：body 與 images 一一對應，成功清草稿", async () => {
    writeDraft(key, [media()]);
    const { calls } = stubFetch(true);
    vi.stubGlobal("location", { ...window.location, reload: vi.fn() });
    const host = await mount(<StepBack task={task(["fac-evidence"])} />);
    await click(button(host, "退回")!);
    expect(calls).toHaveLength(1);
    const b = calls[0]!.body;
    const images = b.images as { name: string; data: string }[];
    expect(images.map((i) => i.name)).toEqual(["annot-1.png"]);
    expect(String(b.images_dir)).toMatch(/^\d{8}-\d{6}$/);
    expect(String(b.body)).toContain(`![標註-1](feedback/7/${String(b.images_dir)}/annot-1.png)`);
    expect(String(b.body)).toContain("這裡不對");
    expect(readDraft(key)).toEqual([]);
  });

  it("電腦：時間段帶兩張圖", async () => {
    writeDraft(key, [media({ place: "v.webm", file: "v.webm", t: { start: 1, end: 3 } })]);
    const { calls } = stubFetch(true);
    vi.stubGlobal("location", { ...window.location, reload: vi.fn() });
    const host = await mount(<StepBack task={task(["fac-evidence"])} />);
    await click(button(host, "退回")!);
    const names = (calls[0]!.body.images as { name: string }[]).map((i) => i.name);
    expect(names).toEqual(["annot-1.png", "annot-1-end.png"]);
    expect(String(calls[0]!.body.body)).toContain("annot-1-end.png");
  });

  it("電腦：畫圖失敗沒有送請求，顯示原因，草稿還在", async () => {
    opened.fail = true;
    writeDraft(key, [media()]);
    const { calls } = stubFetch(true);
    const host = await mount(<StepBack task={task(["fac-evidence"])} />);
    await click(button(host, "退回")!);
    expect(calls).toHaveLength(0);
    expect(host.textContent).toContain("畫布壞了");
    expect(readDraft(key)).toHaveLength(1);
  });

  it("電腦：送出失敗草稿還在", async () => {
    writeDraft(key, [media()]);
    stubFetch(false);
    const host = await mount(<StepBack task={task(["fac-evidence"])} />);
    await click(button(host, "退回")!);
    expect(host.textContent).toContain("GitHub 說：不行");
    expect(readDraft(key)).toHaveLength(1);
  });

  it("手機：確認後帶 images；畫圖失敗不送", async () => {
    writeDraft(key, [media()]);
    const { calls } = stubFetch(true);
    const host = await mount(<MobileStepBack task={task(["fac-evidence"])} />);
    await click(button(host, "退回到")!);
    await click(button(host, "確定退回")!);
    expect((calls[0]!.body.images as unknown[]).length).toBe(1);
    expect(readDraft(key)).toEqual([]);
  });

  it("手機：畫圖失敗不送", async () => {
    opened.fail = true;
    writeDraft(key, [media()]);
    const { calls } = stubFetch(true);
    const host = await mount(<MobileStepBack task={task(["fac-evidence"])} />);
    await click(button(host, "退回到")!);
    await click(button(host, "確定退回")!);
    expect(calls).toHaveLength(0);
    expect(host.textContent).toContain("畫布壞了");
    expect(readDraft(key)).toHaveLength(1);
  });
});
