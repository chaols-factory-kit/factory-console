import { join } from "node:path";
import type { Hono } from "hono";
import type { DispatchHaltResponse } from "../../shared/dispatch-halt.ts";
import type { Source } from "../config.ts";
import { readDispatchHalt, type HaltFiles } from "../local/dispatch-halt.ts";

export interface DispatchHaltRouteOptions {
  source: Source;
  now: () => string;
  // 由 main.ts 注入。seed 模式指到 seed/。沒給就當沒有暫停。
  files?: HaltFiles;
  // seed/ 所在的目錄。預覽情境讀它底下的 dispatch-halt/。
  seedDir?: string;
  // 預覽照清單讀：只列這幾筆。沒給就是全部。
  visibleTasks?: ReadonlySet<number>;
}

// 預覽情境的名稱只認小寫字母與連字號，拼不出別的路徑。
const SCENARIO = /^[a-z-]+$/;

// 只有 GET。只讀主機上的檔案，不打 GitHub：派工暫停時 GitHub 可能正讀不到。
export function registerDispatchHaltRoutes(app: Hono, opts: DispatchHaltRouteOptions): void {
  app.get("/api/dispatch-halt", (c) => {
    c.header("Cache-Control", "no-store");
    const now = opts.now();
    if (!opts.files) return c.json({ now, halt: null } satisfies DispatchHaltResponse);
    const name = opts.source === "seed" ? (c.req.query("seed-halt") ?? "") : "";
    const nowMs = Date.parse(now);
    const halt = readDispatchHalt({
      files: opts.files,
      nowMs: Number.isNaN(nowMs) ? Date.now() : nowMs,
      visible: opts.visibleTasks,
      scenario:
        opts.seedDir && SCENARIO.test(name)
          ? { file: join(opts.seedDir, "dispatch-halt", `${name}.json`), step: Number(c.req.query("step")) }
          : undefined,
    });
    return c.json({ now, halt } satisfies DispatchHaltResponse);
  });
}
