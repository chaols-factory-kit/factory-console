// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Task } from "../../shared/model.ts";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { CacheNote } from "./CacheNote.tsx";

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

const NOW = "2026-01-01T01:00:00Z";

function task(number: number, cachedAt?: string): Task {
  return {
    number,
    title: `範例：${number}`,
    body: "內文還在",
    state: "open",
    status_labels: [],
    kind_labels: [],
    severity: { level: null, labels: [], conflict: false },
    line: { stations: [], edges: [] },
    label_events: [],
    place: null,
    pulls: [],
    ...(cachedAt ? { cached_at: cachedAt } : {}),
  } as unknown as Task;
}

async function mount(node: React.ReactNode): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(<Providers>{node}</Providers>);
  });
  return host;
}

describe("CacheNote", () => {
  it("(a) cached_at 有值時寫 GitHub 讀不到與經過分鐘數", async () => {
    const host = await mount(<CacheNote task={task(5, "2026-01-01T00:48:00Z")} now={NOW} />);
    expect(host.textContent).toContain("GitHub 讀不到，這是 12 分鐘前的資料");
  });

  it("(a) 沒有 cached_at 時畫面上沒有「分鐘前」", async () => {
    const host = await mount(<CacheNote task={task(5)} now={NOW} />);
    expect(host.textContent).not.toContain("分鐘前");
    expect(host.textContent).toBe("");
  });

  it("(b) 沒有按鈕，也不呼叫 fetch", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const host = await mount(<CacheNote task={task(5, "2026-01-01T00:48:00Z")} now={NOW} />);
    expect(host.querySelectorAll("button")).toHaveLength(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
