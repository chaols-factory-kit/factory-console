import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createApp, type AppOptions } from "../app.ts";
import { runCli } from "../monitor-log/cli.ts";
import { checkLine } from "../monitor-log/record.ts";
import { createMonitorLogWriter } from "../monitor-log/writer.ts";
import { createPairing } from "../pairing.ts";

// POST /api/page-open：廠主換到一種頁時記一次。見 specs/page-opens/design.md 6.1。

const HOST = "127.0.0.1:4870";
const HEADERS = { host: HOST, origin: `http://${HOST}`, "content-type": "application/json" };

function setup(extra: Partial<AppOptions> = {}) {
  const dir = mkdtempSync(join(tmpdir(), "popen-"));
  const file = join(dir, "console.jsonl");
  const app = createApp({
    port: 4870,
    repo: "a/b",
    source: "github",
    hasCredential: () => false,
    webRoot: "/nonexistent",
    monitorLog: createMonitorLogWriter({ file, retentionDays: 30, now: () => Date.now() }),
    ...extra,
  });
  const send = (body: string, headers: Record<string, string> = HEADERS): Promise<Response> =>
    Promise.resolve(app.request(`http://${HOST}/api/page-open`, { method: "POST", headers, body }));
  const rows = (): Record<string, unknown>[] =>
    existsSync(file)
      ? readFileSync(file, "utf8")
          .trim()
          .split("\n")
          .map((l) => JSON.parse(l) as Record<string, unknown>)
      : [];
  const raw = (): string => (existsSync(file) ? readFileSync(file, "utf8") : "");
  return { app, dir, file, send, rows, raw };
}

const body = (device: unknown, page: unknown, more: Record<string, unknown> = {}): string => JSON.stringify({ device, page, ...more });

describe("POST /api/page-open", () => {
  it("送一次，日誌只多一行，path 帶裝置與頁，回 204，沒有憑證也記", async () => {
    const { send, rows } = setup();
    const res = await send(body("desktop", "task"));
    expect(res.status).toBe(204);
    expect(rows()).toHaveLength(1);
    const line = rows()[0]!;
    expect(line).toMatchObject({ path: "/api/page-open#desktop/task", status: 204, kind: "" });
    // 欄位跟別的請求一樣：四個，加上每一行本來就有的花費毫秒。沒有多出開頁專用的欄位。
    expect(Object.keys(line).sort()).toEqual(["kind", "ms", "path", "status", "t"]);
    expect(checkLine(line)).toEqual(line);
  });

  it("多帶的欄位與查詢參數不進日誌", async () => {
    const { app, rows, raw } = setup();
    await app.request(`http://${HOST}/api/page-open?task=98765`, {
      method: "POST",
      headers: HEADERS,
      body: body("mobile", "spec", { name: "secret-feature", number: 98765 }),
    });
    expect(rows()[0]).toMatchObject({ path: "/api/page-open#mobile/spec" });
    expect(raw()).not.toContain("98765");
    expect(raw()).not.toContain("secret-feature");
  });

  it.each([
    ["清單外的頁", body("desktop", "zzz-secret")],
    ["清單外的裝置", body("zzz-secret", "task")],
    ["那一種裝置沒有這一頁", body("desktop", "waiting", { x: "zzz-secret" })],
    ["JSON 壞掉", '{"device":"desktop","page":"zzz-secret"'],
    ["不是物件", '"zzz-secret"'],
    ["null", "null"],
    ["超過 1 KB", body("desktop", "task", { x: `zzz-secret${"a".repeat(1100)}` })],
  ])("%s：回 400，收到的字找不到", async (_name, sent) => {
    const { send, rows, raw } = setup();
    const res = await send(sent);
    expect(res.status).toBe(400);
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toMatchObject({ path: "/api/page-open", status: 400 });
    expect(raw()).not.toContain("zzz-secret");
    expect(await res.text()).not.toContain("zzz-secret");
  });

  it.each([
    ["Host 不對", { ...HEADERS, host: "evil.example" }],
    ["Origin 不對", { ...HEADERS, origin: "http://evil.example" }],
    ["沒帶 Origin", { host: HOST, "content-type": "application/json" }],
  ])("%s：回 403，不算一次開頁", async (_name, headers) => {
    const { send, rows } = setup();
    const res = await send(body("desktop", "task"), headers);
    expect(res.status).toBe(403);
    expect(rows()[0]!.path).not.toContain("#");
  });

  it("區網模式沒配對的裝置回 403", async () => {
    const lan = "192.168.1.5";
    const { app, rows } = setup({ lan: { address: lan, pairing: createPairing({ print: () => {} }) } });
    const res = await app.request(
      `http://${lan}:4870/api/page-open`,
      { method: "POST", headers: { host: `${lan}:4870`, origin: `http://${lan}:4870`, "content-type": "application/json" }, body: body("mobile", "line") },
      { incoming: { socket: { remoteAddress: "192.168.1.20" } } },
    );
    expect(res.status).toBe(403);
    expect(rows()[0]!.path).not.toContain("#");
  });

  it("預覽（seed，沒有 writer）回 204，沒有任何檔案", async () => {
    const dir = mkdtempSync(join(tmpdir(), "popen-"));
    const app = createApp({ port: 4870, repo: "a/b", source: "seed", hasCredential: () => false, webRoot: "/nonexistent", seedDir: dir });
    const res = await app.request(`http://${HOST}/api/page-open`, { method: "POST", headers: HEADERS, body: body("desktop", "task") });
    expect(res.status).toBe(204);
    expect(readdirSync(dir)).toEqual([]);
  });
});

describe("監控站的 traffic", () => {
  it("by_route 看得到開頁的路徑與次數，沒打開過的不在裡面，上線前的行照舊讀得到", async () => {
    const { send, file } = setup();
    const before = { t: new Date().toISOString(), path: "/api/load", status: 200, kind: "" };
    writeFileSync(file, `${JSON.stringify(before)}\n`);
    await send(body("desktop", "task"));
    await send(body("desktop", "task"));
    await send(body("mobile", "line"));
    const r = runCli(["traffic"], { file, now: () => Date.now() + 1000 });
    expect(r.code).toBe(0);
    const out = JSON.parse(r.out) as { skipped_lines: number; by_route: Record<string, number>; latency_by_route: Record<string, { count: number }> };
    expect(out.skipped_lines).toBe(0);
    expect(out.by_route).toEqual({ "/api/load": 1, "/api/page-open#desktop/task": 2, "/api/page-open#mobile/line": 1 });
    // #3203 的花費毫秒照舊讀得到。沒帶毫秒的舊行不在裡面。
    expect(Object.keys(out.latency_by_route).sort()).toEqual(["/api/page-open#desktop/task", "/api/page-open#mobile/line"]);
  });
});
