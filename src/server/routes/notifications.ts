import type { Hono } from "hono";
import {
  idPattern,
  isUnread,
  NOTIFY_PAGE_SIZE,
  parseCursor,
  READ_IDS_MAX,
  type NotificationItem,
  type NotificationPage,
} from "../../shared/notify.ts";
import type { Source } from "../config.ts";
import { markReadFailure } from "../monitor-log/read-failure.ts";
import type { NotifyCache, NotifySnapshot } from "../notify/cache.ts";
import { createNotifyContext } from "../notify/context.ts";
import { deriveNotifications } from "../notify/derive.ts";
import { applySeedNotify, seedNotifyFails, seedNotifyMode } from "../notify/seed-scenario.ts";
// 通知讀全部：「完成了」那一類來自已關的任務（notify/derive.ts），只讀開著的會少掉它。見 PR 內文「偏離規格」。
import { lightReadAll } from "../poll/light-read.ts";
import { createMemo, type Memo } from "../poll/memo.ts";
import type { ReadSource } from "../source/types.ts";
import { SIM_FAIL, simulatedReader } from "./poll.ts";
import type { LineContext } from "./read.ts";

export const MAX_QUERY_BYTES = 8 * 1024;
const NO_BASE = "1970-01-01T00:00:00.000Z";
const TABS = ["unread", "all", "count"];

// 只有 GET。從已經在記憶體裡的任務算出通知，分頁回傳；不新增 GitHub 讀取（關係與設定另外讀，有暫存）。
// 設計見 specs/bell-notifications/design.md 6.2。
export function registerNotificationRoutes(
  app: Hono,
  opts: {
    reader: ReadSource | undefined;
    line: LineContext | undefined;
    source: Source;
    now: () => string;
    seedDir?: string;
    cache: NotifyCache;
    memo?: Memo;
  },
): void {
  const memo = opts.memo ?? createMemo();
  const context = createNotifyContext(opts.reader);

  app.get("/api/notifications", async (c) => {
    const { reader, line } = opts;
    if (!reader || !line) return c.text("找不到", 404);

    const search = new URL(c.req.url).search;
    if (new TextEncoder().encode(search).length > MAX_QUERY_BYTES) return c.text("查詢字串太長", 414);

    const tab = c.req.query("tab");
    if (tab === undefined || !TABS.includes(tab)) return c.text("tab 不合法", 400);

    const afterRaw = c.req.query("after");
    const cursor = afterRaw === undefined ? null : parseCursor(afterRaw);
    if (afterRaw !== undefined && cursor === null) return c.text("after 不合格", 400);

    const baseRaw = c.req.query("base") ?? NO_BASE;
    if (Number.isNaN(Date.parse(baseRaw))) return c.text("base 讀不懂", 400);
    // 用同一個時區的 ISO 字串比：isUnread 是字典序。
    const base = new Date(Date.parse(baseRaw)).toISOString();

    const readRaw = c.req.query("read");
    const ids = readRaw === undefined || readRaw === "" ? [] : readRaw.split(",");
    if (ids.length > READ_IDS_MAX) return c.text("read 太多筆", 400);
    if (!ids.every((id) => idPattern.test(id))) return c.text("read 有不合格的編號", 400);

    const scenario = seedNotifyMode(opts.source, c.req.query("seed-notify"));
    if (seedNotifyFails(scenario, cursor !== null)) return c.text(SIM_FAIL, 502);

    // 模擬參數只有 seed 模式才讀。模擬失敗當沒帶：鈴鐺不跟著壞。
    const sim = simulatedReader(reader, opts.source, opts.seedDir, (n) => c.req.query(n));
    const simulated = !sim.fail && sim.reader !== reader ? sim.reader : null;

    try {
      const now = opts.now();
      // 模擬過的來源讀到的是假的變化：不讀暫存，也不餵暫存。
      const snap: NotifySnapshot =
        simulated !== null
          ? { now, tasks: (await lightReadAll(simulated, line, now)).tasks }
          : await opts.cache.load(now, async () => {
              const read = await lightReadAll(reader, line, now, opts.source === "seed" ? undefined : memo);
              return { now, tasks: read.tasks };
            });
      const [parentOf, handling] = await Promise.all([
        context.parentOf(snap.tasks, now),
        context.handling(snap.tasks, now),
      ]);
      const derived = deriveNotifications({ tasks: snap.tasks, now, table: line.table, parentOf, handling });
      const all = applySeedNotify(scenario, derived, snap.tasks, now);

      const read = { base, ids };
      const unreadItems = all.filter((i) => isUnread(i, read));
      const body: NotificationPage = {
        now,
        items: [],
        next: null,
        unread: unreadItems.length,
        total: all.length,
      };
      if (tab !== "count") {
        const list = tab === "unread" ? unreadItems : all;
        const rest = cursor === null ? list : list.filter((i) => isAfter(i, cursor));
        const page = rest.slice(0, NOTIFY_PAGE_SIZE);
        body.items = page;
        const last = page[page.length - 1];
        body.next = rest.length > NOTIFY_PAGE_SIZE && last ? `${last.at}|${last.id}` : null;
      }
      c.header("Cache-Control", "no-store");
      return c.json(body);
    } catch (e) {
      markReadFailure(c, e);
      return c.text(`讀取失敗：${scrub(e instanceof Error ? e.message : String(e))}`, 502);
    }
  });
}

// 排序是 at 新的在前、同時間 id 大的在前。「排在游標後面」就是兩者都更小。
function isAfter(item: NotificationItem, cursor: { at: string; id: string }): boolean {
  const t = Date.parse(item.at);
  const c = Date.parse(cursor.at);
  return t < c || (t === c && item.id < cursor.id);
}

// 錯誤原文不帶路徑。
export function scrub(message: string): string {
  return message.replace(/(?:[A-Za-z]:)?[\\/][^\s"'`:;,)]*[\\/][^\s"'`:;,)]*/g, "…");
}
