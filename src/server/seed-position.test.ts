import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { parsePosition, sentenceIdOf, type Position, type RoundAtResult } from "../shared/run-position.ts";
import { tokenTotal } from "../shared/run-text.ts";
import { splitFeedback } from "../web/task/run/callCost.ts";
import { createApp } from "./app.ts";
import type { DockerRun } from "./docker/docker.ts";
import { createLineContext } from "./main.ts";
import { createConsoleApp } from "./scoped-app.ts";
import { createSeedSource } from "./source/seed.ts";

// drawer-run-position 子任務 2：#9796 內文的五個帶位置連結，要真的指得到（或真的指不到）。
const ROOT = resolve(import.meta.dirname, "..", "..");
const SEED = join(ROOT, "seed");
const PORT = 4872;
const TASK = 9796;
// 預覽情境只挑這幾筆：9796 放連結，9703 是讀不到，9704 是還在跑。
const SCOPE = [9703, 9704, 9796];

const issue = () => JSON.parse(readFileSync(join(SEED, "issues", `${TASK}.json`), "utf8")) as { state: string; body: string };

function links(): { key: string; pos: Position }[] {
  return [...issue().body.matchAll(/\]\(#\/task\/9796\/at\/([^/)]+)\/([^/)]+)\)/g)].map((m) => {
    const pos = parsePosition(m[2]!);
    if (pos === null) throw new Error(`認不得的位置：${m[2]}`);
    return { key: m[1]!, pos };
  });
}

async function round(key: string): Promise<RoundAtResult> {
  const docker = vi.fn<DockerRun>();
  const app = createApp({
    port: PORT,
    repo: "a/b",
    source: "seed",
    seedDir: SEED,
    hasCredential: () => false,
    webRoot: "/nonexistent",
    docker,
  });
  const res = await app.request(`/api/tasks/${TASK}/rounds/${key}`, { headers: { Host: `127.0.0.1:${PORT}` } });
  expect(res.status).toBe(200);
  expect(docker).not.toHaveBeenCalled();
  return (await res.json()) as RoundAtResult;
}

async function okRound(key: string) {
  const body = await round(key);
  if (body.status !== "ok") throw new Error(`要 ok，拿到 ${body.status}`);
  return body;
}

const callsOf = (body: Awaited<ReturnType<typeof okRound>>) => body.record.steps.flatMap((s) => s.calls);

describe("初始資料 #9796 的帶位置連結", () => {
  it("是一筆開著的任務，內文依序放動作、一句話、整輪、不存在的輪、不存在的動作", () => {
    expect(issue().state).toBe("open");
    expect(links().map((l) => l.pos.kind)).toEqual(["action", "said", "total", "total", "action"]);
    const keys = links().map((l) => l.key);
    expect([keys[1], keys[2], keys[4]]).toEqual([keys[0], keys[0], keys[0]]);
    expect(keys[3]).not.toBe(keys[0]);
  });

  it("前三個指到的動作與那一行真的在這一輪裡", async () => {
    const [action, said, total] = links();
    const body = await okRound(action!.key);
    expect(body).toMatchObject({ station: "驗證", cut: false });

    const pos = action!.pos;
    if (pos.kind !== "action") throw new Error("第一個要是動作");
    expect(callsOf(body)[pos.index - 1]?.status).toBe("failed");

    const line = said!.pos;
    if (line.kind !== "said") throw new Error("第二個要是一句話");
    // 那一行在「工廠回饋」那一節：工人最後說的全文有，拿掉回饋之後沒有。
    const all = body.record.summary!.split("\n");
    const kept = new Set(splitFeedback(body.record.summary!).split("\n"));
    const feedback = all.filter((l) => l.startsWith("- ") && !kept.has(l));
    expect(feedback.map(sentenceIdOf)).toContain(line.id);

    expect((await okRound(total!.key)).status).toBe("ok");
  });

  it("後兩個真的指不到", async () => {
    const [, , , missingRound, missingAction] = links();
    expect((await round(missingRound!.key)).status).toBe("gone");

    const pos = missingAction!.pos;
    if (pos.kind !== "action") throw new Error("第五個要是動作");
    expect(pos.index).toBeGreaterThan(callsOf(await okRound(missingAction!.key)).length);
  });

  it("這一輪的耗時與 token 都是平常的 2 倍以上", async () => {
    const body = await okRound(links()[0]!.key);
    expect(body.typical.duration_ms).not.toBeNull();
    expect(body.typical.tokens).not.toBeNull();
    expect(body.duration_ms!).toBeGreaterThanOrEqual(body.typical.duration_ms! * 2);
    expect(tokenTotal(body.record.total!.tokens!)).toBeGreaterThanOrEqual(body.typical.tokens! * 2);
  });

  it("contract.json 登記了預覽情境，寫出那五個網址與另外兩個", () => {
    const contract = JSON.parse(readFileSync(join(SEED, "..", ".factory", "contract.json"), "utf8")) as {
      preview: { scenarios: { name: string; how: string; from: string; tasks?: unknown }[] };
    };
    const scenario = contract.preview.scenarios.find((s) => s.name === "任務抽屜停在指定位置");
    expect(scenario?.from).toBe("specs/drawer-run-position/");
    expect(scenario?.tasks).toEqual(SCOPE);
    const urls = [
      ...[...issue().body.matchAll(/\]\((#\/task\/9796\/at\/[^)]+)\)/g)].map((m) => m[1]!),
      "#/task/9704/at/20261204-115700-fac-implement/total",
      "#/task/9703/at/20261204-110000-fac-implement/total",
    ];
    expect(urls).toHaveLength(7);
    for (const url of urls) expect(scenario?.how).toContain(`/?seed-tasks=${SCOPE.join(",")}${url}`);
  });

  it("只挑情境那三筆：清單只有它們，五個連結的結果不變", async () => {
    const app = createConsoleApp({
      port: PORT,
      repo: "a/b",
      source: "seed",
      seedDir: SEED,
      hasCredential: () => false,
      webRoot: "/nonexistent",
      docker: vi.fn<DockerRun>(),
      reader: createSeedSource(SEED),
      scopedReader: (only) => createSeedSource(SEED, { only }),
      line: createLineContext({ source: "seed", local_path: ROOT }, ROOT),
    });
    const get = async (path: string) => {
      const res = await app.request(`${path}?seed-tasks=${SCOPE.join(",")}`, { headers: { Host: `127.0.0.1:${PORT}` } });
      expect(res.status, path).toBe(200);
      return res.json() as Promise<unknown>;
    };
    const list = (await get("/api/tasks")) as { tasks: { number: number }[] };
    expect(list.tasks.map((t) => t.number).sort((a, b) => a - b)).toEqual(SCOPE);

    const status: string[] = [];
    for (const { key } of links()) status.push(((await get(`/api/tasks/${TASK}/rounds/${key}`)) as RoundAtResult).status);
    expect(status).toEqual(["ok", "ok", "ok", "gone", "ok"]);
    const body = (await get(`/api/tasks/${TASK}/rounds/${links()[0]!.key}`)) as Extract<RoundAtResult, { status: "ok" }>;
    expect(body.duration_ms!).toBeGreaterThanOrEqual(body.typical.duration_ms! * 2);
    expect(tokenTotal(body.record.total!.tokens!)).toBeGreaterThanOrEqual(body.typical.tokens! * 2);
  });

  it("這一輪有定位畫面要錄的東西", async () => {
    const body = await okRound(links()[0]!.key);
    const calls = callsOf(body);
    expect(calls.length).toBeGreaterThan(60);
    expect(calls.filter((c) => c.status === "failed").length).toBeGreaterThanOrEqual(4);
    expect(calls.filter((c) => c.status === "blocked").length).toBeGreaterThanOrEqual(1);
    // 失敗與被擋的每一個都有錯誤訊息。
    for (const c of calls.filter((x) => x.status !== "ok")) expect(c.error?.kind).toBe("text");
    expect(calls.filter((c) => c.duration_ms !== null).length).toBeGreaterThanOrEqual(5);
    const inputs = calls.map((c) => JSON.parse(c.input) as { command?: string; file_path?: string });
    expect(inputs.some((i) => (i.command?.split("\n").length ?? 0) > 3)).toBe(true);
    expect(inputs.some((i) => (i.file_path?.length ?? 0) >= 150)).toBe(true);
    expect(body.record.said).toHaveLength(1);
    expect(body.record.said![0]!.after_calls).toBeGreaterThan(0);
    expect(body.record.said![0]!.after_calls).toBeLessThan(calls.length);
    const summary = body.record.summary!;
    expect(summary.length).toBeGreaterThan(4000);
    // 「## 工廠回饋」排在最後面：它之後沒有別的標題，而且整節在 4000 字之後。
    expect(summary.indexOf("## 工廠回饋")).toBeGreaterThan(4000);
    expect(summary.slice(summary.indexOf("## 工廠回饋") + 3)).not.toMatch(/^#{1,6} /m);
  });
});
