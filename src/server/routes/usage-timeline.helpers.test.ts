import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { TimelineHelper, TimelineResponse } from "../../shared/model.ts";
import { timelineUrl } from "../../web/usage/timeline/api.ts";
import { createFsCache } from "../local/fs-cache.ts";
import { readMachineLog } from "../local/machine-log.ts";
import { usageDirs } from "../main.ts";
import { registerUsageTimelineRoutes, type TimelineDirs, type UsageTimelineRouteOptions } from "./usage-timeline.ts";

// 用量頁的輔機：路由回什麼（specs/machine-history design 第 6 節 Boundary 2）。

const NOW = Date.parse("2026-12-04T12:00:00Z");
const MIN = 60_000;
const HOUR = 60 * MIN;

const VALUES = [
  "helpers",
  "helpers-two",
  "helpers-ongoing",
  "helpers-clean",
  "helpers-many",
  "helpers-no-log",
  "helpers-fail",
] as const;

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "usage-timeline-helpers-"));
  mkdirSync(join(root, "traces"));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

function build(source: "github" | "seed", dirs: Partial<TimelineDirs>, extra: Partial<UsageTimelineRouteOptions> = {}) {
  const app = new Hono();
  registerUsageTimelineRoutes(app, {
    source,
    now: () => new Date(NOW).toISOString(),
    dirs: { traceDir: join(root, "traces"), ...dirs },
    cache: createFsCache(),
    readChanges: () => ({ state: "ok", changes: [] }),
    ...extra,
  });
  return app;
}

async function get(app: Hono, query = ""): Promise<{ text: string; body: TimelineResponse }> {
  const res = await app.request(`/api/usage/timeline${query}`);
  expect(res.status).toBe(200);
  const text = await res.text();
  return { text, body: JSON.parse(text) as TimelineResponse };
}

const jsonl = (rows: unknown[]): string => rows.map((r) => JSON.stringify(r)).join("\n") + "\n";

function files(machines: unknown[]): { configFile: string; machinesFile: string; roundsFile: string; localPath: string } {
  const configFile = join(root, "factory.json");
  const machinesFile = join(root, "dispatch-machines.jsonl");
  const roundsFile = join(root, "dispatch-rounds.jsonl");
  writeFileSync(configFile, JSON.stringify({ dispatch: { parallel: 4, machines } }));
  writeFileSync(
    machinesFile,
    jsonl([
      { at: new Date(NOW - 2 * MIN).toISOString(), name: "zz-a", reachable: true, cpu_percent: 30, memory_used: 1, memory_total: 4 },
      { at: new Date(NOW - MIN).toISOString(), name: "zz-a", reachable: false, reason: "zz-ssh timeout" },
    ]),
  );
  writeFileSync(
    roundsFile,
    jsonl([{ at: new Date(NOW - MIN).toISOString(), running: [], machine: { cpu: { busy: 0.5 }, memory: { used: 4, total: 8 } } }]),
  );
  return { configFile, machinesFile, roundsFile, localPath: "/x" };
}

const ONE = [{ name: "zz-a", ssh: "zz-ssh", slots: 4 }];

describe("GET /api/usage/timeline：輔機", () => {
  it("登記了輔機：回每一台的線與時段，主機照舊", async () => {
    const { body } = await get(build("github", files(ONE)));
    expect(body.machine.points).toHaveLength(1);
    expect(body.machine.helpers).toEqual([
      {
        key: "h0",
        label: "輔機",
        log: "ok",
        points: [
          { at: new Date(NOW - 2 * MIN).toISOString(), cpu: 30, mem: 25 },
          { at: new Date(NOW - MIN).toISOString(), cpu: null, mem: null },
        ],
        outages: [{ from: new Date(NOW - MIN).toISOString(), to: null, end: "ongoing" }],
        outage_count: 1,
      },
    ]);
  });

  it("切換時間範圍，輔機跟著換", async () => {
    const f = files(ONE);
    writeFileSync(f.machinesFile, jsonl([{ at: new Date(NOW - 48 * HOUR).toISOString(), name: "zz-a", reachable: true, cpu_percent: 5 }]));
    const app = build("github", f);
    expect((await get(app, "?range=24h")).body.machine.helpers?.[0]?.log).toBe("empty");
    expect((await get(app, "?range=7d")).body.machine.helpers?.[0]?.points).toHaveLength(1);
  });

  it("沒登記輔機：沒有 helpers 這個欄位，紀錄沒有被打開", async () => {
    for (const machines of [[], [{ name: "zz-a", slots: 4 }]]) {
      let opened = 0;
      const app = build("github", files(machines), {
        readMachines: (file) => {
          opened += 1;
          return readMachineLog(file);
        },
      });
      const { body } = await get(app);
      expect(body.machine).not.toHaveProperty("helpers");
      expect(opened).toBe(0);
    }
  });

  it("回應全文沒有登記的名稱與 ssh", async () => {
    const { text, body } = await get(build("github", files(ONE)));
    expect(body.machine.helpers).toHaveLength(1);
    expect(text).not.toContain("zz-");
    expect(text).not.toContain("ssh");
  });

  it("輔機的紀錄讀失敗或丟例外：主機照回，那一台是 failed", async () => {
    for (const readMachines of [
      () => ({ state: "failed" }) as const,
      () => {
        throw new Error("boom");
      },
    ]) {
      const { body } = await get(build("github", files(ONE), { readMachines }));
      expect(body.machine.points).toHaveLength(1);
      expect(body.machine.helpers?.[0]).toMatchObject({ log: "failed", points: [], outages: [] });
    }
  });

  it("主機的派工紀錄讀失敗：輔機照回", async () => {
    const app = build("github", files(ONE), {
      readDispatch: () => {
        throw new Error("boom");
      },
    });
    const { body } = await get(app);
    expect(body.sources.dispatch.state).toBe("failed");
    expect(body.machine.points).toEqual([]);
    expect(body.machine.helpers?.[0]).toMatchObject({ log: "ok", outage_count: 1 });
  });

  it("沒有紀錄檔：empty", async () => {
    const f = files(ONE);
    rmSync(f.machinesFile);
    const { body } = await get(build("github", f));
    expect(body.machine.helpers?.[0]).toMatchObject({ log: "empty", points: [], outages: [] });
  });

  it("github 模式不理 seed-timeline", async () => {
    const q = `?seed-timeline=${VALUES.join(",")}`;
    expect((await get(build("github", files([])), q)).body.machine).not.toHaveProperty("helpers");
    const { body } = await get(build("github", files(ONE)), "?seed-timeline=helpers-two");
    expect(body.machine.helpers).toHaveLength(1);
  });
});

// 真的 seed/：七個值各造得出它要的狀況。
describe("seed/timeline：輔機的情境", () => {
  const seedDir = join(__dirname, "..", "..", "..", "seed");
  const app = () =>
    build("seed", {
      traceDir: join(seedDir, "traces"),
      configFile: join(seedDir, "factory.json"),
      timelineDir: join(seedDir, "timeline"),
    });
  const of = async (value: string, range = "7d") => {
    const { text, body } = await get(app(), `?range=${range}&seed-timeline=${value}`);
    expect(text).not.toContain("zz-");
    return body;
  };
  const only = (body: TimelineResponse): TimelineHelper => {
    expect(body.machine.helpers).toHaveLength(1);
    return body.machine.helpers![0]!;
  };
  const measured = (h: TimelineHelper) => h.points.filter((p) => p !== null && p.cpu !== null && p.mem !== null);

  it("不帶參數：只有主機", async () => {
    expect((await of("")).machine).not.toHaveProperty("helpers");
    expect((await of("slow-is-not-here")).machine).not.toHaveProperty("helpers");
  });

  it("helpers：一台，兩次連不上，都恢復了；24 小時內就看得到", async () => {
    for (const range of ["24h", "7d", "all"]) {
      const h = only(await of("helpers", range));
      expect(h.log).toBe("ok");
      expect(h.outages.map((o) => o.end)).toEqual(["recovered", "recovered"]);
      expect(h.outage_count).toBe(2);
      expect(measured(h).length).toBeGreaterThan(20);
    }
    // 連不上的那一段線斷開。
    const h = only(await of("helpers", "24h"));
    expect(h.points.some((p) => p !== null && p.cpu === null)).toBe(true);
  });

  it("helpers-two：兩台，其中一次跨過主機停止詢問", async () => {
    const body = await of("helpers-two");
    expect(body.machine.helpers?.map((h) => [h.key, h.label, h.log])).toEqual([
      ["h0", "輔機 A", "ok"],
      ["h1", "輔機 B", "ok"],
    ]);
    const ends = body.machine.helpers!.flatMap((h) => h.outages.map((o) => o.end));
    expect(ends).toContain("unasked");
    expect(ends).toContain("recovered");
    for (const h of body.machine.helpers!) expect(h.outage_count).toBeGreaterThan(0);
  });

  it("helpers-ongoing：現在還連不上", async () => {
    const h = only(await of("helpers-ongoing"));
    expect(h.outages.at(-1)).toMatchObject({ end: "ongoing", to: null });
  });

  it("helpers-clean：有紀錄而沒有斷過", async () => {
    const h = only(await of("helpers-clean"));
    expect(h).toMatchObject({ log: "ok", outages: [], outage_count: 0 });
    expect(measured(h).length).toBeGreaterThan(20);
  });

  it("helpers-many：斷 30 次", async () => {
    const h = only(await of("helpers-many"));
    expect(h.outage_count).toBe(30);
    expect(h.outages).toHaveLength(30);
  });

  it("helpers-no-log：沒有紀錄；helpers-fail：讀取失敗", async () => {
    expect(only(await of("helpers-no-log"))).toMatchObject({ log: "empty", points: [], outages: [] });
    expect(only(await of("helpers-fail"))).toMatchObject({ log: "failed", points: [], outages: [] });
  });

  it("跟既有的值一起用：helpers,fail-dispatch 是主機讀失敗加一台輔機", async () => {
    const body = await of("helpers,fail-dispatch");
    expect(body.sources.dispatch.state).toBe("failed");
    expect(body.machine.points).toEqual([]);
    expect(only(body).outage_count).toBe(2);
  });

  it("前端放行七個值", () => {
    for (const v of VALUES) {
      expect(timelineUrl(`?seed-timeline=${v}`, "7d")).toBe(`/api/usage/timeline?range=7d&seed-timeline=${v}`);
    }
  });

  it("main.ts：github 模式指到 .factory/dispatch-machines.jsonl，seed 模式不給", () => {
    const repo = join(seedDir, "..");
    expect(usageDirs({ source: "github", local_path: "/x" }, repo).machinesFile).toBe("/x/.factory/dispatch-machines.jsonl");
    expect(usageDirs({ source: "seed", local_path: "/x" }, repo).machinesFile).toBeUndefined();
  });
});
