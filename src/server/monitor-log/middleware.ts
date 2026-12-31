import type { MiddlewareHandler } from "hono";
import type { ReadFailureKind } from "./read-failure.ts";
import { OTHER_PATH, type RequestLogLine } from "./record.ts";
import type { MonitorLogWriter } from "./writer.ts";

// @hono/node-server 放在 c.env.outgoing 的 Node 回應物件，這裡只用它的 close。
interface Outgoing {
  once(event: "close", listener: () => void): unknown;
}

// 單調時鐘。量不到就回 undefined，那一行不帶 ms。
function tick(): number | undefined {
  try {
    return performance.now();
  } catch {
    return undefined;
  }
}

declare module "hono" {
  interface ContextVariableMap {
    // 路由指定這一行的路徑樣板。只能用固定的字組，不可以放請求裡的字。目前只有開頁紀錄設它。
    logPath?: string;
    // 唯讀路由接住讀取失敗時留下的種類。只在回 502 時寫進 kind。
    readFailure?: ReadFailureKind;
  }
}

// 日誌中介層。回應全部送完或連線中斷（close）才寫一行，寫入包在 try/catch，永遠不改變回應。
// 拿不到 close（測試直接叫 app）就在 next() 之後寫。
// 路徑只可能是路由指定的樣板、路由註冊時的樣板或 (其他)，請求裡的編號、查詢參數進不來。
export function monitorLog(writer: MonitorLogWriter): MiddlewareHandler {
  return async (c, next) => {
    const start = tick();
    let listening = false;
    let closed = false;
    let end: number | undefined;
    let flush: (() => void) | undefined;
    // 要在 next() 之前掛：連線可能在路由做完之前就斷了，之後才掛會漏掉那一行。
    try {
      const outgoing = (c.env as { outgoing?: Outgoing } | undefined)?.outgoing;
      if (outgoing) {
        outgoing.once("close", () => {
          closed = true;
          end = tick();
          flush?.();
        });
        listening = true;
      }
    } catch {
      // 掛不上就照拿不到處理。
    }

    // Hono 只接 Error。丟出字串之類會一路穿出 next()，所以這裡自己接住、記下來、再丟回去。
    let escaped: { value: unknown } | undefined;
    try {
      await next();
    } catch (e) {
      escaped = { value: e };
      throw e;
    } finally {
      try {
        // next() 返回後 c.req.routePath 回到中介層自己的 "*"，要看 matchedRoutes。
        // matchedRoutes 含沒被執行的路由（最後那條靜態檔 "*" 也在裡面），所以取第一條不含 * 的樣板（這版 Hono 的 RouterRoute 沒有 isMiddleware）。
        const hit = c.req.matchedRoutes.find((r) => !r.path.includes("*"));
        const err: unknown = escaped ? escaped.value : c.error;
        const status = escaped ? 500 : c.res.status;
        // 沒被接住的例外寫類別名稱。路由自己接住的讀取失敗只在回 502 時寫它留下的種類。
        const kind =
          err === undefined || err === null
            ? ((status === 502 ? c.get("readFailure") : undefined) ?? "")
            : err instanceof Error
              ? err.constructor.name
              : "NonError";
        const line: RequestLogLine = {
          t: new Date().toISOString(),
          path: c.get("logPath") ?? (hit ? hit.path : OTHER_PATH),
          status,
          kind,
        };
        // 可能在 close 的監聽函式裡跑，那裡丟出的例外會讓控制台停掉，所以一定包住。
        const write = () => {
          try {
            writer.write(start === undefined || end === undefined ? line : { ...line, ms: Math.round(end - start) });
          } catch {
            // 日誌壞了不影響回應。
          }
        };
        if (!listening) {
          end = tick();
          write();
        } else if (closed) {
          write();
        } else {
          flush = write;
        }
      } catch {
        // 日誌壞了不影響回應。
      }
    }
  };
}
