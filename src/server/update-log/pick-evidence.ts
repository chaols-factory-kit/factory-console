// 證據挑選（specs/update-log-redesign design 6.1）。
// 純函式：輸入一個 PR 的證據檔清單與合併的 head commit，輸出放進一則的圖與影片。
// 規則靠檔名與資料夾，是啟發式的，全部集中在這一個檔。
import type { EvidenceRef } from "../../shared/update-log.ts";
import type { EvidenceFile } from "../source/types.ts";

import { isRecording, isSkipped, latestRound, posterFor } from "../evidence/layout.ts";

const IMAGE_EXT = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif"]);
const VIDEO_EXT = new Set([".webm", ".mp4"]);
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
  // 只取最後那一版：合併的 head commit；對不上就取檔案時間最新的 commit 資料夾（規則在 layout.ts）。
  const kept = latestRound(files, headSha).files;

  const candidates = kept.filter(({ rel }) => {
    const base = rel[rel.length - 1] as string;
    if (isSkipped(rel)) return false;
    // 錄影在 run1/<子資料夾>/，子資料夾名稱由驗證站決定，不拿來判斷方案圖。
    if (isPlanPath(isRecording(rel) ? [base] : rel)) return false;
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
    if (!VIDEO_EXT.has(extOf(name))) return { pull, path: file.name, kind: "image", name };
    const poster = posterFor(rel, kept);
    return { pull, path: file.name, kind: "video", name, ...(poster !== null ? { poster } : {}) };
  });
  // 圖在前、影片在後；各自照路徑排。
  const byPath = (a: EvidenceRef, b: EvidenceRef): number => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
  return [...refs.filter((r) => r.kind === "image").sort(byPath), ...refs.filter((r) => r.kind === "video").sort(byPath)];
}
