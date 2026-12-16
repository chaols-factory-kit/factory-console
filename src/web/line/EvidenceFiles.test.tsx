// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { PullRequest } from "../../shared/model.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { TestShell } from "../testing.tsx";
import { Notes } from "./StationPanel.tsx";

// 請求預算：證據區重畫多次，evidence-index 只打一次。上限寫死。
const MAX_INDEX_FETCHES = 1;

const pull = (over: Partial<PullRequest> = {}): PullRequest => ({
  number: 7,
  branch: "task/7",
  state: "open",
  ci: "success",
  head_sha: "abc",
  risk_note: null,
  evidence: { body: "文字說明在這裡", at: "2026-12-01T00:00:00Z", commit: "abc1234" },
  evidence_valid: true,
  impersonated_notes: [],
  ...over,
});

const json = (v: unknown, status = 200): Response => new Response(JSON.stringify(v), { status });

async function mount(fetchImpl: (url: string) => Promise<Response>, p: PullRequest = pull()) {
  const fetchMock = vi.fn(fetchImpl);
  vi.stubGlobal("fetch", fetchMock);
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  const render = async (pp: PullRequest) => {
    await act(async () => {
      root.render(
        <TestShell>
          <Notes station="驗證" pulls={[pp]} />
        </TestShell>,
      );
    });
  };
  await render(p);
  return { host, fetchMock, render };
}

const indexOf = (files: { name: string; kind: "image" | "video" }[]) => async (url: string) =>
  url.endsWith("/evidence-index") ? json({ files }) : new Response("", { status: 404 });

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
  vi.unstubAllGlobals();
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  document.head.innerHTML = "";
});

describe("證據區的檔案", () => {
  it("有檔案：文字說明之後畫圖與錄影，位址走既有的 evidence 路由，證據區是展開的", async () => {
    const { host } = await mount(
      indexOf([
        { name: "shots/a-diff.png", kind: "image" },
        { name: "run1/v.webm", kind: "video" },
      ]),
    );
    const img = host.querySelector("img");
    const video = host.querySelector("video");
    expect(img?.getAttribute("src")).toBe("/api/pulls/7/evidence/shots/a-diff.png");
    expect(video?.getAttribute("src")).toBe("/api/pulls/7/evidence/run1/v.webm");
    expect(video?.hasAttribute("controls")).toBe(true);
    expect(host.querySelector("details")?.hasAttribute("open")).toBe(true);
    expect(host.textContent).toContain("文字說明在這裡");
    expect(host.textContent).toContain("（算數）");
    expect(host.textContent).not.toContain("檔案沒有留下來");
  });

  it("沒有檔案：圖片位置寫「檔案沒有留下來」", async () => {
    const { host } = await mount(indexOf([]));
    expect(host.textContent).toContain("檔案沒有留下來");
    expect(host.querySelector("img")).toBeNull();
    expect(host.textContent).toContain("文字說明在這裡");
  });

  it("取列表失敗：只有文字說明，沒有圖，也不寫有圖", async () => {
    const { host } = await mount(async () => json({}, 502));
    expect(host.querySelector("img")).toBeNull();
    expect(host.querySelector("video")).toBeNull();
    expect(host.textContent).toContain("文字說明在這裡");
    expect(host.textContent).not.toContain("檔案沒有留下來");
  });

  it("取列表丟錯（網路）：同樣只有文字說明", async () => {
    const { host } = await mount(async () => {
      throw new Error("down");
    });
    expect(host.querySelector("img")).toBeNull();
    expect(host.textContent).toContain("文字說明在這裡");
  });

  it("單檔載入失敗：只那一格寫「檔案沒有留下來」，其餘不動", async () => {
    const { host } = await mount(
      indexOf([
        { name: "shots/a.png", kind: "image" },
        { name: "shots/b.png", kind: "image" },
      ]),
    );
    const first = host.querySelector("img") as HTMLImageElement;
    await act(async () => {
      first.dispatchEvent(new Event("error"));
    });
    expect(host.querySelectorAll("img").length).toBe(1);
    expect(host.querySelector("img")?.getAttribute("src")).toContain("shots/b.png");
    expect(host.textContent).toContain("檔案沒有留下來");
    expect(host.textContent).toContain("文字說明在這裡");
  });

  it("不算數的證據照樣顯示不算數，不受檔案影響", async () => {
    const { host } = await mount(indexOf([{ name: "shots/a.png", kind: "image" }]), pull({ evidence_valid: false }));
    expect(host.textContent).toContain("（不算數）");
  });

  it(`請求預算：重畫多次，evidence-index 最多打 ${MAX_INDEX_FETCHES} 次`, async () => {
    const { fetchMock, render } = await mount(indexOf([{ name: "shots/a.png", kind: "image" }]));
    for (let i = 0; i < 5; i++) await render(pull());
    const n = fetchMock.mock.calls.filter((c) => String(c[0]).endsWith("/evidence-index")).length;
    expect(n).toBe(MAX_INDEX_FETCHES);
  });
});
