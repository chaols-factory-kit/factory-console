import type { Hono } from "hono";
import { SEED_PAGE_OPENS_VALUES, type PageOpensResponse } from "../../shared/page-opens.ts";
import type { Source } from "../config.ts";
import { readJsonCached } from "../local/fs-cache.ts";
import { readPageOpens } from "../local/page-opens.ts";

// 過去 7 天每一種頁被打開幾次。只有 GET，只讀本機檔案，不打 GitHub。
// 回應只有數字、時間與固定的頁種類。見 specs/page-opens/design.md 6.2。

export interface UsagePageOpensRouteOptions {
  source: Source;
  now: () => string;
  // 本機的日誌。github 模式才給。
  logFile?: string;
  // seed/page-opens.json。seed 模式才給。
  seedFile?: string;
}

const FAIL: PageOpensResponse = { ok: false };

export function registerUsagePageOpensRoutes(app: Hono, opts: UsagePageOpensRouteOptions): void {
  function seedBody(want: string | undefined): PageOpensResponse {
    if (opts.seedFile === undefined) return FAIL;
    const name = (SEED_PAGE_OPENS_VALUES as readonly string[]).includes(want ?? "") ? (want as string) : "default";
    const doc = readJsonCached<Record<string, PageOpensResponse> | null>(opts.seedFile);
    return (doc?.[name] as PageOpensResponse | undefined) ?? FAIL;
  }

  function githubBody(): PageOpensResponse {
    if (opts.logFile === undefined) return FAIL;
    const parsed = Date.parse(opts.now());
    return readPageOpens(opts.logFile, Number.isNaN(parsed) ? Date.now() : parsed);
  }

  app.get("/api/usage/page-opens", (c) => {
    c.header("Cache-Control", "no-store");
    try {
      return c.json(opts.source === "seed" ? seedBody(c.req.query("seed-page-opens")) : githubBody());
    } catch {
      return c.json(FAIL);
    }
  });
}
