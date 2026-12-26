import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { MergedStore } from "./types.ts";

// 「已合併的分支 head」的磁碟存放。只認識介面與一個檔案路徑。
// 不匯入日誌。檔案只有 version、repo、heads，不含權杖、標頭、分支名。

export function mergedPath(home: string, owner: string, repo: string): string {
  return join(home, ".local", "share", "factory-console", "cache", `${owner}__${repo}.merged-branches.json`);
}

function headsOf(raw: unknown, repo: string): string[] {
  if (typeof raw !== "object" || raw === null) return [];
  const { version, repo: saved, heads } = raw as Record<string, unknown>;
  if (version !== 1 || saved !== repo || !Array.isArray(heads)) return [];
  return heads.every((h): h is string => typeof h === "string") ? heads : [];
}

export function createMergedStore(opts: { file: string; repo: string }): MergedStore {
  const { file, repo } = opts;
  return {
    async load() {
      try {
        return headsOf(JSON.parse(await readFile(file, "utf8")), repo);
      } catch {
        return [];
      }
    },

    async save(heads) {
      await mkdir(dirname(file), { recursive: true, mode: 0o700 });
      const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
      await writeFile(tmp, JSON.stringify({ version: 1, repo, heads }), { mode: 0o600 });
      await rename(tmp, file);
    },
  };
}
