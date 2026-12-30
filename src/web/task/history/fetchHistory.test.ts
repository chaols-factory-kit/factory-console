// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchHistory } from "../../api.ts";

afterEach(() => {
  window.history.replaceState(null, "", "/");
});

async function asked(search: string): Promise<string> {
  window.history.replaceState(null, "", `/${search}`);
  const fetch = vi.fn(async () => new Response(JSON.stringify({ entries: [], failed: [] })));
  await fetchHistory(7, { fetch: fetch as unknown as typeof globalThis.fetch });
  return (fetch.mock.calls[0] as unknown as [string])[0];
}

describe("fetchHistory 的預覽開關", () => {
  it("沒有參數就不帶", async () => {
    expect(await asked("")).toBe("/api/tasks/7/history");
  });

  it("seed-fail 只帶 queue 與 history", async () => {
    expect(await asked("?seed-fail=traces,queue,history")).toBe("/api/tasks/7/history?seed-fail=queue,history");
    expect(await asked("?seed-fail=traces")).toBe("/api/tasks/7/history");
  });

  it("seed-history-slow 只帶數字", async () => {
    expect(await asked("?seed-history-slow=3000")).toBe("/api/tasks/7/history?seed-history-slow=3000");
    expect(await asked("?seed-history-slow=3000%26x%3D1")).toBe("/api/tasks/7/history");
    expect(await asked("?seed-fail=queue&seed-history-slow=5")).toBe("/api/tasks/7/history?seed-fail=queue&seed-history-slow=5");
  });
});
