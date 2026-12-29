import { existsSync } from "node:fs";
import { join } from "node:path";
import { readJsonCached } from "../local/fs-cache.ts";
import type { UpgradeRequest } from "./types.ts";

// 預覽 ?seed-scaffold=<名>：造出「與腳手架差異」的每一種狀態。只有 seed 模式讀，github.ts 叫不到它。
// 一個情境一個檔 seed/scaffold-diff/<名>.json：安裝版本、升級檔內容、升級任務。預覽不讀 manifest.json。
// 名字見 specs/scaffold-diff/design.md 6.1。

export const SEED_SCAFFOLD_NAMES = [
  "available",
  "long",
  "loosen",
  "blocked",
  "upgrading",
  "waiting",
  "stopped",
  "skipped",
  "latest",
  "latest-docs",
  "unknown",
] as const;
export type SeedScaffoldName = (typeof SEED_SCAFFOLD_NAMES)[number];

// 只認清單裡的值：它會拿來組路徑。沒帶、不認得都是 available。
export function parseSeedScaffold(raw: string | null | undefined): SeedScaffoldName {
  return SEED_SCAFFOLD_NAMES.find((n) => n === raw) ?? "available";
}

export interface SeedScaffold {
  installed: string | null;
  upgrade: unknown;
  requests: UpgradeRequest[];
}

// 沒有那個檔（測試用的小 seed/）回 undefined。
export function readSeedScaffold(seedDir: string, name: SeedScaffoldName): SeedScaffold | undefined {
  const path = join(seedDir, "scaffold-diff", `${name}.json`);
  return existsSync(path) ? (structuredClone(readJsonCached(path)) as SeedScaffold) : undefined;
}
