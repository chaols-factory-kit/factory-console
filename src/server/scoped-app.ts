// 預覽 ?seed-tasks= 與 ?seed-outer=：一種組合一個自己的 app，createApp 裡的暫存自然分開。
// 規則見 specs/preview-task-seed/design.md 第 6 節 B1 與 specs/outer-loop-page/design.md 第 6 節「預覽」。
import { join } from "node:path";
import { Hono } from "hono";
import { createApp, type AppOptions } from "./app.ts";
import { addSeedOuter, parseSeedOuter, type SeedOuterKind } from "./source/seed-outer.ts";
import { parseSeedTasks, visibleTasks } from "./source/seed-scope.ts";

export const SCOPED_APP_MAX = 32;

export function createConsoleApp(opts: AppOptions): Hono {
  const whole = createApp(opts);
  const { reader, scopedReader, seedDir } = opts;
  if (opts.source !== "seed" || !reader || !scopedReader || !seedDir) return whole;

  const apps = new Map<string, Hono>();
  const appFor = (listed: number[] | undefined, outer: SeedOuterKind | undefined): Hono => {
    const key = `${listed?.join(",") ?? ""}|${outer ?? ""}`;
    const held = apps.get(key);
    if (held) return held;
    const visible = listed && visibleTasks(seedDir, listed);
    const scoped = visible ? scopedReader(visible) : reader;
    const outerDir = outer && join(seedDir, "outer", outer);
    // 挑過的資料不寫進更新日誌的磁碟副本。
    const { updateLogStore: _store, ...rest } = opts;
    const app = createApp({
      ...rest,
      reader: outerDir ? addSeedOuter(scoped, outerDir) : scoped,
      ...(visible ? { visibleTasks: visible } : {}),
      ...(outerDir ? { outerDir } : {}),
    });
    apps.set(key, app);
    // Map 照放入順序排，第一個就是最早的。
    if (apps.size > SCOPED_APP_MAX) apps.delete(apps.keys().next().value as string);
    return app;
  };

  // 這一層只分派。guard 與安全標頭在分出去的每一個 app 裡。env 原樣傳下去，區網模式靠它認對端。
  const dispatcher = new Hono();
  dispatcher.all("*", (c) => {
    const listed = parseSeedTasks(c.req.query("seed-tasks"));
    const outer = parseSeedOuter(c.req.query("seed-outer"));
    return (listed || outer ? appFor(listed, outer) : whole).fetch(c.req.raw, c.env);
  });
  return dispatcher;
}
