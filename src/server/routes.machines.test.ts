import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import type { MachinesResponse } from "../shared/machines.ts";
import type { AppOptions } from "./app.ts";
import { readSeedNow } from "./local/now.ts";
import { buildReader, machineFiles } from "./main.ts";
import { createConsoleApp } from "./scoped-app.ts";

// GET /api/machines：預覽的八種情境（specs/multi-machine tasks 1.3）。

const ROOT = resolve(import.meta.dirname, "..", "..");
const SEED = join(ROOT, "seed");
const HOST = "127.0.0.1:4870";
const NOW = readSeedNow(SEED);
const SIX = "121,122,812,2393,9702,9704";
const FOUR = "121,122,812,9702";

function app(over: Partial<AppOptions> = {}, withFiles = true) {
  const built = buildReader({ source: "seed", seedDir: SEED, seedDelayMs: 0, owner: "a", repo: "b", now: () => 0 });
  return createConsoleApp({
    port: 4870,
    repo: "a/b",
    source: "seed",
    hasCredential: () => false,
    webRoot: join(ROOT, "nonexistent"),
    reader: built.reader!,
    scopedReader: built.scopedReader!,
    seedDir: SEED,
    now: () => NOW,
    startedAt: NOW,
    ...(withFiles ? { machineFiles: machineFiles({ source: "seed", local_path: ROOT }, ROOT) } : {}),
    ...over,
  });
}

async function get(query: string, a = app()): Promise<MachinesResponse> {
  const res = await a.request(`/api/machines${query}`, { headers: { Host: HOST } });
  expect(res.status).toBe(200);
  expect(res.headers.get("cache-control")).toBe("no-store");
  return (await res.json()) as MachinesResponse;
}
const scenario = (name: string, tasks = SIX) => get(`?seed-tasks=${tasks}&seed-machines=${name}`);
const brief = (r: MachinesResponse) => r.machines.map((m) => [m.label, m.state, m.running, m.slots]);
const EMPTY = { machines: [], tasks: [] };

describe("GET /api/machines：預覽情境", () => {
  it("two：主機 4 筆、輔機 2 筆，主機上限 5、輔機 4，輔機含 #2393", async () => {
    const r = await scenario("two");
    expect(brief(r)).toEqual([
      ["主機", "ok", 4, 5],
      ["輔機", "ok", 2, 4],
    ]);
    expect(r.tasks).toHaveLength(2);
    expect(r.tasks).toContainEqual({ task: 2393, machine: "h0" });
    expect(r.machines[1]).toMatchObject({ cpu: 39, memory: 31, stale: false });
  });

  it("lost：輔機連不上，最後看到在預覽的時區（UTC）是 20:15", async () => {
    const r = await scenario("lost");
    expect(brief(r)[1]).toEqual(["輔機", "lost", 2, 4]);
    expect(r.machines[1]?.last_seen).toBe("2026-12-03T20:15:00.000Z");
  });

  it("three：三台都正常", async () => {
    expect(brief(await scenario("three"))).toEqual([
      ["主機", "ok", 4, 5],
      ["輔機 A", "ok", 1, 4],
      ["輔機 B", "ok", 1, 4],
    ]);
  });

  it("three-lost：輔機 B 連不上", async () => {
    expect(brief(await scenario("three-lost")).map((m) => m[1])).toEqual(["ok", "ok", "lost"]);
  });

  it("loading：輔機還沒問到第一次，主機 4 筆、輔機 0 筆", async () => {
    expect(brief(await scenario("loading", FOUR))).toEqual([
      ["主機", "ok", 4, 5],
      ["輔機", "loading", 0, 4],
    ]);
  });

  it("unreadable：狀況檔是壞的", async () => {
    expect(brief(await scenario("unreadable"))).toEqual([
      ["主機", "ok", 4, 5],
      ["輔機", "unreadable", 2, 4],
    ]);
  });

  it("stale：狀況超過 5 分鐘沒更新", async () => {
    const r = await scenario("stale");
    expect(r.machines[1]).toMatchObject({ state: "ok", stale: true, running: 2 });
  });

  it("parked：位子 0，主機 4 筆、輔機 0 筆", async () => {
    expect(brief(await scenario("parked", FOUR))).toEqual([
      ["主機", "ok", 4, 5],
      ["輔機", "ok", 0, 0],
    ]);
  });

  it("full：主機跑 5、上限 5，輔機跑 1、上限 1", async () => {
    const r = await scenario("full");
    expect(brief(r)).toEqual([
      ["主機", "ok", 5, 5],
      ["輔機", "ok", 1, 1],
    ]);
    expect(r.tasks).toEqual([{ task: 2393, machine: "h0" }]);
    expect(JSON.stringify(r)).not.toContain("zz-");
  });

  it("每一個情境的回應都沒有替身的機器名稱、ssh、reason", async () => {
    for (const name of ["two", "lost", "three", "three-lost", "loading", "unreadable", "stale", "parked"]) {
      const text = JSON.stringify(await scenario(name));
      expect(text, name).not.toContain("zz-");
      expect(text, name).not.toContain("ssh");
      expect(text, name).not.toContain("reason");
    }
  });

  it("沒帶參數、名稱不合格式、沒有那個情境，都是單台", async () => {
    for (const q of ["", "?seed-machines=", "?seed-machines=TWO", "?seed-machines=../factory", "?seed-machines=nope"]) {
      expect(await get(q), q).toEqual(EMPTY);
    }
  });
});

describe(".factory/contract.json：multi-machine 的八條情境", () => {
  const contract = JSON.parse(readFileSync(join(ROOT, ".factory", "contract.json"), "utf8")) as {
    preview: { scenarios: { name: string; how: string; tasks?: number[] | string; from: string }[] };
  };
  const rows = contract.preview.scenarios.filter((s) => s.from === "specs/multi-machine/" && s.name.startsWith("機器："));

  it("名稱與順序照 tasks.md 的表", () => {
    expect(rows.map((r) => r.name)).toEqual([
      "機器：兩台都正常",
      "機器：輔機連不上",
      "機器：三台",
      "機器：三台、輔機 B 連不上",
      "機器：輔機讀取中",
      "機器：狀況檔讀不到",
      "機器：狀況過舊",
      "機器：輔機位子 0",
    ]);
  });

  it("每一條 how 的網址打得出多台，主機 4 筆", async () => {
    for (const r of rows) {
      const query = /\/\?([^#\s]*)#\//.exec(r.how)?.[1];
      const got = await get(`?${query}`);
      expect(got.machines.length, r.name).toBeGreaterThan(1);
      expect(got.machines[0]?.running, r.name).toBe(4);
    }
  });
});

describe("GET /api/machines：github 模式", () => {
  const dir = mkdtempSync(join(tmpdir(), "machines-route-"));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const put = (name: string, value: unknown) => {
    writeFileSync(join(dir, name), JSON.stringify(value));
    return join(dir, name);
  };
  const files = {
    configFile: put("factory.json", { dispatch: { parallel: 2, machines: [{ name: "zz-real", ssh: "zz-ssh", slots: 3 }] } }),
    statusFile: put("dispatch-machines.json", { asked: NOW, machines: [{ name: "zz-real", reachable: true }] }),
    runningFile: put("dispatch-running.json", {}),
  };
  const github = () => app({ source: "github", machineFiles: files });

  it("讀本機的三個檔案", async () => {
    expect(brief(await get("", github()))).toEqual([
      ["主機", "ok", 0, 3],
      ["輔機", "ok", 0, 3],
    ]);
  });

  it("不讀 seed-machines", async () => {
    expect(await get("?seed-machines=three", github())).toEqual(await get("", github()));
  });

  it("沒有注入檔案位置是單台", async () => {
    expect(await get("?seed-machines=two", app({}, false))).toEqual(EMPTY);
  });
});
