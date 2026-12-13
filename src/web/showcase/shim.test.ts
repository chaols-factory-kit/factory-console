import { describe, expect, it, vi } from "vitest";
import { getSnapshotTime, installShim, makeShimFetch } from "./shim.ts";

const MANIFEST = {
  version: 1,
  generated_at: "2026-12-12T03:00:00.000Z",
  files: {
    "/api/tasks": { file: "tasks.json", sha256: "x" },
    "/api/tasks/5": { file: "tasks~5.json", sha256: "x" },
    "/api/specs/show case": { file: "specs~show%20case.json", sha256: "x" },
    "/api/notifications?tab=all": { file: "notifications%3Ftab%3Dall.json", sha256: "x" },
  },
  removed: [],
};

function fakeFetch(): ReturnType<typeof vi.fn> {
  return vi.fn(async (input: unknown) => {
    const url = String(input);
    if (url.endsWith("manifest.json")) return new Response(JSON.stringify(MANIFEST));
    if (url.endsWith("api/tasks.json")) return new Response('{"tasks":[]}');
    if (url.endsWith("api/tasks~5.json")) return new Response('{"number":5}');
    if (url.endsWith("api/specs~show%20case.json")) return new Response('{"name":"show case"}');
    if (url.includes("api/notifications")) return new Response('{"items":[]}');
    if (url.endsWith("/asset.js")) return new Response("asset");
    return new Response("nope", { status: 404 });
  });
}

const ORIGIN = "http://localhost/";

async function shim(real = fakeFetch()) {
  const { fetch: f, manifest } = await makeShimFetch({ fetch: real as unknown as typeof fetch, base: "./", origin: ORIGIN });
  return { f, real, manifest };
}

describe("展示版 shim", () => {
  it("非 GET 丟錯，而且不發出任何請求", async () => {
    const { f, real } = await shim();
    const before = real.mock.calls.length;
    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
      await expect(f("/api/tasks/5/refresh", { method })).rejects.toThrow();
    }
    await expect(f("/anything", { method: "POST" })).rejects.toThrow();
    expect(real.mock.calls.length).toBe(before);
  });

  it("Request 物件的 method 也看", async () => {
    const { f, real } = await shim();
    const before = real.mock.calls.length;
    await expect(f(new Request("http://localhost/api/dispatch/run", { method: "POST", body: "{}" }))).rejects.toThrow();
    expect(real.mock.calls.length).toBe(before);
  });

  it("GET 找得到檔：回 200 與內容", async () => {
    const { f } = await shim();
    const res = await f("/api/tasks/5");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ number: 5 });
  });

  it("帶查詢字串與編碼過的路徑也對得上", async () => {
    const { f } = await shim();
    expect(await (await f("/api/notifications?tab=all")).json()).toEqual({ items: [] });
    expect(await (await f("/api/specs/show%20case")).json()).toEqual({ name: "show case" });
  });

  it("GET 找不到檔：404 與 Removed 形狀", async () => {
    const { f } = await shim();
    const res = await f("/api/settings");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ removed: "展示版不提供" });
  });

  it("容器、通知、版本不在快照裡：GET 回 404 與 Removed 形狀", async () => {
    const { f } = await shim();
    for (const path of [
      "/api/tasks/5/containers",
      "/api/notifications?tab=unread&base=1970-01-01T00%3A00%3A00.000Z",
      "/api/notifications?tab=count",
      "/api/version",
    ]) {
      const res = await f(path);
      expect(res.status, path).toBe(404);
      expect(await res.json(), path).toEqual({ removed: "展示版不提供" });
    }
  });

  it("非 /api/ 的請求原樣放行", async () => {
    const { f, real } = await shim();
    const res = await f("/asset.js");
    expect(await res.text()).toBe("asset");
    expect(real.mock.calls.some((c) => String(c[0]).endsWith("/asset.js"))).toBe(true);
  });

  it("快照時間來自 manifest 的 generated_at", async () => {
    const real = fakeFetch();
    const target = { fetch: undefined as unknown as typeof fetch };
    await installShim({ fetch: real as unknown as typeof fetch, base: "./", origin: ORIGIN, target });
    expect(getSnapshotTime()).toBe("2026-12-12T03:00:00.000Z");
    expect(typeof target.fetch).toBe("function");
  });

  it("manifest 讀不到就丟錯，不裝", async () => {
    const real = vi.fn(async () => new Response("no", { status: 500 }));
    await expect(makeShimFetch({ fetch: real as unknown as typeof fetch, base: "./", origin: ORIGIN })).rejects.toThrow();
  });
});
