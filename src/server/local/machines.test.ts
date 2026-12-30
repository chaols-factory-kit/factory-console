import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { readMachines, type MachineFiles } from "./machines.ts";

// GET /api/machines 的讀法（specs/multi-machine design 第 6 節 Boundary 1）。

const NOW = Date.parse("2026-12-04T12:00:00Z");
const ASKED = "2026-12-04T11:59:30Z";

const dirs: string[] = [];
afterEach(() => {
  while (dirs.length > 0) rmSync(dirs.pop() as string, { recursive: true, force: true });
});

const helper = (name: string, slots: unknown = 4) => ({ name, ssh: `zz-ssh-${name}`, slots });
const factory = (machines: unknown = [helper("zz-alpha")], parallel: unknown = 4) => ({ dispatch: { parallel, machines } });
const row = (name: string, over: Record<string, unknown> = {}) => ({
  name,
  slots: 9,
  reachable: true,
  usable: false,
  reason: `zz-reason ${name}`,
  last_seen: ASKED,
  cpu_percent: 39,
  memory_total: 16_000_000_000,
  memory_used: 4_960_000_000,
  image: { "fac.recipe": "zz-image" },
  workers: [{ name: "zz-container" }],
  ...over,
});
const status = (machines: unknown[] = [row("zz-alpha")], asked: unknown = ASKED) => ({ asked, machines });
const run = (over: Record<string, unknown> = {}) => ({ skill: "fac-implement", started: "2026-12-04T11:59:00Z", ...over });
const running = {
  "1": run(),
  "2": run({ machine: "zz-alpha", remote_id: "zz-remote" }),
  "3": run({ machine: "main" }),
  "4": run({ machine: "zz-gone" }),
  monitor: run({ skill: "fac-monitor", machine: "zz-alpha" }),
};

// 值是 undefined 就不寫那個檔案；字串原樣寫（造壞檔）。
function files(o: { factory?: unknown; status?: unknown; running?: unknown }): MachineFiles {
  const dir = mkdtempSync(join(tmpdir(), "machines-"));
  dirs.push(dir);
  const put = (name: string, value: unknown): string => {
    const path = join(dir, name);
    if (value !== undefined) writeFileSync(path, typeof value === "string" ? value : JSON.stringify(value));
    return path;
  };
  return {
    configFile: put("factory.json", o.factory),
    statusFile: put("dispatch-machines.json", o.status),
    runningFile: put("dispatch-running.json", o.running),
  };
}
const read = (o: Parameters<typeof files>[0]) => readMachines({ files: files(o), nowMs: NOW });
const both = (s: unknown, over: Parameters<typeof files>[0] = {}) => read({ factory: factory(), status: s, running, ...over });
const h0 = (s: unknown) => both(s).machines[1];

describe("readMachines：有輔機", () => {
  it("主機在最前面，位子是總數（parallel 加固定的 1），CPU 與記憶體是 null", () => {
    expect(both(status()).machines[0]).toEqual({
      key: "main",
      label: "主機",
      state: "ok",
      slots: 5,
      running: 3,
      last_seen: null,
      stale: false,
      cpu: null,
      memory: null,
    });
  });

  it("輔機的位子看 factory.json，不看狀況檔", () => {
    expect(h0(status())).toEqual({
      key: "h0",
      label: "輔機",
      state: "ok",
      slots: 4,
      running: 1,
      last_seen: null,
      stale: false,
      cpu: 39,
      memory: 31,
    });
  });

  it("tasks 只列在輔機跑的，machine 是 key 不是名稱", () => {
    expect(both(status()).tasks).toEqual([{ task: 2, machine: "h0" }]);
  });

  it("兩台以上照登記順序給 key 與 label", () => {
    const r = read({
      factory: factory([helper("zz-alpha"), helper("zz-beta", 2)]),
      status: status([row("zz-beta"), row("zz-alpha")]),
      running,
    });
    expect(r.machines.map((m) => [m.key, m.label, m.slots])).toEqual([
      ["main", "主機", 5],
      ["h0", "輔機 A", 4],
      ["h1", "輔機 B", 2],
    ]);
  });

  it("parallel 不是正整數，主機位子是 null", () => {
    for (const parallel of [undefined, 0, -1, 1.5, "4"]) {
      const r = read({ factory: { dispatch: { parallel, machines: [helper("zz-alpha")] } }, status: status(), running });
      expect(r.machines[0]?.slots).toBeNull();
    }
  });

  it("位子 0 照樣列出", () => {
    expect(read({ factory: factory([helper("zz-alpha", 0)]), status: status(), running }).machines[1]?.slots).toBe(0);
  });
});

describe("readMachines：輔機的 state", () => {
  it("狀況檔不存在是 loading", () => {
    expect(h0(undefined)).toMatchObject({ state: "loading", stale: false, cpu: null, memory: null });
  });

  it("不是 JSON 是 unreadable", () => {
    expect(h0("{ 壞掉")?.state).toBe("unreadable");
  });

  it("machines 不是陣列是 unreadable", () => {
    for (const bad of [{ asked: ASKED }, { asked: ASKED, machines: {} }, [], null, "5"]) {
      expect(h0(JSON.stringify(bad))?.state).toBe("unreadable");
    }
  });

  it("沒有這一台的那一列是 loading", () => {
    expect(h0(status([row("main"), null, 3]))?.state).toBe("loading");
  });

  it("reachable 不是布林是 unreadable", () => {
    expect(h0(status([row("zz-alpha", { reachable: "yes" })]))?.state).toBe("unreadable");
  });

  it("reachable 是 false 是 lost，帶最後看到的時間", () => {
    expect(h0(status([row("zz-alpha", { reachable: false, last_seen: "2026-12-03T20:15:00Z" })]))).toMatchObject({
      state: "lost",
      last_seen: "2026-12-03T20:15:00.000Z",
    });
  });

  it("從來沒連到過，last_seen 是 null", () => {
    for (const last_seen of [null, undefined, "zz-alpha 不是時間"]) {
      expect(h0(status([row("zz-alpha", { reachable: false, last_seen })]))?.last_seen).toBeNull();
    }
  });
});

describe("readMachines：欄位", () => {
  it("asked 晚超過 5 分鐘是 stale", () => {
    expect(h0(status(undefined, "2026-12-04T11:55:00Z"))?.stale).toBe(false);
    expect(h0(status(undefined, "2026-12-04T11:54:59Z"))?.stale).toBe(true);
  });

  it("asked 讀不懂也算 stale", () => {
    for (const asked of ["昨天", 5, null]) expect(h0(status(undefined, asked))?.stale).toBe(true);
  });

  it("CPU 不是 0 到 100 的數字是 null", () => {
    for (const cpu_percent of [-1, 101, "39", null, undefined]) {
      expect(h0(status([row("zz-alpha", { cpu_percent })]))?.cpu).toBeNull();
    }
  });

  it("記憶體缺欄位、總量不大於 0、超過總量是 null", () => {
    const cases = [
      { memory_used: undefined },
      { memory_total: undefined },
      { memory_total: 0 },
      { memory_used: -1 },
      { memory_used: 17_000_000_000 },
    ];
    for (const c of cases) expect(h0(status([row("zz-alpha", c)]))?.memory).toBeNull();
  });

  it("派工紀錄讀不到，running 是 null、tasks 是空的", () => {
    const r = both(status(), { running: "{ 壞掉" });
    expect(r.machines.map((m) => m.running)).toEqual([null, null]);
    expect(r.tasks).toEqual([]);
  });

  it("派工紀錄不存在是沒有人在跑", () => {
    const r = both(status(), { running: undefined });
    expect(r.machines.map((m) => m.running)).toEqual([0, 0]);
  });

  it("只數看得到的任務", () => {
    const r = readMachines({ files: files({ factory: factory(), status: status(), running }), nowMs: NOW, visible: new Set([1]) });
    expect(r.machines.map((m) => m.running)).toEqual([1, 0]);
    expect(r.tasks).toEqual([]);
  });
});

describe("readMachines：當成單台", () => {
  const EMPTY = { machines: [], tasks: [] };

  it("沒有登記輔機", () => {
    for (const f of [{ dispatch: { parallel: 4 } }, factory([]), factory(null), { monitor: {} }, []]) {
      expect(read({ factory: f, status: status(), running })).toEqual(EMPTY);
    }
  });

  it("factory.json 讀不到", () => {
    expect(read({ status: status(), running })).toEqual(EMPTY);
    expect(read({ factory: "{ 壞掉", status: status(), running })).toEqual(EMPTY);
  });

  it("dispatch.machines 寫錯", () => {
    const wrong: unknown[] = [
      "zz-alpha",
      { "zz-alpha": helper("zz-alpha") },
      [null],
      [helper("main")],
      [helper("zz-alpha"), helper("zz-alpha")],
      [{ ssh: "zz-ssh", slots: 4 }],
      [helper("  ")],
      [{ name: "zz-alpha", slots: 4 }],
      [{ name: "zz-alpha", ssh: "-oProxyCommand", slots: 4 }],
      [{ name: "zz-alpha", ssh: "a b", slots: 4 }],
      [helper("zz-alpha", -1)],
      [helper("zz-alpha", 33)],
      [helper("zz-alpha", 1.5)],
      [helper("zz-alpha", "4")],
      [helper("zz-alpha", true)],
      [helper("zz-alpha"), helper("zz-beta", 99)],
    ];
    for (const machines of wrong) expect(read({ factory: factory(machines), status: status(), running })).toEqual(EMPTY);
  });
});

describe("readMachines：壞檔與缺欄位不丟錯", () => {
  const bad = [undefined, "{ 壞掉", "null", "[]", "{}", "5"];

  it("三個檔案任一個不存在、不是 JSON、缺欄位都不丟錯", () => {
    for (const value of bad) {
      expect(() => read({ factory: value, status: status(), running })).not.toThrow();
      expect(() => read({ factory: factory(), status: value, running })).not.toThrow();
      expect(() => read({ factory: factory(), status: status(), running: value })).not.toThrow();
    }
    expect(() => both(status([{ name: "zz-alpha" }]), { running: { "1": {}, "2": null } })).not.toThrow();
  });
});

describe("readMachines：不外流", () => {
  it("回應裡沒有機器名稱、ssh、reason、映像、容器名稱", () => {
    for (const reachable of [true, false]) {
      const text = JSON.stringify(both(status([row("zz-alpha", { reachable })])));
      expect(text).not.toContain("zz-");
      expect(text).not.toContain("ssh");
      expect(text).not.toContain("reason");
    }
  });
});
