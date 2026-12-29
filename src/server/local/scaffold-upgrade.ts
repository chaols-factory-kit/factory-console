// 讀派工寫的升級檔與工廠的安裝版本。只讀。逐欄檢查，缺的不猜。
// 格式見 .factory/dispatch.py 的「腳手架升級」一段與 specs/scaffold-diff/design.md 6.1。
import type { ScaffoldChange, ScaffoldChecks, ScaffoldLooser, ScaffoldVersion } from "../../shared/scaffold-diff.ts";
import { maskSecrets } from "../docker/mask.ts";
import { readJsonCached, readTextCached } from "./fs-cache.ts";

export const NOT_CHECKED_REASON = "派工還沒查過。下一次派工跑起來就會查";
export const UNREADABLE_REASON = "讀不懂派工寫的檔案";

export interface UpgradeDiff {
  checkedAt: string;
  current: ScaffoldVersion;
  latest: ScaffoldVersion;
  upToDate: boolean;
  changes: ScaffoldChange[];
  checks: ScaffoldChecks;
}

export interface UpgradeJob {
  issue: number;
  target: string | null;
  state: string;
  why: string | null;
}

export interface UpgradeFile {
  diff: { ok: true; value: UpgradeDiff } | { ok: false; reason: string; checkedAt: string | null };
  job: UpgradeJob | null;
  // 讀得到最新版就帶，其他欄位壞了也一樣。升級卡要用。
  latest: string | null;
}

// 本機路徑：/ 或 ~/ 開頭、第一段是英數字的。網址與相對路徑的 / 前面有字，不算。
const LOCAL_PATH = /file:\/\/\S+|(?<![\w.:/~-])~?\/[A-Za-z0-9._~-]+[^\s'"`「」『』（）()，。、；：]*/g;

// 給廠主看的原因：拿掉本機路徑與憑證。
export function cleanReason(text: string): string {
  return maskSecrets(text).replace(LOCAL_PATH, "（本機路徑）");
}

type Json = Record<string, unknown>;

const obj = (v: unknown): Json | undefined => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Json) : undefined);
const text = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);
const commit = (v: unknown): string | null => (typeof v === "string" && /^[0-9a-f]{7,40}$/.test(v) ? v : null);

function strings(v: unknown): string[] | undefined {
  return Array.isArray(v) && v.every((x) => typeof x === "string") ? [...(v as string[])] : undefined;
}

// 分不出的項目：收字串，也收帶 title 的物件。
function titles(v: unknown): string[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out = v.map((x) => text(x) ?? text(obj(x)?.title));
  return out.every((t): t is string => t !== null) ? out : undefined;
}

// 放鬆的項目：{title, gates}。舊的升級檔只有名稱，格子就是空的。
function looserItems(v: unknown): ScaffoldLooser[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out = v.map((x): ScaffoldLooser | undefined => {
    const title = text(x) ?? text(obj(x)?.title);
    const gates = strings(obj(x)?.gates ?? []);
    return title === null || !gates ? undefined : { title, gates };
  });
  return out.every((l): l is ScaffoldLooser => l !== undefined) ? out : undefined;
}

function version(v: unknown): ScaffoldVersion | undefined {
  const c = commit(obj(v)?.commit);
  return c === null ? undefined : { commit: c, date: text(obj(v)?.date) };
}

function change(v: unknown): ScaffoldChange | undefined {
  const c = obj(v);
  const title = text(c?.title);
  if (!c || title === null || typeof c.noted !== "boolean") return undefined;
  const stations = strings(c.stations)?.join("、") ?? text(c.stations);
  const gates = c.gates === "stricter" || c.gates === "looser" || c.gates === "same" ? c.gates : null;
  return {
    title,
    stations: stations || null,
    before: c.noted ? text(c.before) : null,
    after: c.noted ? text(c.after) : null,
    gates: c.noted ? gates : null,
    noted: c.noted,
  };
}

function checks(v: unknown): ScaffoldChecks | undefined {
  const c = obj(v);
  const untouched = obj(c?.untouched);
  const gates = obj(c?.gates);
  const manual = obj(c?.manual);
  if (typeof untouched?.ok !== "boolean" || typeof gates?.ok !== "boolean" || typeof manual?.ok !== "boolean") return undefined;
  const changed = strings(untouched.files);
  const removed = strings(manual.files);
  const looser = looserItems(gates.looser);
  const unknown = titles(gates.unknown);
  if (!changed || !removed || !looser || !unknown) return undefined;
  return {
    untouched: { ok: untouched.ok, files: changed },
    gates: { ok: gates.ok, looser, unknown },
    manual: { ok: manual.ok, files: removed },
  };
}

function diffOf(v: unknown): UpgradeFile["diff"] {
  const unreadable = { ok: false as const, reason: UNREADABLE_REASON, checkedAt: null };
  const d = obj(v);
  if (!d) return unreadable;
  const checkedAt = text(d.checked_at);
  const error = text(d.error);
  if (error !== null) return { ok: false, reason: cleanReason(error), checkedAt };

  const current = version(d.current);
  const latest = version(d.latest);
  const list = Array.isArray(d.changes) ? d.changes.map(change) : undefined;
  const checked = checks(d.checks);
  if (checkedAt === null || !current || !latest || typeof d.up_to_date !== "boolean" || !checked) return unreadable;
  if (!list || !list.every((c): c is ScaffoldChange => c !== undefined)) return unreadable;
  return { ok: true, value: { checkedAt, current, latest, upToDate: d.up_to_date, changes: list, checks: checked } };
}

function jobOf(v: unknown): UpgradeJob | null {
  const j = obj(v);
  const state = text(j?.state);
  if (!j || state === null || !Number.isInteger(j.issue)) return null;
  const why = text(j.why);
  return { issue: j.issue as number, target: commit(j.target), state, why: why === null ? null : cleanReason(why) };
}

export function parseUpgradeFile(raw: unknown): UpgradeFile {
  const file = obj(raw);
  return {
    diff: diffOf(file?.diff),
    job: jobOf(file?.job),
    latest: commit(obj(obj(file?.diff)?.latest)?.commit),
  };
}

export function readUpgradeFile(path: string): UpgradeFile {
  const failed = (reason: string): UpgradeFile => ({ diff: { ok: false, reason, checkedAt: null }, job: null, latest: null });
  // 錯誤訊息帶本機路徑，所以原因一律用固定的字。
  try {
    return parseUpgradeFile(JSON.parse(readTextCached(path)));
  } catch (e) {
    return failed((e as NodeJS.ErrnoException).code === "ENOENT" ? NOT_CHECKED_REASON : UNREADABLE_REASON);
  }
}

// .factory/manifest.json 的 scaffold.commit。讀不到回 null。
export function readInstalledCommit(path: string): string | null {
  try {
    return commit(obj(obj(readJsonCached(path))?.scaffold)?.commit);
  } catch {
    return null;
  }
}
