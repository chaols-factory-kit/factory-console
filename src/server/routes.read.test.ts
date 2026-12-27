import { describe, expect, it } from "vitest";
import { createApp } from "./app.ts";
import type { ReadSource } from "./source/types.ts";

const PORT = 4870;
const HOST = `127.0.0.1:${PORT}`;

function reader(over: Partial<ReadSource> = {}): { src: ReadSource; calls: string[] } {
  const calls: string[] = [];
  const src = {
    getDiff: async (n: number) => {
      calls.push(`diff ${n}`);
      return n === 1 ? "diff --git a b\n" : undefined;
    },
    readEvidence: async (n: number, p: string) => {
      calls.push(`evidence ${n} ${p}`);
      if (p === "shot.png") return { name: "shot.png", data: new Uint8Array([137, 80, 78, 71]) };
      if (p === "run.webm") return { name: "run.webm", data: new Uint8Array([1]) };
      if (p === "x.exe") return { name: "x.exe", data: new Uint8Array([1]) };
      return undefined;
    },
    ...over,
  } as unknown as ReadSource;
  return { src, calls };
}

function make(src?: ReadSource) {
  return createApp({
    port: PORT,
    repo: "a/b",
    source: "github",
    hasCredential: () => true,
    webRoot: "/nonexistent",
    ...(src ? { reader: src } : {}),
  });
}

const get = (app: ReturnType<typeof make>, path: string) => app.request(path, { headers: { Host: HOST } });

describe("GET /api/pulls/:number/diff", () => {
  it("回 diff 純文字", async () => {
    const { src } = reader();
    const res = await get(make(src), "/api/pulls/1/diff");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/plain");
    expect(await res.text()).toBe("diff --git a b\n");
  });

  it("沒有這個 PR 回 404；編號不是數字回 400", async () => {
    const { src } = reader();
    expect((await get(make(src), "/api/pulls/2/diff")).status).toBe(404);
    expect((await get(make(src), "/api/pulls/abc/diff")).status).toBe(400);
  });

  it("不快取：打兩次，來源被呼叫兩次", async () => {
    const { src, calls } = reader();
    const app = make(src);
    await get(app, "/api/pulls/1/diff");
    await get(app, "/api/pulls/1/diff");
    expect(calls).toEqual(["diff 1", "diff 1"]);
  });

  it("來源丟例外回 502，帶原文", async () => {
    const { src } = reader({
      getDiff: async () => {
        throw new Error("boom");
      },
    });
    const res = await get(make(src), "/api/pulls/1/diff");
    expect(res.status).toBe(502);
    expect(await res.text()).toContain("boom");
  });
});

describe("GET /api/pulls/:number/evidence/*", () => {
  it("送檔案，型別照副檔名", async () => {
    const { src } = reader();
    const app = make(src);
    const png = await get(app, "/api/pulls/1/evidence/shot.png");
    expect(png.status).toBe(200);
    expect(png.headers.get("content-type")).toBe("image/png");
    expect([...new Uint8Array(await png.arrayBuffer())]).toEqual([137, 80, 78, 71]);
    expect((await get(app, "/api/pulls/1/evidence/run.webm")).headers.get("content-type")).toBe("video/webm");
  });

  it("不認得的副檔名一律當純文字送", async () => {
    const { src } = reader();
    const res = await get(make(src), "/api/pulls/1/evidence/x.exe");
    expect(res.headers.get("content-type")).toContain("text/plain");
  });

  it("找不到回 404；壞路徑回 400 而且不碰來源", async () => {
    const { src, calls } = reader();
    const app = make(src);
    expect((await get(app, "/api/pulls/1/evidence/none.png")).status).toBe(404);
    const before = calls.length;
    expect((await get(app, "/api/pulls/1/evidence/..%2fx")).status).toBe(400);
    expect(calls.length).toBe(before);
  });

  it("不快取：打兩次，來源被呼叫兩次", async () => {
    const { src, calls } = reader();
    const app = make(src);
    await get(app, "/api/pulls/1/evidence/shot.png");
    await get(app, "/api/pulls/1/evidence/shot.png");
    expect(calls).toEqual(["evidence 1 shot.png", "evidence 1 shot.png"]);
  });
});

describe("GET /api/pulls/:number/evidence/* 的 Range（#2953）", () => {
  const BYTES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
  const files = () =>
    reader({
      readEvidence: async (_n: number, p: string) => ({
        name: p,
        data: new Uint8Array(p.startsWith("empty") ? [] : BYTES),
      }),
    });
  const ask = (path: string, range?: string) =>
    make(files().src).request(`/api/pulls/1/evidence/${path}`, { headers: { Host: HOST, ...(range !== undefined ? { Range: range } : {}) } });
  const body = async (res: Response) => [...new Uint8Array(await res.arrayBuffer())];

  it("錄影沒要分段：200、整支，寫明收分段", async () => {
    for (const name of ["run.webm", "run.mp4"]) {
      const res = await ask(name);
      expect(res.status).toBe(200);
      expect(res.headers.get("accept-ranges")).toBe("bytes");
      expect(res.headers.get("content-length")).toBe("10");
      expect(res.headers.get("content-range")).toBeNull();
      expect(await body(res)).toEqual(BYTES);
    }
  });

  it.each([
    ["bytes=2-5", "bytes 2-5/10", [2, 3, 4, 5]],
    ["bytes=0-", "bytes 0-9/10", BYTES],
    ["bytes=7-", "bytes 7-9/10", [7, 8, 9]],
    ["bytes=9-9", "bytes 9-9/10", [9]],
    ["bytes=-3", "bytes 7-9/10", [7, 8, 9]],
    ["bytes=-999", "bytes 0-9/10", BYTES],
    ["bytes=8-999", "bytes 8-9/10", [8, 9]],
  ])("%s：206、只回那一段", async (range, contentRange, expected) => {
    const res = await ask("run.webm", range);
    expect(res.status).toBe(206);
    expect(res.headers.get("content-range")).toBe(contentRange);
    expect(res.headers.get("content-length")).toBe(String(expected.length));
    expect(res.headers.get("accept-ranges")).toBe("bytes");
    expect(res.headers.get("content-type")).toBe("video/webm");
    expect(await body(res)).toEqual(expected);
  });

  it.each([
    ["run.webm", "bytes=10-", "bytes */10"],
    ["run.webm", "bytes=20-30", "bytes */10"],
    ["run.webm", "bytes=-0", "bytes */10"],
    ["empty.webm", "bytes=0-", "bytes */0"],
    ["empty.webm", "bytes=-1", "bytes */0"],
  ])("%s %s 超出檔案：416", async (name, range, contentRange) => {
    const res = await ask(name, range);
    expect(res.status).toBe(416);
    expect(res.headers.get("content-range")).toBe(contentRange);
    expect(await body(res)).toEqual([]);
  });

  it.each(["bytes=5-2", "bytes=-", "bytes=a-b", "bytes=0-1,4-5", "items=0-1", ""])("看不懂或多段的 %j：照舊回整支", async (range) => {
    const res = await ask("run.webm", range);
    expect(res.status).toBe(200);
    expect(await body(res)).toEqual(BYTES);
  });

  it("圖片帶 Range 照舊回整份", async () => {
    for (const range of ["bytes=2-5", "bytes=99-"]) {
      const res = await ask("shot.png", range);
      expect(res.status).toBe(200);
      expect(res.headers.get("content-range")).toBeNull();
      expect(await body(res)).toEqual(BYTES);
    }
  });

  it("壞路徑帶 Range 一樣 400，不碰來源", async () => {
    const { src, calls } = reader();
    const app = make(src);
    for (const path of ["..%2fx.webm", "a%5c..%5cx.webm", "a//x.webm"]) {
      const res = await app.request(`/api/pulls/1/evidence/${path}`, { headers: { Host: HOST, Range: "bytes=0-1" } });
      expect(res.status).toBe(400);
    }
    expect(calls).toEqual([]);
  });
});
