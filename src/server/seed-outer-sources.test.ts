// 預覽錄得到來源。specs/outer-loop-page 子任務 6.3：?seed-outer=decide 的來源路由回得出六種。
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { OuterSourcesResponse, ResolvedSource } from "../shared/outer-loop.ts";
import type { AppOptions } from "./app.ts";
import type { DockerRun } from "./docker/docker.ts";
import { readSeedNow } from "./local/now.ts";
import { buildReader, createLineContext, outerDir } from "./main.ts";
import { createConsoleApp } from "./scoped-app.ts";

const ROOT = resolve(import.meta.dirname, "..", "..");
const SEED = join(ROOT, "seed");
const HOST = "127.0.0.1:4879";
const CONFIG = { source: "seed" as const, local_path: ROOT };

const built = buildReader({ source: "seed", seedDir: SEED, seedDelayMs: 0, owner: "a", repo: "b", now: () => 0 });
const docker = vi.fn<DockerRun>();
const options: AppOptions = {
  port: 4879,
  repo: "a/b",
  source: "seed",
  hasCredential: () => false,
  webRoot: join(ROOT, "nonexistent"),
  reader: built.reader!,
  scopedReader: built.scopedReader!,
  line: createLineContext(CONFIG, ROOT),
  seedDir: SEED,
  outerDir: outerDir(CONFIG, ROOT),
  docker,
  now: () => readSeedNow(SEED),
};
const app = createConsoleApp(options);

async function json<T>(path: string): Promise<T> {
  const res = await app.request(path, { headers: { Host: HOST } });
  expect(res.status, path).toBe(200);
  return (await res.json()) as T;
}

async function sources(kind: string, problem: number): Promise<ResolvedSource[]> {
  const r = await json<OuterSourcesResponse>(`/api/outer-loop/sources?issue=9960&problem=${problem}&from=0&take=50&seed-outer=${kind}`);
  if (!r.ok) throw new Error(`${kind} ${problem}：${r.reason}`);
  return r.sources;
}

interface Stored {
  find?: { problems: { kind: string; sources: { quote: string | null }[] }[] };
}
const stored = (kind: string): Stored => JSON.parse(readFileSync(join(SEED, "outer", kind, "9960.json"), "utf8")) as Stored;

describe("預覽的來源（?seed-outer=decide）", () => {
  it("失敗超過 3 筆、異常超過 2 輪", async () => {
    const [error, slow, tokens] = [await sources("decide", 0), await sources("decide", 1), await sources("decide", 2)];
    expect(error.length).toBeGreaterThan(3);
    expect(error.every((s) => s.kind === "error")).toBe(true);
    expect(slow.length).toBeGreaterThan(2);
    expect(slow.every((s) => s.kind === "slow")).toBe(true);
    expect(tokens.every((s) => s.kind === "tokens")).toBe(true);
    expect(docker).not.toHaveBeenCalled();
  });

  it("有引句、沒有引句、紀錄已經不在，三種停的位置都有", async () => {
    const error = await sources("decide", 0);
    const first = error.slice(0, 3);
    // 先列的三筆就看得到。
    expect(first.some((s) => s.quote !== null && s.link?.pos.kind === "said")).toBe(true);
    expect(first.some((s) => s.quote === null && s.link?.pos.kind === "action")).toBe(true);
    expect(first.some((s) => s.link === null)).toBe(true);
    expect((await sources("decide", 1))[0]!.link?.pos.kind).toBe("total");
  });

  it("異常有比平常多很多的，也有平常算不出來的", async () => {
    const slow = (await sources("decide", 1)).slice(0, 2).map((s) => s.numbers!);
    expect(slow[0]!.duration_ms!).toBeGreaterThanOrEqual(slow[0]!.typical_duration_ms! * 2);
    expect(slow[0]!.tokens!).toBeGreaterThanOrEqual(slow[0]!.typical_tokens! * 2);
    expect(slow[1]).toMatchObject({ typical_duration_ms: null, typical_tokens: null });
    expect(slow[1]!.duration_ms).not.toBeNull();
  });

  it("指到的紀錄真的打得開", async () => {
    for (const problem of [0, 1, 2]) {
      for (const s of await sources("decide", problem)) {
        if (s.link === null) continue;
        const round = await json<{ status: string }>(`/api/tasks/${s.task}/rounds/${s.link.key}`);
        expect(round.status, `${s.task} ${s.link.key}`).toBe("ok");
      }
    }
  });
});

describe("每一種狀態的來源", () => {
  const kinds = readdirSync(join(SEED, "outer")).filter((k) => !k.startsWith("unreadable") && k !== "waiting");

  it.each(kinds)("%s：都指到預覽裡真的有的紀錄（刻意不在的那一筆除外）", async (kind) => {
    const problems = stored(kind).find?.problems ?? [];
    const gone: string[] = [];
    for (let i = 0; i < problems.length; i++) {
      if (problems[i]!.sources.length === 0) continue;
      for (const s of await sources(kind, i)) if (s.link === null) gone.push(`${s.task}`);
    }
    expect(gone).toEqual(kind === "decide" ? ["9704"] : []);
  });
});

describe("情境登記", () => {
  it("「外迴圈頁：看紀錄」", () => {
    const scenario = JSON.parse(readFileSync(join(ROOT, ".factory", "scenarios", "3081-outer-loop-sources.json"), "utf8")) as { name: string; how: string; from: string };
    expect(scenario.name).toBe("外迴圈頁：看紀錄");
    expect(scenario.from).toBe("specs/outer-loop-page/");
    expect(scenario.how).toContain("/?seed-outer=decide#/outer-loop");
  });
});
