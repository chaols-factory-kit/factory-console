import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { listDirCached, readJsonCached } from "../local/fs-cache.ts";
import type { ChangeRequest, RoundNote } from "../../shared/pull-detail.ts";
import type { IssueRef, PullInfo, RawRelations, TimelineEvent } from "./types.ts";

// 預覽資料（seed/）的任務、PR 與 PR 細節，只有這一個檔案知道它們放在哪裡。
// 限制：seed-verify.mjs 直接 import 這個檔，所以只用 Node 內建模組與可抹除的 TypeScript 語法。
// 一筆一檔：seed/issues/、seed/pulls/、seed/pull-details/ 底下的 <編號>.json，照編號由小到大。
// 每一次呼叫重讀（檔沒變就走 fs-cache）。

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

const ISSUES_DIR = "issues";
const PULLS_DIR = "pulls";
const DETAILS_DIR = "pull-details";

function load<T>(path: string): T {
  try {
    return readJsonCached<T>(path) as T;
  } catch (err) {
    const why = err instanceof Error ? err.message : String(err);
    throw new Error(`seed 檔 ${path} 讀不到或不是合法的 JSON：${why}`);
  }
}

// 編號以檔內 number 為準：不是整數、或跟檔名不一致，丟錯並指出檔名。
function loadNumbered<T extends { number: number }>(path: string, number: number): T {
  const item = load<T>(path);
  if (!Number.isInteger(item?.number)) throw new Error(`seed 檔 ${path} 沒有整數的 number`);
  if (item.number !== number) throw new Error(`seed 檔 ${path} 的 number ${item.number} 跟檔名不一致`);
  return item;
}

// 只讀一筆。一次呼叫只碰一個檔：照編號找一筆不要用 readDir，它每次都 lstat 整個目錄。
// 沒有那一筆（或沒有目錄）回 undefined。
function readOne<T extends { number: number }>(seedDir: string, dirName: string, number: number): T | undefined {
  const path = join(seedDir, dirName, `${number}.json`);
  return existsSync(path) ? loadNumbered<T>(path, number) : undefined;
}

// 讀一個目錄裡每一個 <數字>.json，照編號由小到大。目錄不存在回空陣列。
// 檔名不是 <數字>.json 的不讀。
// 目錄簽名（每個檔的名稱、大小、修改時間）沒變就回上次解析好的，不逐檔再讀：一筆一檔之後，
// 逐檔 stat 加解析每次呼叫約 30 毫秒，輪詢與測試都會被拖慢（design 第 8 節）。
const parsed = new Map<string, { signature: string; items: unknown[] }>();

function readDir<T extends { number: number }>(seedDir: string, dirName: string): T[] {
  const dir = join(seedDir, dirName);
  if (!existsSync(dir)) return [];
  const listing = listDirCached(dir, { suffix: ".json" });
  const hit = parsed.get(dir);
  if (hit !== undefined && hit.signature === listing.signature) return [...(hit.items as T[])];
  const out: T[] = [];
  for (const name of listing.names) {
    const m = /^(\d+)\.json$/.exec(name);
    if (!m) continue;
    const path = join(dir, name);
    out.push(loadNumbered<T>(path, Number(m[1])));
  }
  out.sort((a, b) => a.number - b.number);
  parsed.set(dir, { signature: listing.signature, items: out });
  return [...out];
}

export function readSeedIssues(seedDir: string): SeedIssue[] {
  return readDir<SeedIssue>(seedDir, ISSUES_DIR);
}

export function readSeedPulls(seedDir: string): SeedPull[] {
  return readDir<SeedPull>(seedDir, PULLS_DIR);
}

export function readSeedIssue(seedDir: string, number: number): SeedIssue | undefined {
  return readOne<SeedIssue>(seedDir, ISSUES_DIR, number);
}

export function readSeedPull(seedDir: string, number: number): SeedPull | undefined {
  return readOne<SeedPull>(seedDir, PULLS_DIR, number);
}

// 沒有那一筆（或沒有檔）回 undefined。
export function readSeedPullDetail(seedDir: string, number: number): SeedPullDetailEntry | undefined {
  const path = join(seedDir, DETAILS_DIR, `${number}.json`);
  if (!existsSync(path)) return undefined;
  return load<SeedPullDetailEntry>(path);
}

// 給測試用：把陣列寫成一筆一檔。先清掉原來的目錄再寫：原來是指回真 seed/ 的符號連結時，不會寫穿它。
function writeDir(seedDir: string, dirName: string, items: readonly unknown[]): void {
  const dir = join(seedDir, dirName);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  for (const item of items) {
    const n = (item as { number?: unknown })?.number;
    writeFileSync(join(dir, `${n}.json`), JSON.stringify(item, null, 2));
  }
}

export function writeSeedIssues(seedDir: string, issues: readonly unknown[]): void {
  writeDir(seedDir, ISSUES_DIR, issues);
}

export function writeSeedPulls(seedDir: string, pulls: readonly unknown[]): void {
  writeDir(seedDir, PULLS_DIR, pulls);
}
