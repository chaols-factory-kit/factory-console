// @vitest-environment jsdom
// 從畫面方案的標註送出退回也算決定過（specs/stay-after-decision B2）。
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { PlansResponse } from "../../../shared/annotate.ts";
import type { SpecFeature } from "../../../shared/model.ts";
import { clearSpecDecisions } from "../../actions/decidedSpec.ts";
import { SpecBar } from "../../task/stations/SpecBar.tsx";
import { cleanupTestRoots, createTestRoot } from "../../testRoots.ts";
import { TestShell } from "../../testing.tsx";
import { AnnotateEntry } from "./AnnotatePage.tsx";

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
  cleanupTestRoots();
  clearSpecDecisions();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

const feature = (sha = "sj"): SpecFeature => ({
  name: "plan-demo",
  issue: 7,
  spec_json: {
    content: JSON.stringify({
      approvals: {
        requirements: { generated: true, approved: false },
        design: { generated: false, approved: false },
        tasks: { generated: false, approved: false },
      },
    }),
    sha,
  },
  files: { "requirements.md": { content: "# r", sha: "rs" } },
});

const PLANS: PlansResponse = { origin: "http://127.0.0.1:4871", plans: [{ name: "A.html", ok: true }] };

// POST 停著，測試自己決定什麼時候回。
function stubPost(): (ok: boolean) => Promise<void> {
  let resolve: (r: Response) => void = () => {};
  vi.stubGlobal(
    "fetch",
    vi.fn((_url: string, init?: RequestInit) =>
      init?.method === "POST"
        ? new Promise<Response>((r) => {
            resolve = r;
          })
        : new Promise<Response>(() => {}),
    ),
  );
  return async (ok) => {
    await act(async () => resolve(new Response(JSON.stringify(ok ? { ok: true } : { ok: false, error: "壞了" }))));
  };
}

// 任務頁上這兩樣放在一起：標註入口與底部的核准列。
async function mount(): Promise<{ host: HTMLElement; render: (f: SpecFeature) => Promise<void> }> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  const render = async (f: SpecFeature): Promise<void> => {
    await act(async () => {
      root.render(
        <TestShell>
          <AnnotateEntry feature={f} fetchPlans={async () => PLANS} />
          <SpecBar feature={f} onDone={() => {}} />
        </TestShell>,
      );
    });
  };
  await render(feature());
  return { host, render };
}

const find = (host: Element, text: string): HTMLButtonElement | undefined =>
  [...host.querySelectorAll("button")].find((b) => (b.textContent ?? "").trim() === text);
const press = async (host: Element, text: string): Promise<void> => {
  const b = find(host, text);
  expect(b, `找不到「${text}」`).toBeDefined();
  await act(async () => b!.click());
};
const look = (host: Element): [string, boolean][] =>
  [...host.querySelectorAll<HTMLButtonElement>('[data-block="return-bar"] button')].map((b) => [(b.textContent ?? "").trim(), b.disabled]);
const submit = async (host: Element): Promise<void> => {
  await press(host, "標註畫面方案");
  await press(host, "選這個方案");
  await press(host, "送出並退回 requirements");
};

describe("從標註送出退回", () => {
  it("成功後回到任務頁：那一版的核准與退回不能按，沒有標註入口", async () => {
    const settle = stubPost();
    const m = await mount();
    await submit(m.host);
    await settle(true);
    await press(m.host, "回規格頁");
    expect(look(m.host)).toEqual([
      ["核准", true],
      ["已退回 需求與畫面", true],
    ]);
    expect(find(m.host, "標註畫面方案")).toBeUndefined();
    // 新的一版寫好：按鈕與入口照常回來
    await m.render(feature("sj2"));
    expect(look(m.host)).toEqual([
      ["核准", false],
      ["退回", false],
    ]);
    expect(find(m.host, "標註畫面方案")).toBeDefined();
  });

  it("還沒有結果就關掉標註畫面：按鈕不能按，沒有標註入口", async () => {
    const settle = stubPost();
    const m = await mount();
    await submit(m.host);
    await press(m.host, "關閉標註畫面");
    expect(look(m.host)).toEqual([
      ["核准", true],
      ["已送出", true],
    ]);
    expect(find(m.host, "標註畫面方案")).toBeUndefined();
    await settle(true);
  });

  it("送出失敗：兩顆回來，入口還在", async () => {
    const settle = stubPost();
    const m = await mount();
    await submit(m.host);
    await settle(false);
    await press(m.host, "關閉標註畫面");
    expect(look(m.host)).toEqual([
      ["核准", false],
      ["退回", false],
    ]);
    expect(find(m.host, "標註畫面方案")).toBeDefined();
  });
});
