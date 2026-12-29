import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createApp } from "../app.ts";
import { createConditionalOctokit } from "../source/conditional.ts";
import { createGithubSource, type OctokitLike } from "../source/github.ts";
import { createSeedSource } from "../source/seed.ts";
import type { ReadSource } from "../source/types.ts";
import type { GateSettings } from "../../shared/model.ts";
import { readSettings } from "./read.ts";

const ROOT = join(import.meta.dirname, "..", "..", "..");
const SEED = join(ROOT, "seed");
const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64");
const seedText = (name: string) => readFileSync(join(SEED, "factory", name), "utf8");

const GATES_PATH = ".factory/gates.json";
const FACTORY_PATH = ".factory/factory.json";

// 假的 GitHub：回預設分支與兩個檔。帶 if-none-match 而且沒變時丟 304，跟真的一樣。
function fakeGithub(files: Record<string, { content: string; sha: string }>) {
  const log: { route: string; path?: string; ref?: unknown; full: boolean }[] = [];
  const octokit: OctokitLike = {
    async request(route, params = {}) {
      const path = typeof params.path === "string" ? params.path : undefined;
      const headers = (params.headers ?? {}) as Record<string, string>;
      const etag = (body: unknown) => `"${JSON.stringify(body).length}-${JSON.stringify(body).slice(-12)}"`;
      let data: unknown;
      if (route === "GET /repos/{owner}/{repo}") data = { default_branch: "main" };
      else if (route === "GET /repos/{owner}/{repo}/contents/{path}") {
        const f = path ? files[path] : undefined;
        if (!f) {
          log.push({ route, ...(path ? { path } : {}), ref: params.ref, full: true });
          throw Object.assign(new Error("Not Found"), { status: 404 });
        }
        data = { type: "file", path, sha: f.sha, content: b64(f.content), encoding: "base64" };
      } else throw new Error(`測試沒有預備 ${route}`);
      const tag = etag(data);
      if (headers["if-none-match"] === tag) {
        log.push({ route, ...(path ? { path } : {}), ref: params.ref, full: false });
        throw Object.assign(new Error("Not Modified"), { status: 304 });
      }
      log.push({ route, ...(path ? { path } : {}), ref: params.ref, full: true });
      return { data, headers: { etag: tag } };
    },
  };
  return { octokit, log };
}

const FILES = { [GATES_PATH]: { content: seedText("gates.json"), sha: "g1" }, [FACTORY_PATH]: { content: seedText("factory-preset.json"), sha: "f1" } };

describe("GitHub 來源讀預設分支的兩個檔", () => {
  it("讀預設分支（不是寫死的名字），回內容與 sha", async () => {
    const { octokit, log } = fakeGithub(FILES);
    const reader = createGithubSource({ octokit, owner: "o", repo: "r" });
    const f = await reader.readDefaultBranchFile!(FACTORY_PATH);
    expect(f).toEqual({ content: seedText("factory-preset.json"), sha: "f1" });
    expect(log.find((l) => l.path === FACTORY_PATH)?.ref).toBe("main");
  });

  it("讀不到丟例外，帶狀態碼", async () => {
    const { octokit } = fakeGithub({});
    const reader = createGithubSource({ octokit, owner: "o", repo: "r" });
    await expect(reader.readDefaultBranchFile!(FACTORY_PATH)).rejects.toThrow("Not Found");
  });

  it("目錄或不是檔案的回應丟例外", async () => {
    const octokit: OctokitLike = {
      async request(route) {
        return { data: route === "GET /repos/{owner}/{repo}" ? { default_branch: "main" } : [{ type: "file" }] };
      },
    };
    const reader = createGithubSource({ octokit, owner: "o", repo: "r" });
    await expect(reader.readDefaultBranchFile!(FACTORY_PATH)).rejects.toThrow();
  });
});

describe("請求預算：兩個檔沒變時是 0 次完整讀取", () => {
  // 每打開一次設定：預設分支一次、兩個檔各一次，全是條件式請求。上限寫死，超過就紅。
  const OPEN_BUDGET = 3;

  async function openTimes(octokit: OctokitLike, n: number) {
    const reader = createGithubSource({ octokit, owner: "o", repo: "r" });
    for (let i = 0; i < n; i++) await readSettings(reader);
  }

  it("第一次讀完整讀各一次，之後檔沒變，兩個檔各 0 次完整讀取", async () => {
    const { octokit, log } = fakeGithub(FILES);
    const conditional = createConditionalOctokit(octokit);
    await openTimes(conditional, 1);
    log.length = 0;
    await openTimes(conditional, 5);
    const fullFileReads = log.filter((l) => l.path !== undefined && l.full);
    expect(fullFileReads).toEqual([]);
    expect(log.length).toBeLessThanOrEqual(OPEN_BUDGET * 5);
    expect(log.filter((l) => l.path === GATES_PATH)).toHaveLength(5);
    expect(log.filter((l) => l.path === FACTORY_PATH)).toHaveLength(5);
  });

  it("檔改了就完整讀那一個檔，另一個仍是 0 次", async () => {
    const files = structuredClone(FILES);
    const { octokit, log } = fakeGithub(files);
    const conditional = createConditionalOctokit(octokit);
    await openTimes(conditional, 1);
    files[FACTORY_PATH] = { content: seedText("factory-custom.json"), sha: "f2" };
    log.length = 0;
    const reader = createGithubSource({ octokit: conditional, owner: "o", repo: "r" });
    const s = await readSettings(reader);
    expect(s.factory_sha).toBe("f2");
    expect(s.preset).toBe("custom");
    expect(log.filter((l) => l.path === FACTORY_PATH && l.full)).toHaveLength(1);
    expect(log.filter((l) => l.path === GATES_PATH && l.full)).toHaveLength(0);
  });

  it("違規對照：沒有請求層的條件式請求，每次都完整讀，會超過預算", async () => {
    const { octokit, log } = fakeGithub(FILES);
    await openTimes(octokit, 1);
    log.length = 0;
    await openTimes(octokit, 5);
    expect(log.filter((l) => l.path !== undefined && l.full).length).toBeGreaterThan(0);
  });
});

describe("readSettings", () => {
  it("來源讀不到檔：unreadable，原因帶狀態碼與原文，不開放儲存", async () => {
    const { octokit } = fakeGithub({ [GATES_PATH]: FILES[GATES_PATH] });
    const s = await readSettings(createGithubSource({ octokit, owner: "o", repo: "r" }));
    expect(s.status).toBe("unreadable");
    expect(s.error).toContain("404");
    expect(s.error).toContain("Not Found");
    expect(s.saveable).toBe(false);
  });

  it("沒有來源：unreadable，寫沒有憑證", async () => {
    const s = await readSettings(undefined);
    expect(s.status).toBe("unreadable");
    expect(s.error).toContain("沒有憑證");
  });

  it("來源不會讀設定：unreadable", async () => {
    const s = await readSettings({} as ReadSource);
    expect(s.status).toBe("unreadable");
  });
});

describe("seed 來源", () => {
  const reader = createSeedSource(SEED);

  it("回得出 GateSettings，預設是舊 autopilot 那一種", async () => {
    const s = await readSettings(reader);
    expect(s.status).toBe("ok");
    expect(s.legacy).not.toBeNull();
    expect(s.gates.length).toBeGreaterThan(0);
    expect(s.presets.length).toBeGreaterThan(0);
  });

  it("三種 factory.json 各自選得到", async () => {
    const legacy = await readSettings(reader, "legacy");
    const preset = await readSettings(reader, "preset");
    const custom = await readSettings(reader, "custom");
    expect(legacy.legacy).not.toBeNull();
    expect(preset.legacy).toBeNull();
    expect(preset.preset).not.toBe("custom");
    expect(custom.preset).toBe("custom");
    expect(new Set([legacy.factory_sha, preset.factory_sha, custom.factory_sha]).size).toBe(3);
  });

  it("沒有這一種：unreadable，不退回預設；路徑不能跳出 seed/factory/", async () => {
    for (const bad of ["nope", "../issues", "legacy/../../x", ""]) {
      const r = await readSettings(reader, bad);
      expect(r.status, bad).toBe("unreadable");
    }
  });
});

describe("GET /api/settings", () => {
  const PORT = 4870;
  const get = (app: ReturnType<typeof createApp>, path: string) => app.request(path, { headers: { Host: `127.0.0.1:${PORT}` } });
  const make = (source: "github" | "seed", reader?: ReadSource) =>
    createApp({ port: PORT, repo: "a/b", source, hasCredential: () => true, webRoot: "/nonexistent", ...(reader ? { reader } : {}) });

  it("seed 模式回 GateSettings", async () => {
    const res = await get(make("seed", createSeedSource(SEED)), "/api/settings");
    expect(res.status).toBe(200);
    const body = (await res.json()) as GateSettings;
    expect(body.status).toBe("ok");
    expect(body.gates.length).toBeGreaterThan(0);
  });

  it("seed 模式用 ?seed-factory= 選哪一種 factory.json", async () => {
    const app = make("seed", createSeedSource(SEED));
    const custom = (await (await get(app, "/api/settings?seed-factory=custom")).json()) as GateSettings;
    expect(custom.preset).toBe("custom");
    const unknown = (await (await get(app, "/api/settings?seed-factory=nope")).json()) as GateSettings;
    expect(unknown.status).toBe("unreadable");
  });

  it("seed 的兩種登記了輔機的 factory.json：一台輔機，位子 4 與 0，回應沒有機器名稱", async () => {
    const app = make("seed", createSeedSource(SEED));
    for (const [variant, slots] of [["helpers", 4], ["helpers-parked", 0]] as const) {
      const raw = await (await get(app, `/api/settings?seed-factory=${variant}`)).text();
      const body = JSON.parse(raw) as GateSettings;
      expect(body.status).toBe("ok");
      expect(body.parallel).toBe(4);
      expect(body.helpers).toEqual([{ label: "輔機", slots }]);
      expect(raw).not.toContain("zz-");
    }
  });

  it("github 模式不看 ?seed-factory=", async () => {
    let seenVariant: string | undefined = "unset";
    const reader = {
      readDefaultBranchFile: async (path: string, variant?: string) => {
        seenVariant = variant;
        return path === GATES_PATH ? { content: seedText("gates.json"), sha: "g" } : { content: seedText("factory-custom.json"), sha: "f" };
      },
    } as unknown as ReadSource;
    const res = await get(make("github", reader), "/api/settings?seed-factory=legacy");
    expect(((await res.json()) as GateSettings).preset).toBe("custom");
    expect(seenVariant).toBeUndefined();
  });

  it("沒有 reader：200，unreadable，寫沒有憑證", async () => {
    const res = await get(make("github"), "/api/settings");
    expect(res.status).toBe(200);
    const body = (await res.json()) as GateSettings;
    expect(body.status).toBe("unreadable");
    expect(body.error).toContain("沒有憑證");
  });

  it("每一次請求都重讀，不在路由快取", async () => {
    let n = 0;
    const reader = {
      readDefaultBranchFile: async (path: string) => {
        n++;
        return path === GATES_PATH ? { content: seedText("gates.json"), sha: "g" } : { content: seedText("factory-preset.json"), sha: "f" };
      },
    } as unknown as ReadSource;
    const app = make("github", reader);
    await get(app, "/api/settings");
    await get(app, "/api/settings");
    expect(n).toBe(4);
  });
});
