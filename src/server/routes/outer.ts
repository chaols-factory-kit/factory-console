import type { Hono } from "hono";
import { buildOuterView, OUTER_LABEL, type OuterLoopResponse, type OuterView } from "../../shared/outer-loop.ts";
import { maskSecrets } from "../docker/mask.ts";
import { readOuterStates } from "../outer/state.ts";
import type { ReadSource } from "../source/types.ts";

// 「工廠外迴圈」頁的資料。只有 GET，只讀。規則見 specs/outer-loop-page/design.md 第 6 節。

export interface OuterRouteOptions {
  reader?: ReadSource | undefined;
  // 狀態檔目錄。由 main.ts 注入（seed 模式指到 seed/）；沒給就是還沒跑過。
  dir?: string | undefined;
}

// PR 在這幾步之後才會有。
const PULL_STEPS = new Set(["merge", "record", "close"]);

// 狀態檔裡的字都是工人寫的，整份走一遍，每一個字串送出前遮掉憑證。
function maskAll<T>(value: T): T {
  if (typeof value === "string") return maskSecrets(value) as T;
  if (Array.isArray(value)) return value.map(maskAll) as T;
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, maskAll(v)])) as T;
}

export function registerOuterRoutes(app: Hono, opts: OuterRouteOptions): void {
  // 找到的 PR 不會換。鍵是任務編號與分支；只記找到的。
  const found = new Map<string, number>();

  async function pullOf(view: OuterView): Promise<number | null> {
    const { issue, apply } = view;
    if (issue === null || !apply?.branch || !PULL_STEPS.has(apply.step ?? "") || !opts.reader) return null;
    const key = `${issue}\0${apply.branch}`;
    const known = found.get(key);
    if (known !== undefined) return known;
    try {
      const mine = (await opts.reader.listPullsForTask(issue)).filter((p) => p.branch === apply.branch);
      if (mine.length === 0) return null;
      const number = Math.max(...mine.map((p) => p.number));
      found.set(key, number);
      return number;
    } catch {
      // 只少一條「看改動」的連結，下一次再找。
      return null;
    }
  }

  async function read(): Promise<OuterLoopResponse> {
    const failed = (why: string): OuterLoopResponse => ({ ok: false, reason: `任務清單讀不到：${maskSecrets(why)}` });
    if (!opts.reader) return failed("沒有 GitHub 憑證");
    let tasks;
    try {
      tasks = await opts.reader.listOpenTasks();
    } catch (e) {
      return failed(e instanceof Error ? e.message : String(e));
    }
    const files = opts.dir === undefined ? { ok: true as const, states: [] } : readOuterStates(opts.dir);
    if (!files.ok) return files;
    const built = buildOuterView({ open: tasks.filter((t) => t.labels.includes(OUTER_LABEL)), states: files.states });
    if (!built.ok) return built;
    const { view } = built;
    // 先拿原本的分支名去找，找完才遮。
    const pull = await pullOf(view);
    return { ok: true, view: maskAll({ ...view, apply: view.apply && { ...view.apply, pull } }) };
  }

  app.get("/api/outer-loop", async (c) => {
    c.header("Cache-Control", "no-store");
    return c.json(await read());
  });
}
