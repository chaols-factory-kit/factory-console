// 證據挑選（specs/update-log-redesign design 6.1）。
// 純函式：輸入一個 PR 的證據檔清單與合併的 head commit，輸出放進一則的圖與影片。
// 規則靠檔名與資料夾，是啟發式的，全部集中在這一個檔。
import type { EvidenceRef } from "../../shared/update-log.ts";
import type { EvidenceFile } from "../source/types.ts";

const COMMIT_DIR = /^[0-9a-f]{7,40}$/i;
const IMAGE_EXT = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif"]);
const VIDEO_EXT = new Set([".webm", ".mp4"]);
// 不是證據的子資料夾：兩次比對的第二次、腳本、基準圖。
const SKIP_DIRS = new Set(["run2", "script", "snapshots"]);
const PLAN_WORDS = new Set(["ui", "plan", "plans", "mockup", "mockups"]);
const DIFF_WORDS = ["diff", "expected", "actual"];
const HOME_PREFIXES = ["home", "smoke", "landing", "health"];
const RETRY_SUFFIX = /(-2|-retry|-again)$/i;

function extOf(file: string): string {
  const i = file.lastIndexOf(".");
  return i <= 0 ? "" : file.slice(i).toLowerCase();
}

const stemOf = (file: string): string => {
  const e = extOf(file);
  return e ? file.slice(0, -e.length) : file;
};

// 只認 commit 資料夾的前七碼互相吻合（一邊是另一邊的開頭）。
function sameCommit(a: string, b: string): boolean {
  const x = a.toLowerCase();
  const y = b.toLowerCase();
  return x.startsWith(y) || y.startsWith(x);
}

function isPlanPath(segments: string[]): boolean {
  // 資料夾與檔名都拆成單字比，避免 explanation 這種字裡剛好有 plan。
  return segments.some((s) =>
    s
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .some((w) => PLAN_WORDS.has(w)),
  );
}

export function pickEvidence(pull: number, headSha: string, files: EvidenceFile[]): EvidenceRef[] {
  const withCommit = files.filter((f) => COMMIT_DIR.test(f.name.split("/")[0] ?? "") && f.name.includes("/"));
  let kept: { file: EvidenceFile; rel: string[] }[];
  if (withCommit.length > 0) {
    // 只取最後那一版：合併的 head commit；對不上就取檔案時間最新的 commit 資料夾。
    const folders = [...new Set(withCommit.map((f) => f.name.split("/")[0] as string))];
    let chosen = folders.find((d) => sameCommit(d, headSha.slice(0, 7)));
    if (chosen === undefined) {
      const newest = (d: string): number =>
        Math.max(...withCommit.filter((f) => f.name.startsWith(`${d}/`)).map((f) => f.mtime ?? 0));
      chosen = [...folders].sort((a, b) => newest(a) - newest(b) || (a < b ? -1 : 1)).at(-1) as string;
    }
    kept = withCommit
      .filter((f) => f.name.startsWith(`${chosen}/`))
      .map((file) => ({ file, rel: file.name.split("/").slice(1) }));
  } else {
    // 老形狀：shots、run1 直接在 PR 底下。
    kept = files.map((file) => ({ file, rel: file.name.split("/") }));
  }

  const candidates = kept.filter(({ rel }) => {
    const base = rel[rel.length - 1] as string;
    const dirs = rel.slice(0, -1);
    if (dirs.some((d) => SKIP_DIRS.has(d.toLowerCase()))) return false;
    if (isPlanPath(rel)) return false;
    const lower = base.toLowerCase();
    if (DIFF_WORDS.some((w) => lower.includes(w))) return false;
    if (HOME_PREFIXES.some((p) => lower.startsWith(p))) return false;
    const e = extOf(base);
    return IMAGE_EXT.has(e) || VIDEO_EXT.has(e);
  });

  // 同一件事第二次錄：去掉結尾後同名的只留一個，沒有後綴的優先。
  const groups = new Map<string, { file: EvidenceFile; rel: string[]; suffixed: boolean }>();
  const sorted = [...candidates].sort((a, b) => (a.file.name < b.file.name ? -1 : a.file.name > b.file.name ? 1 : 0));
  for (const c of sorted) {
    const base = c.rel[c.rel.length - 1] as string;
    const stem = stemOf(base);
    const suffixed = RETRY_SUFFIX.test(stem);
    const key = `${c.rel.slice(0, -1).join("/")}/${stem.replace(RETRY_SUFFIX, "").toLowerCase()}${extOf(base)}`;
    const have = groups.get(key);
    if (!have || (have.suffixed && !suffixed)) groups.set(key, { ...c, suffixed });
  }

  const refs: EvidenceRef[] = [...groups.values()].map(({ file, rel }) => {
    const name = rel[rel.length - 1] as string;
    return { pull, path: file.name, kind: VIDEO_EXT.has(extOf(name)) ? "video" : "image", name };
  });
  // 圖在前、影片在後；各自照路徑排。
  const byPath = (a: EvidenceRef, b: EvidenceRef): number => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
  return [...refs.filter((r) => r.kind === "image").sort(byPath), ...refs.filter((r) => r.kind === "video").sort(byPath)];
}
