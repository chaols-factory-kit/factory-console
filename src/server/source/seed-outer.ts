import { existsSync } from "node:fs";
import { join } from "node:path";
import { matchPulls } from "../line/pull.ts";
import { readJsonCached } from "../local/fs-cache.ts";
import type { SeedIssue, SeedPull } from "./seed-data.ts";
import type { IssueRef, PullInfo, ReadSource } from "./types.ts";

// 預覽 ?seed-outer=<種類>：把那一種的外迴圈任務加進預覽清單。只有 seed 來源用，github.ts 叫不到它。
// 一個種類一個資料夾 seed/outer/<種類>/：task.json（任務與時間線）、<編號>.json（狀態檔，有的種類沒有）、pull.json（有 PR 才有）。
// 規則見 specs/outer-loop-page/design.md 第 6 節「預覽」。

export const SEED_OUTER_KINDS = [
  "waiting",
  "running",
  "decide",
  "rewriting",
  "applying",
  "merging",
  "different",
  "done",
  "nothing",
  "failed",
  "closed",
  "unreadable",
  "checking",
  "blocked",
  "mismatch",
  "picked",
  "picked-done",
  "shared",
  "unreadable-asked",
  "filters",
] as const;
export type SeedOuterKind = (typeof SEED_OUTER_KINDS)[number];

// 只認清單裡的值：它會拿來組路徑。
export function parseSeedOuter(raw: string | null | undefined): SeedOuterKind | undefined {
  return SEED_OUTER_KINDS.find((k) => k === raw);
}

// dir 是那一種的資料夾。
export function addSeedOuter(reader: ReadSource, dir: string): ReadSource {
  const read = <T>(name: string): T => structuredClone(readJsonCached<T>(join(dir, name))) as T;
  const task = (): SeedIssue => read<SeedIssue>("task.json");
  const ref = (): IssueRef => {
    const { timeline: _timeline, ...issue } = task();
    return { ...issue, updated_at: issue.updated_at ?? issue.created_at };
  };
  const pulls = (): PullInfo[] => {
    if (!existsSync(join(dir, "pull.json"))) return [];
    const { diff: _diff, ...pull } = read<SeedPull>("pull.json");
    return [pull];
  };
  const mine = (number: number): boolean => task().number === number;

  return {
    ...reader,
    async listTasks() {
      return [...(await reader.listTasks()), ref()];
    },
    async listOpenTasks() {
      return [...(await reader.listOpenTasks()), ...[ref()].filter((t) => t.state === "open")];
    },
    async getTask(number) {
      return mine(number) ? { kind: "found", issue: ref() } : reader.getTask(number);
    },
    async getTimeline(number, opts) {
      return mine(number) ? task().timeline : reader.getTimeline(number, opts);
    },
    async listPulls(onProgress) {
      return [...(await reader.listPulls(onProgress)), ...pulls()];
    },
    async getPull(number) {
      return pulls().find((p) => p.number === number) ?? reader.getPull(number);
    },
    async listPullsForTask(number) {
      return mine(number) ? matchPulls(number, pulls()) : reader.listPullsForTask(number);
    },
  };
}
