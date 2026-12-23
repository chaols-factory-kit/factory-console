import { existsSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { readJsonCached } from "../local/fs-cache.ts";
import type { ChangeRequest, RoundNote } from "../../shared/pull-detail.ts";
import type { IssueRef, PullInfo, RawRelations, TimelineEvent } from "./types.ts";

// 預覽資料（seed/）的任務、PR 與 PR 細節，只有這一個檔案知道它們放在哪裡。
// 限制：seed-verify.mjs 直接 import 這個檔，所以只用 Node 內建模組與可抹除的 TypeScript 語法。
// 第一塊：仍是舊的三個大檔。每一次呼叫重讀（檔沒變就走 fs-cache）。

export interface SeedIssue extends IssueRef {
  timeline: TimelineEvent[];
  relations?: Partial<RawRelations>;
  // 預覽用：getRelations 對這一筆丟例外，別筆不受影響。
  relations_fail?: boolean;
  // 預覽用：listTasks 略過它，直到變化檔 reveal（見 poll/overlay.ts）。值是變化檔的名稱。
  hidden_until?: string;
}

export interface SeedPull extends PullInfo {
  diff: string;
}

export interface SeedPullDetailEntry {
  body: string;
  files?: { path: string; additions: number; deletions: number }[];
  // 檔案很多的情境：照數量與資料夾造，不用手寫一百多行。
  files_generated?: { count: number; dir: string; ext: string };
  change_request?: ChangeRequest;
  round_notes?: RoundNote[];
}

const ISSUES_FILE = "issues.json";
const PULLS_FILE = "pulls.json";
const DETAILS_FILE = "pull-details.json";

function load<T>(path: string): T {
  try {
    return readJsonCached<T>(path) as T;
  } catch (err) {
    const why = err instanceof Error ? err.message : String(err);
    throw new Error(`seed 檔 ${path} 讀不到或不是合法的 JSON：${why}`);
  }
}

// 照編號由小到大。每一筆都要有整數 number、不能重複，錯了丟錯並指出是哪一個檔。
function sortByNumber<T extends { number: number }>(items: readonly T[] | undefined, key: string, path: string): T[] {
  if (!Array.isArray(items)) throw new Error(`seed 檔 ${path} 沒有 ${key} 陣列`);
  const seen = new Set<number>();
  for (const item of items) {
    if (!Number.isInteger(item?.number)) throw new Error(`seed 檔 ${path} 有一筆沒有整數的 number`);
    if (seen.has(item.number)) throw new Error(`seed 檔 ${path} 的 number ${item.number} 重複`);
    seen.add(item.number);
  }
  return [...items].sort((a, b) => a.number - b.number);
}

export function readSeedIssues(seedDir: string): SeedIssue[] {
  const path = join(seedDir, ISSUES_FILE);
  return sortByNumber(load<{ issues?: SeedIssue[] }>(path).issues, "issues", path);
}

export function readSeedPulls(seedDir: string): SeedPull[] {
  const path = join(seedDir, PULLS_FILE);
  return sortByNumber(load<{ pulls?: SeedPull[] }>(path).pulls, "pulls", path);
}

// 沒有那一筆（或沒有檔）回 undefined。
export function readSeedPullDetail(seedDir: string, number: number): SeedPullDetailEntry | undefined {
  const path = join(seedDir, DETAILS_FILE);
  if (!existsSync(path)) return undefined;
  return load<{ details?: Record<string, SeedPullDetailEntry> }>(path).details?.[String(number)];
}

// 給測試用：把陣列寫成目前的位置。先刪掉原來的路徑再寫：原來是指回真 seed/ 的符號連結時，不會寫穿它。
function write(path: string, body: unknown): void {
  rmSync(path, { force: true });
  writeFileSync(path, JSON.stringify(body, null, 2));
}

export function writeSeedIssues(seedDir: string, issues: readonly unknown[]): void {
  write(join(seedDir, ISSUES_FILE), { issues });
}

export function writeSeedPulls(seedDir: string, pulls: readonly unknown[]): void {
  write(join(seedDir, PULLS_FILE), { pulls });
}
