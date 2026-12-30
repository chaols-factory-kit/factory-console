// 「與腳手架差異」：server 算好交給前端的形狀，與派工認的三個標籤。
// 規則見 specs/scaffold-diff/design.md 6.1。

export const UPGRADE_LABEL = "fac-upgrade";
export const UPGRADE_SKIP_LABEL = "fac-upgrade-skip";
export const UPGRADE_CONFIRM_LABEL = "fac-upgrade-confirm";

// 帶這兩個標籤的是升級與略過的請求，不是產品產線的任務。
export function isUpgradeRequest(labels: readonly string[]): boolean {
  return labels.includes(UPGRADE_LABEL) || labels.includes(UPGRADE_SKIP_LABEL);
}

export interface ScaffoldVersion {
  commit: string;
  date: string | null;
}

export interface ScaffoldChange {
  title: string;
  stations: string | null;
  before: string | null;
  after: string | null;
  gates: "stricter" | "looser" | "same" | null;
  noted: boolean;
}

// 會讓關卡變鬆的一項。gates 是放掉的格；升級檔沒有寫就是空的。
export interface ScaffoldLooser {
  title: string;
  gates: string[];
}

export interface ScaffoldChecks {
  untouched: { ok: boolean; files: string[] };
  gates: { ok: boolean; looser: ScaffoldLooser[]; unknown: string[] };
  manual: { ok: boolean; files: string[] };
}

// 確認升級時畫面送的 released：checks.gates 的 looser 接上 unknown，原樣送。
export type ScaffoldReleased = (ScaffoldLooser | string)[];

export interface ScaffoldCard {
  issue: number;
  state: "waiting-owner" | "stopped";
  why: string | null;
}

export type ScaffoldView = { card: ScaffoldCard | null } & (
  | { ok: false; reason: string; checkedAt: string | null }
  | { ok: true; state: "latest"; checkedAt: string; installed: ScaffoldVersion; newerExists: boolean }
  | {
      ok: true;
      state: "available" | "skipped" | "upgrading" | "waiting-owner" | "stopped";
      checkedAt: string;
      current: ScaffoldVersion;
      latest: ScaffoldVersion;
      changes: ScaffoldChange[];
      checks: ScaffoldChecks;
      why: string | null; // 停下來的原因
      confirmIssue: number | null; // 有值：按「升級」是在這一筆確認
    }
);
