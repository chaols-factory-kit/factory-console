import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { SpecVersionsResponse } from "../shared/model.ts";
import { createApp } from "./app.ts";
import { createSeedSource } from "./source/seed.ts";

const ROOT = resolve(import.meta.dirname, "..", "..");
const PORT = 4871;
const HOST = `127.0.0.1:${PORT}`;
const seedDir = join(ROOT, "seed");

const app = createApp({
  port: PORT,
  repo: "a/b",
  source: "seed",
  hasCredential: () => false,
  webRoot: "/nonexistent",
  reader: createSeedSource(seedDir),
});
const get = (path: string) => app.request(path, { headers: { Host: HOST } });

describe("GET /api/specs/:feature/versions/:file", () => {
  it("種子模式回寫死的版本，由舊到新", async () => {
    const res = await get("/api/specs/beta/versions/design.md");
    expect(res.status).toBe(200);
    const body = (await res.json()) as SpecVersionsResponse;
    expect(body.versions.map((v) => v.at)).toEqual([...body.versions.map((v) => v.at)].sort());
    expect(body.versions).toHaveLength(2);
    expect(body.versions[1]?.content).toContain("第 2 版");
  });

  it("只准四個檔名，其他回 404", async () => {
    for (const f of ["requirements.md", "design.md", "tasks.md", "spec.json"]) {
      expect((await get(`/api/specs/beta/versions/${f}`)).status).toBe(200);
    }
    for (const f of ["README.md", "ui%2Fdraft.html", "..%2Fspec.json", "design.md.json", "Design.md"]) {
      expect((await get(`/api/specs/beta/versions/${f}`)).status, f).toBe(404);
    }
  });

  it("功能名稱不合法回 400", async () => {
    expect((await get("/api/specs/.hidden/versions/design.md")).status).toBe(400);
  });

  it("讀不到：200、空清單與原因，不是錯誤", async () => {
    const res = await get("/api/specs/alpha/versions/tasks.md");
    expect(res.status).toBe(200);
    const body = (await res.json()) as SpecVersionsResponse;
    expect(body.versions).toEqual([]);
    expect(body.reason).toBeTruthy();
  });

  it("沒有讀取來源回 404", async () => {
    const bare = createApp({ port: PORT, repo: "a/b", source: "seed", hasCredential: () => false, webRoot: "/x" });
    expect((await bare.request("/api/specs/beta/versions/design.md", { headers: { Host: HOST } })).status).toBe(404);
  });

  it("路由只有 GET：POST、PUT、DELETE 都是 404", async () => {
    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
      const res = await app.request("/api/specs/beta/versions/design.md", {
        method,
        body: "{}",
        headers: { Host: HOST, Origin: `http://${HOST}`, "Content-Type": "application/json" },
      });
      expect(res.status, method).toBe(404);
    }
  });
});
