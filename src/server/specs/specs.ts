// B6：讀規格、改檔案、核准、退回。
// 寫入一律走 B4 的 commitFile 與 postComment，這裡不自己送任何 GitHub 請求。
import { DOC_STALE, type EventResult, type SpecFeature } from "../../shared/model.ts";
import type { EventContext } from "../events/context.ts";
import { STALE } from "../events/labels.ts";
import { commitFile, postComment } from "../events/writer.ts";
import type { ReadSource, SpecFile } from "../source/types.ts";

// 改檔案只認這三個。spec.json 不在裡面。
export const EDITABLE_FILES = ["requirements.md", "design.md", "tasks.md"] as const;
export type EditableFile = (typeof EDITABLE_FILES)[number];

export const GATES = ["requirements", "design", "tasks"] as const;
export type Gate = (typeof GATES)[number];

// 退回那一道之後 phase 變成什麼。
const PHASE_AFTER_RETURN: Record<Gate, string> = {
  requirements: "initialized",
  design: "requirements-generated",
  tasks: "design-generated",
};

// <feature> 的規則同 events/writer.ts 的 SPEC_PATH。
const FEATURE = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

export const isValidFeature = (name: string): boolean => FEATURE.test(name);

export interface Latest {
  content: string;
  sha: string;
}

// sha 對不上時多帶最新內容，讓畫面顯示差異。
export type SpecResult = EventResult | { ok: false; error: string; latest: Latest };

export interface GateState {
  generated: boolean;
  approved: boolean;
}

export interface SpecSummary {
  name: string;
  issue: number | null;
  phase: string | null;
  approvals: Record<Gate, GateState> | null;
}

const fail = (error: string): SpecResult => ({ ok: false, error });

export interface ParsedSpec {
  issue: number | null;
  phase: string | null;
  approvals: Record<Gate, GateState> | null;
  json: Record<string, unknown> | null;
}

function parseSpecJson(content: string): ParsedSpec {
  let json: unknown;
  try {
    json = JSON.parse(content);
  } catch {
    return { issue: null, phase: null, approvals: null, json: null };
  }
  if (typeof json !== "object" || json === null || Array.isArray(json)) {
    return { issue: null, phase: null, approvals: null, json: null };
  }
  const o = json as Record<string, unknown>;
  const issue = typeof o.issue === "number" && Number.isInteger(o.issue) && o.issue > 0 ? o.issue : null;
  const phase = typeof o.phase === "string" ? o.phase : null;
  let approvals: Record<Gate, GateState> | null = null;
  const a = o.approvals;
  if (typeof a === "object" && a !== null) {
    const out = {} as Record<Gate, GateState>;
    let all = true;
    for (const g of GATES) {
      const s = (a as Record<string, unknown>)[g];
      if (typeof s === "object" && s !== null) {
        out[g] = {
          generated: (s as Record<string, unknown>).generated === true,
          approved: (s as Record<string, unknown>).approved === true,
        };
      } else all = false;
    }
    if (all) approvals = out;
  }
  return { issue, phase, approvals, json: o };
}

function filesOf(all: SpecFile[], feature: string): Map<string, SpecFile> {
  const prefix = `specs/${feature}/`;
  const m = new Map<string, SpecFile>();
  for (const f of all) if (f.path.startsWith(prefix) && !f.path.slice(prefix.length).includes("/")) m.set(f.path.slice(prefix.length), f);
  return m;
}

// 讀：全部功能的名稱與狀態。
export async function listSpecs(reader: ReadSource): Promise<SpecSummary[]> {
  const all = await reader.listSpecFiles();
  const names = new Set<string>();
  for (const f of all) {
    const m = /^specs\/([^/]+)\//.exec(f.path);
    if (m) names.add(m[1] as string);
  }
  return [...names].sort().map((name) => {
    const sj = filesOf(all, name).get("spec.json");
    const p = sj ? parseSpecJson(sj.content) : { issue: null, phase: null, approvals: null };
    return { name, issue: p.issue, phase: p.phase, approvals: p.approvals };
  });
}

// 讀：一個功能的 spec.json 與三份文件。沒有 spec.json 就是沒有這個功能。
export async function readSpec(reader: ReadSource, feature: string): Promise<SpecFeature | undefined> {
  if (!FEATURE.test(feature)) return undefined;
  return assembleSpec(await reader.listSpecFiles(), feature);
}

// 從檔案清單組出一個功能。readSpec 與 /api/specs/:feature/load 共用。
export function assembleSpec(all: SpecFile[], feature: string): SpecFeature | undefined {
  if (!FEATURE.test(feature)) return undefined;
  const files = filesOf(all, feature);
  const sj = files.get("spec.json");
  if (!sj) return undefined;
  const docs: SpecFeature["files"] = {};
  for (const name of EDITABLE_FILES) {
    const f = files.get(name);
    if (f) docs[name] = { content: f.content, sha: f.sha };
  }
  // 畫面方案：specs/<feature>/ui/<名稱>.html。前端靠 files 裡有沒有它判斷「有沒有畫面」。
  const uiPrefix = `specs/${feature}/ui/`;
  for (const f of all) {
    const name = f.path.startsWith(uiPrefix) ? f.path.slice(uiPrefix.length) : "";
    if (/^[A-Za-z0-9._-]+\.html$/.test(name)) docs[`ui/${name}`] = { content: f.content, sha: f.sha };
  }
  return { name: feature, issue: parseSpecJson(sj.content).issue, spec_json: { content: sj.content, sha: sj.sha }, files: docs };
}

const isEditable = (f: string): f is EditableFile => (EDITABLE_FILES as readonly string[]).includes(f);
const isGate = (g: string): g is Gate => (GATES as readonly string[]).includes(g);

const prefixed = (issue: number | null, text: string) => (issue === null ? text : `#${issue} ${text}`);

// 改檔案：一次一個檔，帶打開時的 sha。sha 對不上就不送，回最新內容。
export async function editSpecFile(
  ctx: EventContext,
  feature: string,
  file: string,
  a: { content: string; sha: string },
): Promise<SpecResult> {
  if (!FEATURE.test(feature)) return fail(`功能名稱不合法：${feature}`);
  if (!isEditable(file)) return fail(`不能改這個檔案：${file}。只能改 requirements.md、design.md、tasks.md`);
  const files = filesOf(await ctx.reader.listSpecFiles(), feature);
  const target = files.get(file);
  if (!target) return fail(`找不到 specs/${feature}/${file}`);
  if (target.sha !== a.sha) return { ok: false, error: STALE, latest: { content: target.content, sha: target.sha } };
  const sj = files.get("spec.json");
  const issue = sj ? parseSpecJson(sj.content).issue : null;
  if (issue === null) return fail("找不到來源任務，不知道要寫到哪條分支，不送");
  return commitFile(ctx, {
    path: `specs/${feature}/${file}`,
    content: a.content,
    sha: a.sha,
    message: prefixed(issue, `控制台改 specs/${feature}/${file}`),
    issue,
    ref: target.ref,
  });
}

const stamp = (now: Date) => now.toISOString().replace(/\.\d+Z$/, "Z");

export interface Loaded {
  spec: SpecFile;
  parsed: ParsedSpec & { json: Record<string, unknown>; approvals: Record<Gate, GateState>; issue: number };
  gate: Gate;
}

// 核准與退回共用的重查：這一道 generated true、approved false，前一道 approved true，
// spec.json 的 sha 與那一道文件的 sha 兩個都對得上。
// preloaded：呼叫端剛讀過 listSpecFiles 時帶進來，不再讀第二次（標註送出要控制讀的次數）。
export async function recheck(
  ctx: EventContext,
  feature: string,
  gate: string,
  sha: string,
  docSha: string,
  preloaded?: SpecFile[],
): Promise<Loaded | SpecResult> {
  if (!FEATURE.test(feature)) return fail(`功能名稱不合法：${feature}`);
  if (!isGate(gate)) return fail(`不認得的道：${gate}`);
  const files = filesOf(preloaded ?? (await ctx.reader.listSpecFiles()), feature);
  const spec = files.get("spec.json");
  if (!spec) return fail(`找不到 specs/${feature}/spec.json`);
  if (spec.sha !== sha) return { ok: false, error: STALE, latest: { content: spec.content, sha: spec.sha } };
  const doc = files.get(`${gate}.md`);
  if (!doc) return fail(`找不到 specs/${feature}/${gate}.md`);
  if (docSha === "" || doc.sha !== docSha) return { ok: false, error: DOC_STALE, latest: { content: doc.content, sha: doc.sha } };
  const parsed = parseSpecJson(spec.content);
  if (!parsed.json || !parsed.approvals) return fail("spec.json 讀不懂，不送");
  if (parsed.issue === null) return fail("找不到來源任務，不知道要寫到哪條分支，不送");
  const state = parsed.approvals[gate];
  if (!(state.generated && !state.approved)) return fail(`${gate} 現在不在等核准的狀態（generated 要是 true、approved 要是 false）`);
  const prev = GATES[GATES.indexOf(gate) - 1];
  if (prev && !parsed.approvals[prev].approved) return fail(`前一道 ${prev} 還沒核准`);
  return { spec, parsed: parsed as Loaded["parsed"], gate };
}

export const isLoaded = (x: Loaded | SpecResult): x is Loaded => "spec" in x;

function nextSpecJson(l: Loaded, change: (g: GateState, json: Record<string, unknown>) => void, now: Date): string {
  const json = structuredClone(l.parsed.json);
  const approvals = json.approvals as Record<Gate, GateState>;
  change(approvals[l.gate], json);
  json.updated_at = stamp(now);
  return `${JSON.stringify(json, null, 2)}\n`;
}

// 核准：一個 commit，只改那一道的 approved 與 updated_at。
export async function approveGate(
  ctx: EventContext,
  feature: string,
  a: { gate: string; sha: string; doc_sha: string; now?: Date },
): Promise<SpecResult> {
  const l = await recheck(ctx, feature, a.gate, a.sha, a.doc_sha);
  if (!isLoaded(l)) return l;
  const committed = await commitFile(ctx, {
    path: `specs/${feature}/spec.json`,
    content: nextSpecJson(l, (g) => void (g.approved = true), a.now ?? new Date()),
    sha: a.sha,
    message: prefixed(l.parsed.issue, `控制台核准 ${feature} 的 ${l.gate}`),
    issue: l.parsed.issue,
    ref: l.spec.ref,
  });
  if (committed.ok) ctx.reader.forgetSpecFiles?.();
  return committed;
}

// 退回：一個 commit，只改那一道的 generated、phase、updated_at；然後在來源任務下留言。
// 先 commit 後留言。commit 失敗不留言。
export async function returnGate(
  ctx: EventContext,
  feature: string,
  a: { gate: string; reason: string; sha: string; doc_sha: string; now?: Date },
): Promise<SpecResult> {
  if (a.reason.trim() === "") return fail("退回要寫原因");
  const l = await recheck(ctx, feature, a.gate, a.sha, a.doc_sha);
  if (!isLoaded(l)) return l;
  const issue = l.parsed.issue;

  const committed = await commitFile(ctx, {
    path: `specs/${feature}/spec.json`,
    content: nextSpecJson(
      l,
      (g, json) => {
        g.generated = false;
        json.phase = PHASE_AFTER_RETURN[l.gate];
      },
      a.now ?? new Date(),
    ),
    sha: a.sha,
    message: prefixed(issue, `控制台退回 ${feature} 的 ${l.gate}`),
    issue,
    ref: l.spec.ref,
  });
  if (!committed.ok) return committed;

  const commented = await postComment(ctx, { issue, body: `## 廠主：退回 ${l.gate}\n\n${a.reason.trim()}` });
  // 留言失敗時故意不丟快取：畫面先留著按鈕列與寫過的原因，廠主抄得走。
  if (!commented.ok) return { ...commented, error: `\`spec.json\` 已經退回，原因沒留成。${commented.error}` };
  ctx.reader.forgetSpecFiles?.();
  return committed;
}
