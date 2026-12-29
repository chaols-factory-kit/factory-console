import type { Hono } from "hono";
import type { FactoryLogResponse, LedgerEntry } from "../../shared/factory-log.ts";
import type { Source } from "../config.ts";
import { readTextCached } from "../local/fs-cache.ts";
import { ledgerEntries } from "../local/ledger-entries.ts";

// 工廠帳本整理成清單。只有 GET，只讀。規則見 specs/outer-loop-log/design.md 6.1「路由」。

export interface FactoryLogRouteOptions {
  source: Source;
  repo: string; // 來源連結指到哪一個 repo
  // 帳本的路徑。由 main.ts 注入；沒給就是找不到。
  file?: string;
}

const NOT_FOUND: FactoryLogResponse = { ok: false, reason: "找不到 docs/factory-log.md" };

export function registerFactoryLogRoutes(app: Hono, opts: FactoryLogRouteOptions): void {
  // 內文沒變不重算。
  let last: { text: string; entries: LedgerEntry[] } | null = null;

  function read(): FactoryLogResponse {
    if (opts.file === undefined) return NOT_FOUND;
    let text: string;
    try {
      text = readTextCached(opts.file);
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code;
      // 原始訊息帶本機的完整路徑，只回代號。
      return code === "ENOENT" ? NOT_FOUND : { ok: false, reason: `讀取失敗（${code ?? "未知"}）` };
    }
    if (last === null || last.text !== text) last = { text, entries: ledgerEntries(text, opts.repo) };
    return { ok: true, entries: last.entries };
  }

  app.get("/api/factory-log", (c) => {
    c.header("Cache-Control", "no-store");
    // 預覽情境，只有 seed 模式讀。
    const want = opts.source === "seed" ? c.req.query("seed-factory-log") : undefined;
    if (want === "empty") return c.json({ ok: true, entries: [] } satisfies FactoryLogResponse);
    if (want === "missing") return c.json(NOT_FOUND);
    return c.json(read());
  });
}
