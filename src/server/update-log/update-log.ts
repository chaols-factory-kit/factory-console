// 更新日誌的合成（specs/update-log design 6.1）。
// 純函式：輸入三份既有資料（任務、PR、規格檔案），不打任何新請求。
import type { UpdateLogItem, UpdateLogKind } from "../../shared/update-log.ts";
import { matchPulls } from "../line/pull.ts";
import type { IssueRef, PullInfo, SpecFile } from "../source/types.ts";

const KINDS: Record<string, UpdateLogKind> = {
  "fac-kind-feature": "feature",
  "fac-kind-bug": "bug",
  "fac-kind-copy": "copy",
};

// 規格站開子任務的固定標題：`<功能> 第 <K> 塊：…`
const SUBTASK_TITLE = /第 \d+ 塊：/;

export interface SpecUpdate {
  title: string;
  summary: string;
  minor: boolean;
}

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
  return { title: o.title, summary: o.summary, minor: o.minor };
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

export function composeUpdateLog(issues: IssueRef[], pulls: PullInfo[], files: SpecFile[]): UpdateLogItem[] {
  const specs = specsByIssue(files);
  const taskFiles = new Map<number, string>();
  for (const f of files) {
    const m = /^docs\/update-log\/(\d+)\.json$/.exec(f.path);
    if (m) taskFiles.set(Number(m[1]), f.content);
  }

  const items: UpdateLogItem[] = [];
  for (const issue of issues) {
    // 1. 候選：已關、有已合併的 PR、不帶 fac-kind-chore。
    if (issue.state !== "closed" || !issue.closed_at) continue;
    if (issue.labels.includes("fac-kind-chore")) continue;
    if (!matchPulls(issue.number, pulls).some((p) => p.state === "merged")) continue;
    // 2. 子任務不放。
    if (SUBTASK_TITLE.test(issue.title)) continue;
    // 沒有類型標籤的拿不到類型，不放。
    const kind = kindOf(issue.labels);
    if (!kind) continue;

    const spec = specs.get(issue.number);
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
              shipped_at: issue.closed_at,
              spec: spec.name,
              minor: spec.update.minor,
              missing: false,
            }
          : {
              issue: issue.number,
              title: issue.title,
              summary: "",
              kind,
              shipped_at: issue.closed_at,
              spec: spec.name,
              minor: false,
              missing: true,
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
      shipped_at: issue.closed_at,
      spec: null,
      minor: true,
      missing: !written,
    });
  }
  // 6. 依 shipped_at 由新到舊；同時間依編號大到小，輸出才穩定。
  return items.sort((a, b) => {
    const d = Date.parse(b.shipped_at) - Date.parse(a.shipped_at);
    return d !== 0 && !Number.isNaN(d) ? d : b.issue - a.issue;
  });
}
