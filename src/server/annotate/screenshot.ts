// 截圖（specs/plan-annotate design B2）。
// 在方案 port 上開同一頁、畫框線、截圖。只能連方案 port，其他請求一律擋掉。
import { chromium } from "playwright";
import type { Rect } from "../../shared/annotate.ts";

export interface ShootMark {
  n: number;
  rect: Rect;
  selector?: string | undefined;
}

export interface ShootInput {
  // 方案 port 的網址：http://127.0.0.1:<方案埠>/plan/<feature>/<name>
  url: string;
  viewport: { w: number; h: number };
  marks: ShootMark[];
}

export type ShootResult = { ok: true; png: Buffer } | { ok: false; error: string };

export interface Screenshotter {
  shoot(a: ShootInput): Promise<ShootResult>;
}

export const SHOOT_TIMEOUT_MS = 30_000;
export const NO_CHROMIUM = "未安裝 Chromium，請執行 npx playwright install chromium";

// 只放行方案 port 自己的請求。data: 與 about:blank 不出網路，放行。
export function isAllowedRequest(requestUrl: string, planOrigin: string): boolean {
  if (requestUrl.startsWith("data:") || requestUrl === "about:blank") return true;
  try {
    return new URL(requestUrl).origin === planOrigin;
  } catch {
    return false;
  }
}

// 以下只用到 Playwright 的這幾個方法，測試用假的取代。
export interface PwRoute {
  request(): { url(): string };
  continue(): Promise<void>;
  abort(): Promise<void>;
}
export interface PwPage {
  route(match: string, handler: (route: PwRoute) => Promise<void> | void): Promise<void>;
  goto(url: string, opts: { timeout: number; waitUntil: "load" }): Promise<unknown>;
  evaluate<A>(fn: (arg: A) => void, arg: A): Promise<unknown>;
  screenshot(opts: { fullPage: boolean; type: "png"; timeout: number }): Promise<Buffer>;
}
export interface PwBrowser {
  newContext(opts: {
    javaScriptEnabled: boolean;
    serviceWorkers: "block";
    viewport: { width: number; height: number };
  }): Promise<{ newPage(): Promise<PwPage> }>;
  close(): Promise<void>;
}

export interface PlaywrightOptions {
  launch?: () => Promise<PwBrowser>;
  timeoutMs?: number;
}

// 在頁面裡畫框與編號。元素標註先用 selector 重算 rect，找不到就用送來的 rect。
// 這個函式整支被序列化送進瀏覽器，不能引用外面的東西。
export function drawMarks(marks: ShootMark[]): void {
  const root = document.body ?? document.documentElement;
  for (const m of marks) {
    let r = m.rect;
    if (m.selector) {
      try {
        const el = document.querySelector(m.selector);
        if (el) {
          const b = el.getBoundingClientRect();
          r = { x: b.left + window.scrollX, y: b.top + window.scrollY, w: b.width, h: b.height };
        }
      } catch {
        // selector 不合法：用送來的 rect。
      }
    }
    const box = document.createElement("div");
    box.setAttribute("data-annotate-mark", String(m.n));
    box.style.cssText =
      `position:absolute;left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px;` +
      "box-sizing:border-box;border:2px solid #e03131;background:rgba(224,49,49,0.08);" +
      "pointer-events:none;z-index:2147483647;";
    const tag = document.createElement("span");
    tag.textContent = String(m.n);
    tag.style.cssText =
      "position:absolute;left:-2px;top:-20px;min-width:18px;height:18px;padding:0 4px;" +
      "box-sizing:border-box;background:#e03131;color:#fff;font:bold 12px/18px sans-serif;text-align:center;";
    box.appendChild(tag);
    root.appendChild(box);
  }
}

function describeError(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

function isMissingChromium(e: unknown): boolean {
  return /Executable doesn't exist|playwright install|browserType\.launch/i.test(describeError(e));
}

class Timeout extends Error {}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const t = new Promise<never>((_, rej) => {
    timer = setTimeout(() => rej(new Timeout(`截圖逾時：超過 ${Math.round(ms / 1000)} 秒`)), ms);
  });
  return Promise.race([p, t]).finally(() => clearTimeout(timer));
}

export function createPlaywrightScreenshotter(opts: PlaywrightOptions = {}): Screenshotter {
  const launch = opts.launch ?? (() => chromium.launch() as unknown as Promise<PwBrowser>);
  const timeoutMs = opts.timeoutMs ?? SHOOT_TIMEOUT_MS;

  return {
    async shoot(a) {
      let planOrigin: string;
      try {
        planOrigin = new URL(a.url).origin;
      } catch {
        return { ok: false, error: `網址不合法：${a.url}` };
      }

      // 每次送出起一個 browser，用完就關。
      let browser: PwBrowser;
      try {
        browser = await withTimeout(launch(), timeoutMs);
      } catch (e) {
        if (e instanceof Timeout) return { ok: false, error: describeError(e) };
        if (isMissingChromium(e)) return { ok: false, error: NO_CHROMIUM };
        return { ok: false, error: `無法啟動 Chromium：${describeError(e)}` };
      }

      const run = async (): Promise<Buffer> => {
        const ctx = await browser.newContext({
          javaScriptEnabled: true,
          serviceWorkers: "block",
          viewport: { width: Math.max(1, Math.round(a.viewport.w)), height: Math.max(1, Math.round(a.viewport.h)) },
        });
        const page = await ctx.newPage();
        await page.route("**/*", async (route) => {
          if (isAllowedRequest(route.request().url(), planOrigin)) await route.continue();
          else await route.abort();
        });
        await page.goto(a.url, { timeout: timeoutMs, waitUntil: "load" });
        await page.evaluate(drawMarks, a.marks);
        return page.screenshot({ fullPage: true, type: "png", timeout: timeoutMs });
      };

      try {
        const png = await withTimeout(run(), timeoutMs);
        return { ok: true, png };
      } catch (e) {
        return { ok: false, error: describeError(e) };
      } finally {
        await browser.close().catch(() => undefined);
      }
    },
  };
}
