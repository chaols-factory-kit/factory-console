// 標註草稿的存取與訂閱。唯一碰 localStorage 的檔案。見 specs/article-annotate/design.md 6.1。
// 壞了就當沒有草稿，寫不進去就吞掉：畫面照常用，只是重新整理後不留。不碰網路。

import type { DraftDoc, MediaAnnotation, TextAnnotation } from "./types.ts";

export type StoredText = Omit<TextAnnotation, "stale">;
export type StoredAnnotation = StoredText | MediaAnnotation;

export interface DraftScope {
  task: number;
  station: string;
}

export function draftKey(scope: DraftScope, doc: string): string {
  return `factory-console:annotate:${scope.task}:${scope.station}:${doc}`;
}

const isNum = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);

function validMedia(o: Record<string, unknown>): boolean {
  const r = o.rect as Record<string, unknown> | null;
  const s = o.size as Record<string, unknown> | null;
  const t = o.t as Record<string, unknown> | null;
  return (
    typeof o.id === "string" &&
    typeof o.doc === "string" &&
    typeof o.place === "string" &&
    typeof o.file === "string" &&
    typeof o.note === "string" &&
    typeof r === "object" &&
    r !== null &&
    isNum(r.x) &&
    isNum(r.y) &&
    isNum(r.w) &&
    isNum(r.h) &&
    typeof s === "object" &&
    s !== null &&
    isNum(s.w) &&
    isNum(s.h) &&
    (t === null || (typeof t === "object" && isNum(t.start) && isNum(t.end)))
  );
}

function validItem(x: unknown): x is StoredAnnotation {
  if (typeof x !== "object" || x === null) return false;
  const o = x as Record<string, unknown>;
  if (o.kind === "media") return validMedia(o);
  return (
    o.kind === "text" &&
    typeof o.id === "string" &&
    typeof o.doc === "string" &&
    typeof o.quote === "string" &&
    (o.selected === null || typeof o.selected === "string") &&
    Array.isArray(o.lines) &&
    o.lines.length === 2 &&
    o.lines.every((n) => typeof n === "number" && Number.isFinite(n)) &&
    typeof o.place === "string" &&
    typeof o.nth === "number" &&
    typeof o.note === "string"
  );
}

function parse(raw: string | null): StoredAnnotation[] {
  if (raw === null) return [];
  try {
    const v: unknown = JSON.parse(raw);
    if (typeof v !== "object" || v === null) return [];
    const d = v as { v?: unknown; list?: unknown };
    if (d.v !== 1 || !Array.isArray(d.list)) return [];
    if (!d.list.every(validItem)) return [];
    return d.list as StoredAnnotation[];
  } catch {
    return [];
  }
}

// localStorage 寫不進去的鍵，這個分頁先用記憶體裡的。
const memory = new Map<string, string | null>();
// 同一串字回同一個陣列，useSyncExternalStore 才不會一直重畫。
const parsed = new Map<string, { raw: string | null; list: StoredAnnotation[] }>();
const listeners = new Set<() => void>();

function readRaw(key: string): string | null {
  if (memory.has(key)) return memory.get(key) ?? null;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function readDraft(key: string): StoredAnnotation[] {
  const raw = readRaw(key);
  const hit = parsed.get(key);
  if (hit && hit.raw === raw) return hit.list;
  const list = parse(raw);
  parsed.set(key, { raw, list });
  return list;
}

function notify(): void {
  for (const fn of [...listeners]) fn();
}

/** 只在加上、修改、刪掉時呼叫。空陣列就移除鍵。 */
export function writeDraft(key: string, list: StoredAnnotation[]): void {
  const raw = list.length === 0 ? null : JSON.stringify({ v: 1, list } satisfies DraftDoc);
  try {
    if (raw === null) localStorage.removeItem(key);
    else localStorage.setItem(key, raw);
    memory.delete(key);
  } catch {
    memory.set(key, raw);
  }
  notify();
}

export function clearDraft(key: string): void {
  writeDraft(key, []);
}

/** 讀出一組鍵的草稿，給復原用。沒有草稿的鍵不收。 */
export function snapshotDrafts(keys: string[]): Record<string, StoredAnnotation[]> {
  const out: Record<string, StoredAnnotation[]> = {};
  for (const k of keys) {
    const list = readDraft(k);
    if (list.length > 0) out[k] = [...list];
  }
  return out;
}

/** 同一份草稿的則數，不解析別的。 */
export function countDrafts(keys: string[]): number {
  let n = 0;
  for (const k of keys) n += readDraft(k).length;
  return n;
}

// 卡片開著、有字、還沒按「加上」的那幾份文章。只在記憶體，不寫 localStorage。
// 送出處（在別的元件樹）靠它知道「標註還沒寫完」。
const writing = new Set<string>();

export function setWriting(key: string, on: boolean): void {
  if (on ? writing.has(key) : !writing.has(key)) return;
  if (on) writing.add(key);
  else writing.delete(key);
  notify();
}

export function anyWriting(keys: string[]): boolean {
  return keys.some((k) => writing.has(k));
}

export function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  const onStorage = (): void => fn();
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(fn);
    window.removeEventListener("storage", onStorage);
  };
}

/** 測試用：清掉這個模組的記憶。 */
export function resetStoreForTest(): void {
  memory.clear();
  parsed.clear();
  writing.clear();
}
