// 快照：讀、過濾、寫出。design 第 6.1 節。
// 只用 GET，只連 127.0.0.1，帶 If-None-Match，不呼叫 GitHub API。
import { createHash } from "node:crypto";
import { mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { FIXED_PATHS, LOCAL_HOST, DEFAULT_BASE, isDenied } from "./allowlist.mjs";
import { filterValue } from "./filter.mjs";
import { describeHits, scanSnapshot } from "./scan.mjs";

export const MANIFEST_VERSION = 1;

export class SnapshotError extends Error {}

function assertLocal(base) {
  let u;
  try {
    u = new URL(base);
  } catch {
    throw new SnapshotError(`目標網址不合法：${base}`);
  }
  if (u.hostname !== LOCAL_HOST) throw new SnapshotError(`目標主機要是 ${LOCAL_HOST}，不是 ${u.hostname}`);
  return u;
}

// 讀一輪。任何一支失敗就丟錯，什麼都不寫。
// cache：上一輪回的 cache（路徑 → { etag, body }），沒有就空的。
export async function takeSnapshot({ base = DEFAULT_BASE, fetch: doFetch = globalThis.fetch, cache = new Map(), ctx }) {
  const root = assertLocal(base);
  const nextCache = new Map();
  let requests = 0;

  async function get(path) {
    if (isDenied(path)) throw new SnapshotError(`${path} 在拒收清單裡`);
    const prev = cache.get(path);
    const headers = prev?.etag ? { "If-None-Match": prev.etag } : {};
    requests += 1;
    let res;
    try {
      res = await doFetch(new URL(path, root).href, { method: "GET", headers });
    } catch (e) {
      throw new SnapshotError(`${path} 讀取失敗：${e instanceof Error ? e.message : String(e)}`);
    }
    if (res.status === 304) {
      if (!prev) throw new SnapshotError(`${path} 回 304 但沒有上次的內容`);
      nextCache.set(path, prev);
      if (prev.lines) ndjson.add(path);
      return prev.body;
    }
    if (res.status < 200 || res.status >= 300) throw new SnapshotError(`${path} 回 ${res.status}`);
    const text = await res.text();
    let body;
    let lines = false;
    try {
      body = JSON.parse(text);
    } catch {
      // /api/load 是一行一個事件（application/x-ndjson），不是單一 JSON。每一行都要是 JSON。
      try {
        body = text
          .split("\n")
          .filter((l) => l.trim() !== "")
          .map((l) => JSON.parse(l));
        lines = body.length > 0;
      } catch {
        // 落到下面
      }
      if (!lines) throw new SnapshotError(`${path} 不是 JSON`);
    }
    nextCache.set(path, { etag: res.headers.get("etag") ?? undefined, body, lines });
    if (lines) ndjson.add(path);
    return body;
  }

  const raw = new Map();
  const ndjson = new Set();
  for (const p of FIXED_PATHS) raw.set(p, await get(p));

  const tasks = raw.get("/api/tasks")?.tasks;
  if (!Array.isArray(tasks)) throw new SnapshotError("/api/tasks 沒有 tasks 陣列");
  for (const t of tasks) {
    if (!Number.isInteger(t?.number)) throw new SnapshotError("/api/tasks 有一筆沒有任務編號");
    // 列表的那一筆就是完整版（含 line.stations、line.edges），不再逐筆讀。
    raw.set(`/api/tasks/${t.number}`, t);
  }
  const specs = raw.get("/api/specs")?.specs;
  if (!Array.isArray(specs)) throw new SnapshotError("/api/specs 沒有 specs 陣列");
  for (const s of specs) {
    if (typeof s?.name !== "string") throw new SnapshotError("/api/specs 有一筆沒有名稱");
    raw.set(`/api/specs/${s.name}`, await get(`/api/specs/${encodeURIComponent(s.name)}`));
  }

  const files = new Map();
  const removed = [];
  for (const [path, body] of raw) {
    const f = filterValue(body, path, ctx);
    files.set(path, f.value);
    removed.push(...f.removed);
  }
  return { files, removed, requests, cache: nextCache, ndjson };
}

// /api/tasks/5 → tasks~5.json。單層檔名，Pages 好供應。
export function fileNameFor(path) {
  const rest = path.replace(/^\/api\//, "");
  return `${rest
    .split("/")
    .map((s) => encodeURIComponent(s).replaceAll("~", "%7E"))
    .join("~")}.json`;
}

const sha256 = (text) => createHash("sha256").update(text).digest("hex");

// 寫到 dir。dir 已存在就整個換掉。
export function writeSnapshot(result, dir, { now = () => new Date().toISOString() } = {}) {
  const staging = `${dir}.writing`;
  rmSync(staging, { recursive: true, force: true });
  mkdirSync(join(staging, "api"), { recursive: true });
  const files = {};
  for (const [path, value] of [...result.files].sort(([a], [b]) => (a < b ? -1 : 1))) {
    // 一行一個事件的 API 照原格式寫回，展示版原樣重放。
    const text = result.ndjson?.has(path) ? value.map((v) => JSON.stringify(v)).join("\n") : JSON.stringify(value);
    const file = fileNameFor(path);
    writeFileSync(join(staging, "api", file), text);
    files[path] = { file, sha256: sha256(text) };
  }
  const manifest = { version: MANIFEST_VERSION, generated_at: now(), files, removed: [...result.removed].sort() };
  writeFileSync(join(staging, "manifest.json"), JSON.stringify(manifest, null, 2));
  rmSync(dir, { recursive: true, force: true });
  renameSync(staging, dir);
  return manifest;
}

// 比內容：檔名與 sha256。generated_at 不參與（Req 1.4）。
export function sameContent(a, b) {
  if (!a || !b) return false;
  const ka = Object.keys(a.files).sort();
  const kb = Object.keys(b.files).sort();
  if (ka.length !== kb.length) return false;
  return ka.every((k, i) => k === kb[i] && a.files[k].file === b.files[k].file && a.files[k].sha256 === b.files[k].sha256);
}

// 一輪：讀 → 過濾 → 寫（先寫暫存）→ 整份掃描 → 比上次。
// 讀失敗丟錯，不動 outDir。掃描命中回 scan-hit，暫存清掉，outDir 不動。
export async function runSnapshot({ base, fetch, cache, ctx, outDir, previous, now }) {
  const result = await takeSnapshot({ base, fetch, cache, ctx });
  const staging = `${outDir}.staging`;
  const manifest = writeSnapshot(result, staging, now ? { now } : undefined);
  const scan = scanSnapshot(staging);
  if (!scan.ok) {
    const log = describeHits(scan.hits, staging);
    rmSync(staging, { recursive: true, force: true });
    return { status: "scan-hit", log, requests: result.requests, cache: result.cache };
  }
  rmSync(outDir, { recursive: true, force: true });
  renameSync(staging, outDir);
  const status = sameContent(previous, manifest) ? "unchanged" : "changed";
  return { status, manifest, requests: result.requests, cache: result.cache, removed: result.removed };
}
