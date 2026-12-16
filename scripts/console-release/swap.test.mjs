import { afterEach, describe, expect, it } from "vitest";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readlinkSync, realpathSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { linkVersion, prune, swapBack, swapTo, waitHealthy } from "./swap.mjs";

const dirs = [];
afterEach(() => {
  while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true });
});

function mkRoot(versions, { current, previous } = {}) {
  const d = mkdtempSync(join(tmpdir(), "swap-"));
  dirs.push(d);
  const root = realpathSync(d);
  for (const v of versions) mkdirSync(join(root, "releases", v), { recursive: true });
  if (current) symlinkSync(join("releases", current), join(root, "current"));
  if (previous) symlinkSync(join("releases", previous), join(root, "previous"));
  return root;
}

const noSleep = async () => {};

describe("swapTo", () => {
  it("health 回 ok：current 在新版、previous 在舊版、releases 只剩這兩個", async () => {
    const root = mkRoot(["1.0.0", "1.1.0", "1.2.0"], { current: "1.1.0", previous: "1.0.0" });
    mkdirSync(join(root, "releases", "1.3.0"));
    let restarts = 0;
    const r = await swapTo({
      root,
      version: "1.3.0",
      port: 4880,
      restart: () => restarts++,
      health: async () => "ok",
      sleep: noSleep,
    });
    expect(r.ok).toBe(true);
    expect(linkVersion(root, "current")).toBe("1.3.0");
    expect(linkVersion(root, "previous")).toBe("1.1.0");
    expect(readdirSync(join(root, "releases")).sort()).toEqual(["1.1.0", "1.3.0"]);
    expect(restarts).toBe(1);
  });

  it("health 一直失敗：current 回舊版、previous 還原、health 不超過 30 次、任何時刻 current 都存在", async () => {
    const root = mkRoot(["1.0.0", "1.1.0", "1.2.0"], { current: "1.1.0", previous: "1.0.0" });
    let calls = 0;
    let restarts = 0;
    let missing = false;
    const check = () => {
      if (!existsSync(join(root, "current"))) missing = true;
    };
    const r = await swapTo({
      root,
      version: "1.2.0",
      port: 4880,
      restart: () => {
        restarts++;
        check();
      },
      health: async () => {
        calls++;
        check();
        throw new Error("down");
      },
      sleep: noSleep,
    });
    expect(r.ok).toBe(false);
    expect(linkVersion(root, "current")).toBe("1.1.0");
    expect(linkVersion(root, "previous")).toBe("1.0.0");
    expect(calls).toBeLessThanOrEqual(30);
    expect(calls).toBe(30);
    expect(restarts).toBe(2);
    expect(missing).toBe(false);
  });

  it("health 回的不是 ok 也算失敗", async () => {
    expect(await waitHealthy({ port: 1, health: async () => "no", sleep: noSleep, max: 3 })).toBe(false);
  });

  it("第一次更新（沒有 previous）失敗後，previous 也跟著沒有", async () => {
    const root = mkRoot(["1.0.0", "1.1.0"], { current: "1.0.0" });
    await swapTo({ root, version: "1.1.0", port: 1, restart() {}, health: async () => "x", sleep: noSleep });
    expect(linkVersion(root, "previous")).toBe(null);
    expect(linkVersion(root, "current")).toBe("1.0.0");
  });

  it("中途 health 才回 ok：算成功", async () => {
    const root = mkRoot(["1.0.0", "1.1.0"], { current: "1.0.0" });
    let n = 0;
    const r = await swapTo({
      root,
      version: "1.1.0",
      port: 1,
      restart() {},
      health: async () => (++n < 5 ? "" : "ok"),
      sleep: noSleep,
    });
    expect(r.ok).toBe(true);
    expect(n).toBe(5);
  });
});

describe("swapBack", () => {
  it("沒有 previous：回 null，沒有任何寫入", () => {
    const root = mkRoot(["1.0.0"], { current: "1.0.0" });
    let restarts = 0;
    expect(swapBack({ root, restart: () => restarts++ })).toBe(null);
    expect(restarts).toBe(0);
    expect(readlinkSync(join(root, "current"))).toBe(join("releases", "1.0.0"));
  });

  it("有 previous：互換並重起；再退一次回到原版本", () => {
    const root = mkRoot(["1.0.0", "1.1.0"], { current: "1.1.0", previous: "1.0.0" });
    let restarts = 0;
    expect(swapBack({ root, restart: () => restarts++ })).toEqual({ from: "1.1.0", to: "1.0.0" });
    expect(linkVersion(root, "current")).toBe("1.0.0");
    expect(linkVersion(root, "previous")).toBe("1.1.0");
    swapBack({ root, restart: () => restarts++ });
    expect(linkVersion(root, "current")).toBe("1.1.0");
    expect(restarts).toBe(2);
  });
});

describe("prune", () => {
  it("只留 current 與 previous 指到的", () => {
    const root = mkRoot(["1.0.0", "1.1.0", "1.2.0"], { current: "1.2.0", previous: "1.1.0" });
    expect(prune(root)).toEqual(["1.0.0"]);
    expect(readdirSync(join(root, "releases")).sort()).toEqual(["1.1.0", "1.2.0"]);
  });
});
