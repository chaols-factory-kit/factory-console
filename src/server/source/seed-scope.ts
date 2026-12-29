// 預覽 ?seed-tasks=<編號,編號>：只回清單裡的任務。只有 seed 來源用，github.ts 叫不到它。
// 規則見 specs/preview-task-seed/design.md 第 6 節 B1。
import { readSeedIssues } from "./seed-data.ts";

// 逗號分開的正整數，去重、由小到大。其他值（沒帶、空的、all、打錯）回 undefined，讀整包。
export function parseSeedTasks(raw: string | null | undefined): number[] | undefined {
  if (raw === null || raw === undefined) return undefined;
  const out = new Set<number>();
  for (const part of raw.split(",")) {
    if (!/^[1-9]\d*$/.test(part)) return undefined;
    const n = Number(part);
    if (!Number.isSafeInteger(n)) return undefined;
    out.add(n);
  }
  return [...out].sort((a, b) => a - b);
}

// 清單 ∪ 它們的主任務 ∪ 它們的子任務，只展開一層。關係寫在主任務或子任務哪一邊都算。
// seed 裡沒有的編號不算。
export function visibleTasks(seedDir: string, listed: readonly number[]): Set<number> {
  const issues = readSeedIssues(seedDir);
  const exists = new Set(issues.map((i) => i.number));
  const wanted = new Set(listed.filter((n) => exists.has(n)));
  const out = new Set(wanted);
  const add = (n: unknown): void => {
    if (typeof n === "number" && exists.has(n)) out.add(n);
  };
  for (const issue of issues) {
    const parent = issue.relations?.parent;
    const subs: unknown = issue.relations?.sub_issues;
    const children: unknown[] = Array.isArray(subs) ? subs : [];
    if (wanted.has(issue.number)) {
      add(parent);
      children.forEach(add);
    }
    if (typeof parent === "number" && wanted.has(parent)) out.add(issue.number);
    if (children.some((n) => typeof n === "number" && wanted.has(n))) out.add(issue.number);
  }
  return out;
}
