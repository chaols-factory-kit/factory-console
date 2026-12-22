import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import type { PollResponse } from "../../shared/model.ts";
import { createApp } from "../app.ts";
import { loadDispatchTable } from "../line/table.ts";
import { listSeedRuns } from "../runs/seed.ts";
import { createSeedSource } from "../source/seed.ts";
import { resolveSeedScript, runningToAdd, setSeedSwitched } from "./overlay.ts";

const HOST = "127.0.0.1:4870";
const ROOT = join(import.meta.dirname, "..", "..", "..");
const SEED = join(ROOT, "seed");

let dir: string;

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "running-switch-"));
  writeFileSync(
    join(dir, "issues.json"),
    JSON.stringify({
      issues: [
        {
          number: 1,
          title: "範例：1",
          body: "",
          state: "open",
          labels: ["fac-ready"],
          created_at: "2026-01-01T00:00:00Z",
          timeline: [{ type: "labeled", label: "fac-ready", at: "2026-01-01T00:00:00Z", actor: "seed-owner" }],
        },
      ],
    }),
  );
  writeFileSync(join(dir, "pulls.json"), JSON.stringify({ pulls: [] }));
  mkdirSync(join(dir, "poll"));
  writeFileSync(join(dir, "poll", "go.json"), JSON.stringify({ issues: [{ number: 1, running: true }] }));
  writeFileSync(join(dir, "poll", "bad.json"), JSON.stringify({ issues: [{ number: 1, running: "yes" }] }));
});

const app = (source: "seed" | "github") =>
  createApp({
    port: 4870,
    repo: "a/b",
    source,
    hasCredential: () => false,
    webRoot: "/nonexistent",
    now: () => "2026-02-01T00:00:00Z",
    seedDir: dir,
    reader: createSeedSource(dir),
    line: {
      table: loadDispatchTable(ROOT),
      account: "seed-owner",
      dispatchRecords: () => ({}),
      traces: () => ({ get: () => [] }),
      runningTasks: () => new Set<number>(),
    },
  });
const state = async (a: ReturnType<typeof app>, q: string) => {
  const res = await a.request(`/api/poll${q}`, { headers: { Host: HOST } });
  return ((await res.json()) as PollResponse).tasks[0]?.place?.state;
};

describe("變化檔的 running：待派工變進行中", () => {
  it("seed 模式：第 1、2 次待派工，第 3 次起進行中", async () => {
    const a = app("seed");
    const q = (step: number) => `?step=${step}&seed-script=ok,ok,change:go`;
    expect(await state(a, q(1))).not.toBe("running");
    expect(await state(a, q(2))).not.toBe("running");
    expect(await state(a, q(3))).toBe("running");
    expect(await state(a, q(4))).toBe("running");
  });

  it("github 模式：同樣的參數不會讓任務變進行中", async () => {
    const a = app("github");
    expect(await state(a, "?step=3&seed-script=ok,ok,change:go")).not.toBe("running");
  });

  it("running 不是布林：整個 seed-script 當沒帶", () => {
    expect(resolveSeedScript(dir, "change:bad", "1")).toEqual({ fail: false });
  });

  it("runningToAdd 只收 running 為 true 的", () => {
    expect([...runningToAdd({ issues: [{ number: 1, running: true }, { number: 2 }, { number: 3, running: false }] })]).toEqual([1]);
    expect(runningToAdd(undefined).size).toBe(0);
  });
});

describe("輪清單樣本：when_switched", () => {
  const rows = (task: number) => {
    const r = listSeedRuns(SEED, task);
    return r.status === "ok" ? r.runs : [];
  };

  it("沒套變化時 #813 沒有輪；套了之後多一輪沒有結果的；回到第 1 次又沒有", () => {
    setSeedSwitched(new Set());
    expect(rows(813)).toEqual([]);
    setSeedSwitched(new Set([813]));
    expect(rows(813)).toMatchObject([{ n: 1, station: "實作", result: null }]);
    setSeedSwitched(new Set());
    expect(rows(813)).toEqual([]);
  });

  it("沒有 when_switched 的輪不受影響", () => {
    setSeedSwitched(new Set());
    expect(rows(109).length).toBeGreaterThan(0);
  });
});
