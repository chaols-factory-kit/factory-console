import type { Hono } from "hono";
import type { Source } from "../config.ts";
import { assembleSpec, isValidFeature } from "../specs/specs.ts";
import type { ReadSource } from "../source/types.ts";
import { SIM_FAIL, simulatedReader } from "./poll.ts";
import { pageSeed, streamLoad } from "./stream-load.ts";

// 規格的第一次讀。結果與 GET /api/specs/:feature 同一份。見 specs/loading-screen-slow-pages/design.md 6.3。
export function registerSpecsLoadRoutes(
  app: Hono,
  opts: { reader: ReadSource | undefined; source?: Source; seedDir?: string },
): void {
  app.get("/api/specs/:feature/load", (c) => {
    const feature = c.req.param("feature");
    if (!isValidFeature(feature)) return c.text("功能名稱不合法", 400);
    const { reader } = opts;
    if (!reader) return c.text("找不到", 404);
    const sim = simulatedReader(reader, opts.source ?? "github", opts.seedDir, (n) => c.req.query(n));
    if (sim.fail) return c.text(SIM_FAIL, 502);
    const seed = pageSeed(opts.source, (n) => c.req.query(n), ["specs"]);
    return streamLoad(async (stage) => {
      const files = await stage({
        key: "specs",
        counted: true,
        read: (progress) => sim.reader.listSpecFiles(progress),
        total: (r) => r.length,
      });
      return assembleSpec(files, feature);
    }, seed);
  });
}
