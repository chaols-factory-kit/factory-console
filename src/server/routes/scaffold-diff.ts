import type { Hono } from "hono";
import type { ScaffoldView } from "../../shared/scaffold-diff.ts";
import { cleanReason, parseUpgradeFile, readInstalledCommit, readUpgradeFile } from "../local/scaffold-upgrade.ts";
import { buildScaffoldView, type ViewInput } from "../scaffold/view.ts";
import { parseSeedScaffold, readSeedScaffold } from "../source/seed-scaffold.ts";
import type { ReadSource, UpgradeRequest } from "../source/types.ts";

// 「與腳手架差異」的資料。只有 GET，只讀。規則見 specs/scaffold-diff/design.md 6.1。

// GitHub 的升級任務記這麼久。
export const REQUESTS_TTL_MS = 10_000;

export interface ScaffoldFiles {
  // 派工寫的 .factory/dispatch-upgrade.json。
  upgradeFile: string;
  // .factory/manifest.json。
  manifestFile: string;
}

export interface ScaffoldRouteOptions {
  reader?: ReadSource | undefined;
  source: "github" | "seed";
  // seed 模式從這裡讀情境檔，不讀工廠的任何檔案。
  seedDir?: string | undefined;
  // github 模式由 main.ts 注入；沒給就當派工還沒查過。
  files?: ScaffoldFiles | undefined;
}

// 一次讀到的狀態與推出它的那一批升級任務。
export interface ScaffoldSnapshot {
  view: ScaffoldView;
  requests: readonly UpgradeRequest[];
}

export interface ScaffoldState {
  // seedName 只有 seed 模式讀。
  read(seedName?: string): Promise<ScaffoldSnapshot>;
  // 控制台剛送了升級事件，或送出前要重讀：記住的 GitHub 結果作廢。
  forget(): void;
}

export function registerScaffoldDiffRoutes(app: Hono, opts: ScaffoldRouteOptions): ScaffoldState {
  let held: { at: number; value: Promise<UpgradeRequest[]> } | undefined;

  function requests(): Promise<UpgradeRequest[]> {
    if (held && Date.now() - held.at < REQUESTS_TTL_MS) return held.value;
    const reader = opts.reader;
    const value = reader ? reader.listUpgradeRequests() : Promise.reject(new Error("沒有 GitHub 憑證"));
    const entry = { at: Date.now(), value };
    held = entry;
    // 失敗的不記。
    value.catch(() => {
      if (held === entry) held = undefined;
    });
    return value;
  }

  async function readRequests(): Promise<ViewInput["requests"]> {
    try {
      return { ok: true, list: await requests() };
    } catch (e) {
      return { ok: false, reason: cleanReason(e instanceof Error ? e.message : String(e)) };
    }
  }

  const snapshot = (input: ViewInput): ScaffoldSnapshot => ({
    view: buildScaffoldView(input),
    requests: input.requests.ok ? input.requests.list : [],
  });

  function readSeed(seedName: string | undefined): ScaffoldSnapshot {
    const seed = opts.seedDir === undefined ? undefined : readSeedScaffold(opts.seedDir, parseSeedScaffold(seedName));
    return snapshot({
      file: parseUpgradeFile(seed?.upgrade),
      installed: seed?.installed ?? null,
      requests: { ok: true, list: seed?.requests ?? [] },
    });
  }

  async function read(seedName?: string): Promise<ScaffoldSnapshot> {
    if (opts.source === "seed") return readSeed(seedName);
    // 沒給路徑：空字串讀不到任何檔，就是「派工還沒查過」。
    const file = readUpgradeFile(opts.files?.upgradeFile ?? "");
    const installed = opts.files ? readInstalledCommit(opts.files.manifestFile) : null;
    // 升級檔讀不出東西就用不到升級任務，不打 GitHub。
    const needed = file.diff.ok || file.job !== null;
    return snapshot({ file, installed, requests: needed ? await readRequests() : { ok: true, list: [] } });
  }

  app.get("/api/scaffold-diff", async (c) => {
    c.header("Cache-Control", "no-store");
    return c.json((await read(c.req.query("seed-scaffold"))).view);
  });

  return {
    read,
    forget() {
      held = undefined;
    },
  };
}
