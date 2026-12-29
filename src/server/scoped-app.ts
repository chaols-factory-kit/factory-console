// 預覽 ?seed-tasks=：一份清單一個自己的 app，createApp 裡的暫存自然分開。
// 規則見 specs/preview-task-seed/design.md 第 6 節 B1。
import { Hono } from "hono";
import { createApp, type AppOptions } from "./app.ts";
import { parseSeedTasks, visibleTasks } from "./source/seed-scope.ts";

export const SCOPED_APP_MAX = 32;

export function createConsoleApp(opts: AppOptions): Hono {
  const whole = createApp(opts);
  const { scopedReader, seedDir } = opts;
  if (opts.source !== "seed" || !scopedReader || !seedDir) return whole;

  const apps = new Map<string, Hono>();
  const appFor = (listed: number[]): Hono => {
    const key = listed.join(",");
    const held = apps.get(key);
    if (held) return held;
    const visible = visibleTasks(seedDir, listed);
    // 挑過的資料不寫進更新日誌的磁碟副本。
    const { updateLogStore: _store, ...rest } = opts;
    const app = createApp({ ...rest, reader: scopedReader(visible), visibleTasks: visible });
    apps.set(key, app);
    // Map 照放入順序排，第一個就是最早的。
    if (apps.size > SCOPED_APP_MAX) apps.delete(apps.keys().next().value as string);
    return app;
  };

  // 這一層只分派。guard 與安全標頭在分出去的每一個 app 裡。env 原樣傳下去，區網模式靠它認對端。
  const dispatcher = new Hono();
  dispatcher.all("*", (c) => {
    const listed = parseSeedTasks(c.req.query("seed-tasks"));
    return (listed ? appFor(listed) : whole).fetch(c.req.raw, c.env);
  });
  return dispatcher;
}
