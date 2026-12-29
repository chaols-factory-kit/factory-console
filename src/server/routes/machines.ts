import { join } from "node:path";
import type { Hono } from "hono";
import type { Source } from "../config.ts";
import { readMachines, type MachineFiles } from "../local/machines.ts";

export interface MachineRouteOptions {
  source: Source;
  now: () => string;
  // 由 main.ts 注入。seed 模式指到 seed/。沒給就當成單台。
  files?: MachineFiles;
  // seed/ 所在的目錄。預覽情境讀它底下的 machines/。
  seedDir?: string;
  // 預覽照清單讀：只數、只列這幾筆。沒給就是全部。
  visibleTasks?: ReadonlySet<number>;
}

// 預覽情境的名稱只認小寫字母與連字號，拼不出別的路徑。
const SCENARIO = /^[a-z-]+$/;

// 只有 GET。只讀主機上的檔案，不連輔機、不打 GitHub、不叫 Docker。
export function registerMachineRoutes(app: Hono, opts: MachineRouteOptions): void {
  app.get("/api/machines", (c) => {
    c.header("Cache-Control", "no-store");
    if (!opts.files) return c.json({ machines: [], tasks: [] });
    const name = opts.source === "seed" ? (c.req.query("seed-machines") ?? "") : "";
    const nowMs = Date.parse(opts.now());
    return c.json(
      readMachines({
        files: opts.files,
        nowMs: Number.isNaN(nowMs) ? Date.now() : nowMs,
        visible: opts.visibleTasks,
        scenarioFile: opts.seedDir && SCENARIO.test(name) ? join(opts.seedDir, "machines", `${name}.json`) : undefined,
      }),
    );
  });
}
