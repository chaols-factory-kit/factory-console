// 更新日誌的合成（specs/update-log design 6.1）。
// 純函式：輸入三份既有資料（任務、PR、規格檔案），不打任何新請求。
import { OUTER_LABEL } from "../../shared/outer-loop.ts";
import { compareSeverity, deriveSeverity, type SeverityLevel } from "../../shared/severity.ts";
import type { EvidenceRef, UpdateLogItem, UpdateLogKind, UpdateLogTier } from "../../shared/update-log.ts";
import { matchPulls } from "../line/pull.ts";
import type { EvidenceFile, IssueRef, PullInfo, SpecFile } from "../source/types.ts";
import { pickEvidence } from "./pick-evidence.ts";

const KINDS: Record<string, UpdateLogKind> = {
  "fac-kind-feature": "feature",
  "fac-kind-bug": "bug",
  "fac-kind-copy": "copy",
};

export interface SpecUpdate {
  title: string;
  summary: string;
  minor: boolean;
  tier: UpdateLogTier | null;
}

const TIERS: readonly UpdateLogTier[] = ["added", "improved", "fixed"];
const tierOf = (v: unknown): UpdateLogTier | null => TIERS.find((t) => t === v) ?? null;

function parseObject(content: string): Record<string, unknown> | null {
  try {
    const json: unknown = JSON.parse(content);
    return typeof json === "object" && json !== null && !Array.isArray(json) ? (json as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const nonEmpty = (v: unknown): v is string => typeof v === "string" && v.trim() !== "";

// specs/<名稱>/update.json。解析失敗、欄位缺、型別不對一律回 null（當漏寫）。
export function parseSpecUpdate(content: string): SpecUpdate | null {
  const o = parseObject(content);
  if (!o || !nonEmpty(o.title) || !nonEmpty(o.summary) || typeof o.minor !== "boolean") return null;
  return { title: o.title, summary: o.summary, minor: o.minor, tier: tierOf(o.tier) };
}

// docs/update-log/<任務編號>.json。只有 title。
export function parseTaskUpdate(content: string): { title: string } | null {
  const o = parseObject(content);
  return o && nonEmpty(o.title) ? { title: o.title } : null;
}

interface SpecInfo {
  name: string;
  phase: string | null;
  update: SpecUpdate | null;
}

// 以 spec.json 的 issue 為鍵。同一個編號有多個功能時取名稱排最前的，輸出才穩定。
function specsByIssue(files: SpecFile[]): Map<number, SpecInfo> {
  const byPath = new Map(files.map((f) => [f.path, f]));
  const out = new Map<number, SpecInfo>();
  const sorted = [...files].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  for (const f of sorted) {
    const m = /^specs\/([^/]+)\/spec\.json$/.exec(f.path);
    if (!m) continue;
    const o = parseObject(f.content);
    const issue = o?.issue;
    if (typeof issue !== "number" || !Number.isInteger(issue) || issue <= 0 || out.has(issue)) continue;
    const name = m[1] as string;
    const upd = byPath.get(`specs/${name}/update.json`);
    out.set(issue, {
      name,
      phase: typeof o?.phase === "string" ? o.phase : null,
      update: upd ? parseSpecUpdate(upd.content) : null,
    });
  }
  return out;
}

function kindOf(labels: string[]): UpdateLogKind | undefined {
  for (const l of labels) {
    const k = KINDS[l];
    if (k) return k;
  }
  return undefined;
}

// 一則的已合併 PR：主任務自己的，加上它每一個子任務（parent 等於主任務）的。
function mergedPullsOf(issue: IssueRef, issues: IssueRef[], pulls: PullInfo[]): PullInfo[] {
  const owners = [issue, ...issues.filter((i) => i.parent === issue.number)];
  const seen = new Set<number>();
  const out: PullInfo[] = [];
  for (const o of owners) {
    for (const p of matchPulls(o.number, pulls)) {
      if (p.state !== "merged" || seen.has(p.number)) continue;
      seen.add(p.number);
      out.push(p);
    }
  }
  return out;
}

// 最高的等級。withChildren 時算上子任務。讀不到的那一筆不參與，全部讀不到是 null。
function highestSeverity(issue: IssueRef, issues: IssueRef[], withChildren: boolean): SeverityLevel | null {
  const owners = withChildren ? [issue, ...issues.filter((i) => i.parent === issue.number)] : [issue];
  let best = deriveSeverity([]);
  for (const o of owners) {
    const s = deriveSeverity(o.labels);
    if (s.level !== null && compareSeverity(s, best) < 0) best = s;
  }
  return best.level;
}

// 要讀證據資料夾的 PR 編號：每一個已關任務（主任務）與它子任務的已合併 PR。
export function evidencePullNumbers(issues: IssueRef[], pulls: PullInfo[]): number[] {
  const out = new Set<number>();
  for (const issue of issues) {
    if (issue.state !== "closed" || issue.parent !== undefined) continue;
    for (const p of mergedPullsOf(issue, issues, pulls)) out.add(p.number);
  }
  return [...out].sort((a, b) => a - b);
}

// evidenceFiles：PR 編號對到它證據資料夾的檔案清單。沒給（或沒有那個 PR）就是沒有證據。
export function composeUpdateLog(
  issues: IssueRef[],
  pulls: PullInfo[],
  files: SpecFile[],
  evidenceFiles: ReadonlyMap<number, EvidenceFile[]> = new Map(),
): UpdateLogItem[] {
  const specs = specsByIssue(files);
  const evidenceOf = (issue: IssueRef): EvidenceRef[] =>
    mergedPullsOf(issue, issues, pulls).flatMap((p) => pickEvidence(p.number, p.head_sha, evidenceFiles.get(p.number) ?? []));
  const taskFiles = new Map<number, string>();
  for (const f of files) {
    const m = /^docs\/update-log\/(\d+)\.json$/.exec(f.path);
    if (m) taskFiles.set(Number(m[1]), f.content);
  }

  const items: UpdateLogItem[] = [];
  for (const issue of issues) {
    // 1. 候選：已關、不帶 fac-kind-chore。
    if (issue.state !== "closed" || !issue.closed_at) continue;
    if (issue.labels.includes("fac-kind-chore")) continue;
    // 外迴圈任務改的是工廠，不是產品。
    if (issue.labels.includes(OUTER_LABEL)) continue;
    // 2. 有父任務的不放。
    if (issue.parent !== undefined) continue;
    // 沒有類型標籤的拿不到類型，不放。
    const kind = kindOf(issue.labels);
    if (!kind) continue;

    const spec = specs.get(issue.number);
    // 沒有規格的要有已合併的 PR。有規格的不查 PR，看 phase。
    if (!spec && !matchPulls(issue.number, pulls).some((p) => p.state === "merged")) continue;
    if (spec) {
      // 3. phase 要是 done 才放。
      if (spec.phase !== "done") continue;
      // 4. 有規格：update.json 有且不是小事 → 一般；minor → 小事；沒有 → 漏寫，仍是一般的則。
      items.push(
        spec.update
          ? {
              issue: issue.number,
              title: spec.update.title,
              summary: spec.update.minor ? "" : spec.update.summary,
              kind,
              tier: spec.update.tier,
              severity: highestSeverity(issue, issues, true),
              shipped_at: issue.closed_at,
              spec: spec.name,
              minor: spec.update.minor,
              missing: false,
              evidence: evidenceOf(issue),
            }
          : {
              issue: issue.number,
              title: issue.title,
              summary: "",
              kind,
              tier: null,
              severity: highestSeverity(issue, issues, true),
              shipped_at: issue.closed_at,
              spec: spec.name,
              minor: false,
              missing: true,
              evidence: evidenceOf(issue),
            },
      );
      continue;
    }
    // 5. 沒規格：<N>.json 有 → 小事；沒有 → 漏寫，小事，標題用任務原本的。
    const written = taskFiles.has(issue.number) ? parseTaskUpdate(taskFiles.get(issue.number) as string) : null;
    items.push({
      issue: issue.number,
      title: written ? written.title : issue.title,
      summary: "",
      kind,
      tier: null,
      severity: highestSeverity(issue, issues, false),
      shipped_at: issue.closed_at,
      spec: null,
      minor: true,
      missing: !written,
      evidence: evidenceOf(issue),
    });
  }
  // 6. 依 shipped_at 由新到舊；同時間依編號大到小，輸出才穩定。
  return items.sort((a, b) => {
    const d = Date.parse(b.shipped_at) - Date.parse(a.shipped_at);
    return d !== 0 && !Number.isNaN(d) ? d : b.issue - a.issue;
  });
}
