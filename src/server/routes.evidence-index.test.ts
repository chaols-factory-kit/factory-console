import { describe, expect, it } from "vitest";
import { createApp } from "./app.ts";
import type { ReadSource } from "./source/types.ts";

const PORT = 4870;
const HOST = `127.0.0.1:${PORT}`;

function make(listEvidence: ReadSource["listEvidence"]) {
  const src = { listEvidence } as unknown as ReadSource;
  return createApp({
    port: PORT,
    repo: "a/b",
    source: "github",
    hasCredential: () => true,
    webRoot: "/nonexistent",
    reader: src,
  });
}

const get = (app: ReturnType<typeof make>, path: string) => app.request(path, { headers: { Host: HOST } });
const f = (name: string) => ({ name, size: 1 });

describe("GET /api/pulls/:number/evidence-index", () => {
  it("-diff.png 排最前，其餘照名稱，帶種類", async () => {
    const app = make(async () => [f("run1/b.webm"), f("shots/z.png"), f("shots/a-diff.png"), f("shots/a.png"), f("run1/a.mp4")]);
    const res = await get(app, "/api/pulls/5/evidence-index");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      files: [
        { name: "shots/a-diff.png", kind: "image" },
        { name: "run1/a.mp4", kind: "video" },
        { name: "run1/b.webm", kind: "video" },
        { name: "shots/a.png", kind: "image" },
        { name: "shots/z.png", kind: "image" },
      ],
    });
  });

  it("錄影有同資料夾截圖就帶 poster，沒有就不寫；圖片不帶", async () => {
    const app = make(async () => [f("run1/a/v.webm"), f("run1/a/b.png"), f("run1/a/a.png"), f("run1/c/w.webm")]);
    const res = await get(app, "/api/pulls/5/evidence-index");
    expect(await res.json()).toEqual({
      files: [
        { name: "run1/a/v.webm", kind: "video", poster: "run1/a/a.png" },
        { name: "run1/c/w.webm", kind: "video" },
      ],
    });
  });

  it("shots/ 與 run1/ 以外、圖片與錄影以外的檔案不出現", async () => {
    const app = make(async () => [f("notes.md"), f("shots/a.png"), f("other/b.png"), f("shots/x.txt"), f("run2/c.webm"), f("run1/d.md")]);
    const body = (await (await get(app, "/api/pulls/5/evidence-index")).json()) as { files: { name: string }[] };
    expect(body.files.map((x) => x.name)).toEqual(["shots/a.png"]);
  });

  it("新放法：commit 資料夾底下的截圖與子資料夾錄影列出，只列最新一個 commit", async () => {
    const m = (name: string, mtime: number) => ({ name, size: 1, mtime });
    const app = make(async () => [
      m("aaaaaaa/shots/old.png", 1),
      m("bbbbbbb/shots/a.png", 5),
      m("bbbbbbb/run1/t/video.webm", 5),
      m("bbbbbbb/run1/t/a-diff.png", 5),
      m("bbbbbbb/run1/t/a-actual.png", 5),
      m("bbbbbbb/run1/t/a-expected.png", 5),
      m("bbbbbbb/run2/t/video.webm", 5),
      m("bbbbbbb/script/x.png", 5),
      m("bbbbbbb/plan-home.png", 5),
    ]);
    const body = (await (await get(app, "/api/pulls/5/evidence-index")).json()) as { files: { name: string }[] };
    expect(body.files.map((x) => x.name)).toEqual([
      "bbbbbbb/run1/t/a-diff.png",
      "bbbbbbb/plan-home.png",
      "bbbbbbb/run1/t/video.webm",
      "bbbbbbb/shots/a.png",
    ]);
  });

  it("沒有檔案回空的 files", async () => {
    const app = make(async () => []);
    const res = await get(app, "/api/pulls/5/evidence-index");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ files: [] });
  });

  it("編號不合法回 400，而且不碰來源", async () => {
    let called = 0;
    const app = make(async () => {
      called++;
      return [];
    });
    expect((await get(app, "/api/pulls/abc/evidence-index")).status).toBe(400);
    expect(called).toBe(0);
  });

  it("commit 合法：只回該輪，並把 commit 傳給來源", async () => {
    const seen: (string | undefined)[] = [];
    const m = (name: string, mtime: number) => ({ name, size: 1, mtime });
    const app = make(async (_n, commit) => {
      seen.push(commit);
      return [m("aaaaaaa/shots/old.png", 1), m("bbbbbbb/shots/new.png", 9)];
    });
    const body = (await (await get(app, "/api/pulls/5/evidence-index?commit=aaaaaaa")).json()) as {
      files: { name: string }[];
    };
    expect(body.files.map((x) => x.name)).toEqual(["aaaaaaa/shots/old.png"]);
    expect(seen).toEqual(["aaaaaaa"]);
  });

  it("commit 不合法回 400，來源沒被呼叫", async () => {
    let called = 0;
    const app = make(async () => {
      called++;
      return [];
    });
    for (const bad of ["zzz", "abcdef", "a".repeat(41), "../x"]) {
      expect((await get(app, `/api/pulls/5/evidence-index?commit=${bad}`)).status).toBe(400);
    }
    expect(called).toBe(0);
  });

  it("沒有那個資料夾回空的 files", async () => {
    const app = make(async () => [{ name: "bbbbbbb/shots/new.png", size: 1, mtime: 1 }]);
    const res = await get(app, "/api/pulls/5/evidence-index?commit=ccccccc");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ files: [] });
  });

  it("沒帶 commit 時來源收到 undefined", async () => {
    const seen: (string | undefined)[] = [];
    const app = make(async (_n, commit) => {
      seen.push(commit);
      return [];
    });
    await get(app, "/api/pulls/5/evidence-index");
    expect(seen).toEqual([undefined]);
  });

  it("讀取失敗回 502，訊息不含路徑", async () => {
    const app = make(async () => {
      throw new Error("EACCES: /home/someone/secret/.factory/evidence/pr-5");
    });
    const res = await get(app, "/api/pulls/5/evidence-index");
    expect(res.status).toBe(502);
    expect(await res.text()).not.toContain("/home/");
  });
});
