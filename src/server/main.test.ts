import { describe, expect, it } from "vitest";
import { createServer } from "node:net";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { startServer, buildReader, createLineContext, planLan, startupLines, BIND_HOSTNAME, DEFAULT_PORT } from "./main.ts";
import { createPairing } from "./pairing.ts";
import type { OctokitLike } from "./source/github.ts";
import { createMergedStore, mergedPath } from "./source/merged-store.ts";
import type { MergedStore } from "./source/types.ts";

describe("main", () => {
  it("local_path 指到沒有 dispatch.py 的目錄，啟動失敗", () => {
    const dir = mkdtempSync(join(tmpdir(), "no-dispatch-main-"));
    expect(() => createLineContext({ source: "github", local_path: dir }, dir)).toThrow(/dispatch\.py/);
  });

  it("local_path 對的時候讀得出派工表；seed 模式的派工紀錄讀 seed/", () => {
    const root = resolve(import.meta.dirname, "..", "..");
    const ctx = createLineContext({ source: "seed", local_path: root }, root);
    expect(ctx.table.statusLabels.has("fac-ready")).toBe(true);
    expect(ctx.dispatchRecords()[103]?.phase).toBe("requirements-generated");
  });

  it("帳號給函式：LineContext.account 每次讀都拿現在的值", () => {
    const root = resolve(import.meta.dirname, "..", "..");
    let current: string | null = null;
    const ctx = createLineContext({ source: "seed", local_path: root }, root, () => current);
    expect(ctx.account).toBeNull();
    current = "owner-1";
    expect(ctx.account).toBe("owner-1");
  });

  describe("動作紀錄索引", () => {
    function traceDoc(task: number, spanId: string) {
      const a = (key: string, value: object) => ({ key, value });
      return JSON.stringify({
        resourceSpans: [{ scopeSpans: [{ spans: [{
          spanId, startTimeUnixNano: "1767225600000000000",
          attributes: [
            a("fac.task", { intValue: String(task) }),
            a("fac.skill", { stringValue: "fac-implement" }),
            a("fac.result", { stringValue: "success" }),
          ],
        }] }] }],
      });
    }

    function fixture(): string {
      const real = resolve(import.meta.dirname, "..", "..");
      const dir = mkdtempSync(join(tmpdir(), "line-ctx-"));
      mkdirSync(join(dir, ".factory", "traces"), { recursive: true });
      mkdirSync(join(dir, "seed", "traces"), { recursive: true });
      copyFileSync(join(real, ".factory", "dispatch.py"), join(dir, ".factory", "dispatch.py"));
      return dir;
    }

    it("github 模式讀 <local_path>/.factory/traces，不讀 seed/traces", () => {
      const dir = fixture();
      writeFileSync(join(dir, ".factory", "traces", "a.json"), traceDoc(7, "g1"));
      writeFileSync(join(dir, "seed", "traces", "b.json"), traceDoc(7, "s1"));
      const ctx = createLineContext({ source: "github", local_path: dir }, dir);
      expect(ctx.traces().get(7, "實作").map((r) => r.id)).toEqual(["g1"]);
    });

    it("seed 模式讀 <root>/seed/traces，看不到 .factory/traces 的檔案", () => {
      const dir = fixture();
      writeFileSync(join(dir, ".factory", "traces", "a.json"), traceDoc(7, "g1"));
      writeFileSync(join(dir, "seed", "traces", "b.json"), traceDoc(8, "s1"));
      const ctx = createLineContext({ source: "seed", local_path: dir }, dir);
      const index = ctx.traces();
      expect(index.get(7, "實作")).toEqual([]);
      expect(index.get(8, "實作").map((r) => r.id)).toEqual(["s1"]);
    });

    it("每次呼叫重讀，改了檔案第二次反映改動", () => {
      const dir = fixture();
      const file = join(dir, ".factory", "traces", "a.json");
      writeFileSync(file, traceDoc(7, "g1"));
      const ctx = createLineContext({ source: "github", local_path: dir }, dir);
      expect(ctx.traces().get(7, "實作").map((r) => r.id)).toEqual(["g1"]);
      writeFileSync(file, traceDoc(7, "g2"));
      expect(ctx.traces().get(7, "實作").map((r) => r.id)).toEqual(["g2"]);
      rmSync(file);
      expect(ctx.traces().get(7, "實作")).toEqual([]);
    });
  });

  it("綁的位址寫死 127.0.0.1，預設埠 4870", () => {
    expect(BIND_HOSTNAME).toBe("127.0.0.1");
    expect(DEFAULT_PORT).toBe(4870);
  });

  it("綁不上時 reject，不退回別的埠", async () => {
    const blocker = createServer();
    await new Promise<void>((r) => blocker.listen(0, "127.0.0.1", r));
    const port = (blocker.address() as { port: number }).port;
    await expect(
      startServer({ port, repo: "a/b", source: "seed", hasCredential: () => false, webRoot: "/x" }),
    ).rejects.toThrow();
    blocker.close();
  });

  it("綁上時只聽 127.0.0.1", async () => {
    const s = await startServer({ port: 0, repo: "a/b", source: "seed", hasCredential: () => false, webRoot: "/x" });
    expect(s.address.address).toBe("127.0.0.1");
    expect(s.addresses.map((a) => a.address)).toEqual(["127.0.0.1"]);
    s.close();
  });

  it("區網模式開著：多一個綁定位址，不是 0.0.0.0", async () => {
    const pairing = createPairing({ print: () => {} });
    const s = await startServer({
      port: 0, repo: "a/b", source: "seed", hasCredential: () => false, webRoot: "/x",
      lan: { address: "127.0.0.2", pairing },
    });
    expect(s.addresses.map((a) => a.address)).toEqual(["127.0.0.1", "127.0.0.2"]);
    expect(s.addresses.map((a) => a.address)).not.toContain("0.0.0.0");
    s.close();
  });
});

describe("buildReader 的已合併分支存放", () => {
  const COMPARE = "GET /repos/{owner}/{repo}/compare/{basehead}";

  // 兩條 spec 分支，都已合併。
  function fakeOctokit() {
    const routes: string[] = [];
    const octokit: OctokitLike = {
      request: async (route) => {
        routes.push(route);
        if (route === "GET /repos/{owner}/{repo}") return { data: { default_branch: "main" } };
        if (route === "GET /repos/{owner}/{repo}/git/trees/{tree_sha}") return { data: { truncated: false, tree: [] } };
        if (route === COMPARE) return { data: { ahead_by: 0 } };
        if (route === "POST /graphql") {
          const nodes = [1, 2].map((n) => ({ name: String(n), target: { oid: `H${n}` } }));
          const refs = { nodes, pageInfo: { hasNextPage: false, endCursor: null } };
          return { data: { data: { repository: { defaultBranchRef: { target: { oid: "M1" } }, refs } } } };
        }
        throw Object.assign(new Error(`沒有假的 ${route}`), { status: 404 });
      },
    };
    return { octokit, compares: () => routes.filter((r) => r === COMPARE).length, routes };
  }

  const reader = (source: "github" | "seed", octokit: OctokitLike, mergedStore: MergedStore) =>
    buildReader({
      source,
      seedDir: resolve(import.meta.dirname, "..", "..", "seed"),
      seedDelayMs: 0,
      octokit,
      owner: "o",
      repo: "r",
      now: () => 0,
      mergedStore,
    }).reader!;

  it("github 模式：第二個 reader 讀回磁碟上的存放，已合併的分支不再 compare", async () => {
    const file = mergedPath(mkdtempSync(join(tmpdir(), "merged-wiring-")), "o", "r");

    const first = fakeOctokit();
    await reader("github", first.octokit, createMergedStore({ file, repo: "o/r" })).listSpecFiles();
    expect(first.compares()).toBe(2);

    const second = fakeOctokit();
    await reader("github", second.octokit, createMergedStore({ file, repo: "o/r" })).listSpecFiles();
    expect(second.routes).toContain("POST /graphql");
    expect(second.compares()).toBe(0);
  });

  it("seed 模式：給了存放，load 與 save 都沒有被叫", async () => {
    const called: string[] = [];
    const store: MergedStore = {
      load: async () => {
        called.push("load");
        return [];
      },
      save: async () => {
        called.push("save");
      },
    };
    const files = await reader("seed", fakeOctokit().octokit, store).listSpecFiles();
    expect(files.length).toBeGreaterThan(0);
    expect(called).toEqual([]);
  });
});

describe("planLan", () => {
  const priv = { eth0: [{ address: "192.168.1.9", family: "IPv4", internal: false }] } as never;
  const none = { eth0: [{ address: "8.8.8.8", family: "IPv4", internal: false }] } as never;

  it("沒開：沒有區網", () => {
    expect(planLan({ lan: false, interfaces: priv, print: () => {} })).toBeUndefined();
  });
  it("開著且有私有位址：回位址與配對", () => {
    const out: string[] = [];
    const lan = planLan({ lan: true, interfaces: priv, print: (s) => out.push(s) })!;
    expect(lan.address).toBe("192.168.1.9");
    expect(out.join("\n")).toContain(lan.pairing!.currentCode()!);
  });
  it("pairing 為真：照舊建配對", () => {
    const lan = planLan({ lan: true, pairing: true, interfaces: priv, print: () => {} })!;
    expect(lan.pairing).toBeDefined();
  });
  it("pairing 為假：沒有 pairing，print 一次都沒被叫", () => {
    const out: string[] = [];
    const lan = planLan({ lan: true, pairing: false, interfaces: priv, print: (s) => out.push(s) })!;
    expect(lan.address).toBe("192.168.1.9");
    expect(lan.pairing).toBeUndefined();
    expect("pairing" in lan).toBe(false);
    expect(out).toEqual([]);
  });
  it("pairing 為假但 lan 沒開：沒有區網", () => {
    expect(planLan({ lan: false, pairing: false, interfaces: priv, print: () => {} })).toBeUndefined();
  });
  it("開著但沒有私有位址：啟動失敗，訊息有原因", () => {
    expect(() => planLan({ lan: true, interfaces: none, print: () => {} })).toThrow(/私有網段/);
  });
});

describe("啟動畫面", () => {
  it("區網模式開著多印「區網模式已開」、區網網址", () => {
    const lines = startupLines({
      local: "http://127.0.0.1:4870", repo: "a/b", source: "github", lan: { url: "http://192.168.1.9:4870" },
    });
    expect(lines.join("\n")).toContain("區網模式已開");
    expect(lines.join("\n")).toContain("http://192.168.1.9:4870");
  });
  const NOTICE = "區網模式沒有配對：同一個區網上的任何裝置都能在關卡上操作，用的是你的 GitHub 權限";
  const o = { local: "http://127.0.0.1:4870", repo: "a/b", source: "github" };
  it("不要配對：提醒是最後一行，在區網網址那一行之後", () => {
    const lines = startupLines({ ...o, lan: { url: "http://192.168.1.9:4870", pairing: false } });
    expect(lines.at(-1)).toBe(NOTICE);
    expect(lines.findIndex((l) => l.includes("http://192.168.1.9:4870"))).toBe(lines.length - 2);
  });
  it("要配對：輸出與以前逐字相同，沒有提醒", () => {
    const expected = [
      "控制台在 http://127.0.0.1:4870，看 a/b（github）",
      "區網模式已開，區網網址 http://192.168.1.9:4870",
    ];
    expect(startupLines({ ...o, lan: { url: "http://192.168.1.9:4870", pairing: true } })).toEqual(expected);
    expect(startupLines({ ...o, lan: { url: "http://192.168.1.9:4870" } })).toEqual(expected);
  });
  it("lan 沒給：不印提醒", () => {
    expect(startupLines(o).join("\n")).not.toContain("沒有配對");
  });
  it("關著不印", () => {
    const lines = startupLines({ local: "http://127.0.0.1:4870", repo: "a/b", source: "github" });
    expect(lines.join("\n")).not.toContain("區網");
  });
});
