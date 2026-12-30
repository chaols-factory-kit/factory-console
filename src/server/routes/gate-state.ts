// GET /api/tasks/:number/gate-state：任務頁的視窗打開時讀一次。唯讀。
import type { Hono } from "hono";
import type { Source } from "../config.ts";
import { loadGateState } from "../gate-state/load.ts";
import type { ReadSource } from "../source/types.ts";
import type { LineContext } from "./read.ts";

export function registerGateStateRoutes(
  app: Hono,
  opts: { reader: ReadSource | undefined; line: LineContext | undefined; source: Source; runningFile?: string | undefined },
): void {
  app.get("/api/tasks/:number/gate-state", async (c) => {
    const raw = c.req.param("number");
    if (!/^\d+$/.test(raw)) return c.text("任務編號不合法", 400);
    const { reader, line, source, runningFile } = opts;
    if (!reader || !line) return c.text("找不到", 404);
    c.header("Cache-Control", "no-store");
    // seed 模式才看 ?seed-factory=，跟 /api/settings 同一套；github 模式不看。
    const variant = source === "seed" ? c.req.query("seed-factory") : undefined;
    return c.json(await loadGateState({ reader, line, runningFile }, Number(raw), { variant }));
  });
}
