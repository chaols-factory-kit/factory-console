import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import type { PageLoadEvent, SpecFeature } from "../../shared/model.ts";
import { createApp } from "../app.ts";
import { createLineContext } from "../main.ts";
import { createSeedSource } from "../source/seed.ts";
import type { ReadSource } from "../source/types.ts";

// /api/specs/:feature/load：第一次讀的串流。結果與 /api/specs/:feature 同一份。
const PORT = 4874;
const HOST = `127.0.0.1:${PORT}`;
const ROOT = join(import.meta.dirname, "..", "..", "..");

let dir: string;

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "specs-load-"));
  writeFileSync(join(dir, "issues.json"), JSON.stringify({ issues: [] }));
  writeFileSync(join(dir, "pulls.json"), JSON.stringify({ pulls: [] }));
  mkdirSync(join(dir, "specs", "demo"), { recursive: true });
  writeFileSync(
    join(dir, "specs", "demo", "spec.json"),
    JSON.stringify({
      issue: 7,
      phase: "design-generated",
      approvals: {
        requirements: { generated: true, approved: true },
        design: { generated: true, approved: false },
        tasks: { generated: false, approved: false },
      },
    }),
  );
  writeFileSync(join(dir, "specs", "demo", "design.md"), "# 設計");
});

function app(source: "seed" | "github" = "seed", over: { reader?: ReadSource | null } = {}) {
  const reader = over.reader === null ? undefined : (over.reader ?? createSeedSource(dir));
  return createApp({
    port: PORT,
    repo: "a/b",
    source,
    hasCredential: () => false,
    webRoot: "/nonexistent",
    now: () => "2026-02-01T00:00:00Z",
    seedDir: dir,
    ...(reader ? { reader } : {}),
    line: createLineContext({ source: "seed", local_path: ROOT }, ROOT),
  });
}

const get = (a: ReturnType<typeof app>, path: string) => a.request(path, { headers: { Host: HOST } });
const events = async (res: Response): Promise<PageLoadEvent<SpecFeature>[]> =>
  (await res.text())
    .split("\n")
    .filter((l) => l !== "")
    .map((l) => JSON.parse(l) as PageLoadEvent<SpecFeature>);

describe("GET /api/specs/:feature/load", () => {
  it("specs 項先 run、再 done，結尾恰一行 result，且 body 與原路由逐欄相等", async () => {
    const a = app();
    const res = await get(a, "/api/specs/demo/load");
    expect(res.headers.get("Content-Type")).toContain("application/x-ndjson");
    const ev = await events(res);
    expect(ev.map((e) => e.type)).toEqual(expect.arrayContaining(["run", "done", "result"]));
    expect(ev[0]).toEqual({ type: "run", key: "specs" });
    expect(ev.filter((e) => e.type === "result")).toHaveLength(1);
    expect(ev.at(-1)?.type).toBe("result");
    const done = ev.find((e) => e.type === "done");
    expect(done).toMatchObject({ key: "specs" });
    const result = ev.at(-1) as { type: "result"; body: SpecFeature };
    const orig = (await (await get(a, "/api/specs/demo")).json()) as SpecFeature;
    expect(result.body).toEqual(orig);
  });

  it("沒有 spec.json：送 not-found，沒有 fail", async () => {
    const ev = await events(await get(app(), "/api/specs/none/load"));
    expect(ev.at(-1)).toEqual({ type: "not-found" });
    expect(ev.some((e) => e.type === "fail" || e.type === "result")).toBe(false);
  });

  it("功能名稱不合法回 400；沒有讀取來源回 404", async () => {
    expect((await get(app(), "/api/specs/.bad%20name/load")).status).toBe(400);
    const res = await get(app("seed", { reader: null }), "/api/specs/demo/load");
    expect(res.status).toBe(404);
  });

  it("seed-page-fail=specs：specs 送 fail，原因是預覽模擬的讀取失敗，之後沒有事件", async () => {
    const ev = await events(await get(app(), "/api/specs/demo/load?seed-page-fail=specs"));
    expect(ev.at(-1)).toEqual({ type: "fail", key: "specs", reason: "預覽模擬的讀取失敗" });
    expect(ev.filter((e) => e.type === "fail")).toHaveLength(1);
  });

  it("GitHub 模式帶 seed-page-fail 沒有失敗", async () => {
    const seed = createSeedSource(dir);
    const ev = await events(await get(app("github", { reader: seed }), "/api/specs/demo/load?seed-page-fail=specs&seed-page-slow=3000"));
    expect(ev.some((e) => e.type === "fail")).toBe(false);
    expect(ev.at(-1)?.type).toBe("result");
  });

  it("seed-page-slow：count 分好幾段", async () => {
    const ev = await events(await get(app(), "/api/specs/demo/load?seed-page-slow=20"));
    const counts = ev.filter((e) => e.type === "count");
    expect(counts.length).toBeGreaterThan(1);
    expect(ev.at(-1)?.type).toBe("result");
  });

  it("請求預算：listSpecFiles 至多一次", async () => {
    const base = createSeedSource(dir);
    let n = 0;
    const reader: ReadSource = new Proxy(base, {
      get(t, p, r) {
        if (p === "listSpecFiles")
          return (...args: Parameters<ReadSource["listSpecFiles"]>) => {
            n += 1;
            return t.listSpecFiles(...args);
          };
        return Reflect.get(t, p, r) as unknown;
      },
    });
    await events(await get(app("seed", { reader }), "/api/specs/demo/load"));
    expect(n).toBeLessThanOrEqual(1);
    expect(n).toBe(1);
  });
});
