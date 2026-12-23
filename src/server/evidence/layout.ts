// 證據的放法規則（specs/evidence-find-folders design 6.1）。
// 純函式：驗證與更新日誌共用，決定哪個 commit 資料夾、哪一輪最新、哪些子資料夾不算、哪些是錄影。
import type { EvidenceFile } from "../source/types.ts";

// commit 資料夾名稱：七到四十碼十六進位。
export const COMMIT_DIR = /^[0-9a-f]{7,40}$/i;
// 不是證據的子資料夾：兩次比對的第二次、腳本、基準圖。
export const SKIP_DIRS: ReadonlySet<string> = new Set(["run2", "script", "snapshots"]);
const VIDEO_EXT = new Set([".webm", ".mp4"]);

export interface RoundFile {
  file: EvidenceFile;
  // 去掉 commit 資料夾之後的路徑片段。沒有 commit 資料夾時就是整條路徑。
  rel: string[];
}

export interface Round {
  commit: string | null;
  files: RoundFile[];
}

function extOf(file: string): string {
  const i = file.lastIndexOf(".");
  return i <= 0 ? "" : file.slice(i).toLowerCase();
}

// 一邊是另一邊的開頭就算同一個 commit，大小寫不分。
export function sameCommit(a: string, b: string): boolean {
  const x = a.toLowerCase();
  const y = b.toLowerCase();
  return x.startsWith(y) || y.startsWith(x);
}

// 指定 commit 的那一輪。只認 commit 資料夾，對不上就是空，不退回最新一輪。
export function roundOf(files: readonly EvidenceFile[], commit: string): Round {
  const matched = files.filter((f) => {
    const top = f.name.split("/")[0] ?? "";
    return f.name.includes("/") && COMMIT_DIR.test(top) && sameCommit(top, commit);
  });
  const dir = matched[0]?.name.split("/")[0];
  if (dir === undefined) return { commit, files: [] };
  return {
    commit: dir,
    files: matched
      .filter((f) => f.name.startsWith(`${dir}/`))
      .map((file) => ({ file, rel: file.name.split("/").slice(1) })),
  };
}

export function latestRound(files: readonly EvidenceFile[], headSha?: string): Round {
  const withCommit = files.filter((f) => COMMIT_DIR.test(f.name.split("/")[0] ?? "") && f.name.includes("/"));
  if (withCommit.length === 0) {
    return { commit: null, files: files.map((file) => ({ file, rel: file.name.split("/") })) };
  }
  const folders = [...new Set(withCommit.map((f) => f.name.split("/")[0] as string))];
  const head = headSha?.slice(0, 7);
  let chosen = head ? folders.find((d) => sameCommit(d, head)) : undefined;
  if (chosen === undefined) {
    const newest = (d: string): number =>
      Math.max(...withCommit.filter((f) => f.name.startsWith(`${d}/`)).map((f) => f.mtime ?? 0));
    chosen = [...folders].sort((a, b) => newest(a) - newest(b) || (a < b ? -1 : 1)).at(-1) as string;
  }
  const dir = chosen;
  return {
    commit: dir,
    files: withCommit
      .filter((f) => f.name.startsWith(`${dir}/`))
      .map((file) => ({ file, rel: file.name.split("/").slice(1) })),
  };
}

// rel 的任一層資料夾（不含檔名）在 SKIP_DIRS 裡。
export function isSkipped(rel: readonly string[]): boolean {
  return rel.slice(0, -1).some((d) => SKIP_DIRS.has(d.toLowerCase()));
}

const POSTER_EXT = new Set([".png", ".jpg", ".jpeg", ".webp"]);
const COMPARE_WORDS = ["diff", "expected", "actual"];

// 一段錄影同資料夾、檔名排序最前的截圖，回它的 file.name。沒有就 null。
// 比對圖（diff、expected、actual）不算截圖，跳過的資料夾不算，不跨資料夾。
export function posterFor(rel: readonly string[], round: readonly RoundFile[]): string | null {
  const dir = rel.slice(0, -1).join("/");
  let best: { base: string; name: string } | null = null;
  for (const { file, rel: r } of round) {
    if (r.slice(0, -1).join("/") !== dir || isSkipped(r)) continue;
    const base = r[r.length - 1] ?? "";
    if (!POSTER_EXT.has(extOf(base))) continue;
    const lower = base.toLowerCase();
    if (COMPARE_WORDS.some((w) => lower.includes(w))) continue;
    if (best === null || base < best.base || (base === best.base && file.name < best.name)) {
      best = { base, name: file.name };
    }
  }
  return best === null ? null : best.name;
}

// 副檔名是 .webm 或 .mp4，而且在 run1/ 底下任一層。
export function isRecording(rel: readonly string[]): boolean {
  const base = rel[rel.length - 1] ?? "";
  if (!VIDEO_EXT.has(extOf(base))) return false;
  return rel.slice(0, -1).some((d) => d.toLowerCase() === "run1");
}
