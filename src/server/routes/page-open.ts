import type { Hono } from "hono";
import { pageOpenPath, parsePageOpen } from "../../shared/page-opens.ts";

// 合格的本文只有兩個短字串。超過就不解析。
const MAX_BODY_BYTES = 1024;

function readOpen(text: string): ReturnType<typeof parsePageOpen> {
  if (Buffer.byteLength(text) > MAX_BODY_BYTES) return undefined;
  try {
    const b: unknown = JSON.parse(text);
    if (typeof b !== "object" || b === null) return undefined;
    const { device, page } = b as Record<string, unknown>;
    return parsePageOpen(device, page);
  } catch {
    return undefined;
  }
}

// POST /api/page-open：記一次開頁。這裡不寫檔、不打 GitHub，只告訴日誌中介層這一行的路徑樣板。
// 預覽沒有中介層，所以一行都不寫。來源與配對檢查在 guard。
export function registerPageOpenRoutes(app: Hono): void {
  app.post("/api/page-open", async (c) => {
    const open = readOpen(await c.req.text());
    // 認不得的不把收到的字寫到任何地方，也不回給對方。
    if (!open) return c.body(null, 400);
    c.set("logPath", pageOpenPath(open.device, open.kind));
    return c.body(null, 204);
  });
}
