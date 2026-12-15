import { realpathSync, statSync } from "node:fs";
import { join, sep } from "node:path";
import type { EvidenceBlob, EvidenceFile } from "../source/types.ts";
import { listDirCached, readBytesCached } from "./fs-cache.ts";

// 讀 local_path 底下 .factory/evidence/pr-<編號>/ 的證據檔。只認一個 PR 的證據資料夾。
// 真實路徑落在證據資料夾外（symlink）一律當沒有。任何錯誤都回空或 undefined，
// 不把例外往外丟，所以本機的絕對路徑不會出現在訊息裡。

// 列表只看這兩個子資料夾。
const SUBDIRS = ["shots", "run1"] as const;

export interface LocalEvidence {
  list(number: number): EvidenceFile[];
  read(number: number, path: string): EvidenceBlob | undefined;
}

function validNumber(n: number): boolean {
  return Number.isInteger(n) && n > 0;
}

// 證據資料夾的真實路徑。它或它的上層是 symlink、或不存在，就是 undefined。
function resolveRoot(localPath: string, number: number): string | undefined {
  try {
    const expected = join(realpathSync(localPath), ".factory", "evidence", `pr-${number}`);
    const actual = realpathSync(join(localPath, ".factory", "evidence", `pr-${number}`));
    return actual === expected ? actual : undefined;
  } catch {
    return undefined;
  }
}

// 一般檔案，而且真實路徑在證據資料夾裡面。回真實路徑與大小。
function resolveFile(root: string, path: string): { real: string; size: number } | undefined {
  try {
    const real = realpathSync(path);
    if (!real.startsWith(root + sep)) return undefined;
    const s = statSync(real);
    return s.isFile() ? { real, size: s.size } : undefined;
  } catch {
    return undefined;
  }
}

function resolveDir(root: string, path: string): string | undefined {
  try {
    const real = realpathSync(path);
    if (!real.startsWith(root + sep)) return undefined;
    return statSync(real).isDirectory() ? real : undefined;
  } catch {
    return undefined;
  }
}

export function createLocalEvidence({ localPath }: { localPath: string }): LocalEvidence {
  return {
    list(number) {
      if (!validNumber(number)) return [];
      const root = resolveRoot(localPath, number);
      if (root === undefined) return [];
      const out: EvidenceFile[] = [];
      for (const sub of SUBDIRS) {
        const dir = resolveDir(root, join(root, sub));
        if (dir === undefined) continue;
        let names: readonly string[];
        try {
          names = listDirCached(dir).names;
        } catch {
          continue;
        }
        for (const name of names) {
          const f = resolveFile(root, join(dir, name));
          if (f) out.push({ name: `${sub}/${name}`, size: f.size });
        }
      }
      return out;
    },

    read(number, path) {
      if (!validNumber(number)) return undefined;
      const segments = path.split("/");
      if (segments.some((s) => s === "" || s === "." || s === ".." || s.includes("\\"))) return undefined;
      const root = resolveRoot(localPath, number);
      if (root === undefined) return undefined;
      const f = resolveFile(root, join(root, ...segments));
      if (!f) return undefined;
      try {
        return { name: segments[segments.length - 1] as string, data: readBytesCached(f.real) };
      } catch {
        return undefined;
      }
    },
  };
}
