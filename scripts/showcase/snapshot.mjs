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

const SETTINGS_KEYS = ["status", "error", "gates", "presets", "cells", "task_default", "gate_label", "preset", "parallel", "helpers", "legacy", "saveable", "always_stop", "reviewed_label"];
const SETTINGS_ERROR = "設定讀不到";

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
// 窗口：開著的放；已關掉且 closed_at 距現在不超過 24 小時的放；其餘不放（沒有或解析不出 closed_at 也不放）。
export const WINDOW_MS = 24 * 60 * 60 * 1000;

export function inSnapshotWindow(task, nowMs) {
  if (task.state !== "closed") return true;
  const closed = typeof task.closed_at === "string" ? Date.parse(task.closed_at) : NaN;
  return Number.isFinite(closed) && nowMs - closed <= WINDOW_MS;
}

// clock：回現在的毫秒數，測試注入固定時間。
export async function takeSnapshot({ base = DEFAULT_BASE, fetch: doFetch = globalThis.fetch, cache = new Map(), ctx, clock = Date.now }) {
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
  // /api/tasks 讀了但不寫出（只拆成窗口內每筆一個檔），所以不進 raw。
  let allTasks;
  for (const p of FIXED_PATHS) {
    const body = await get(p);
    if (p === "/api/tasks") allTasks = body;
    else raw.set(p, body);
  }

  const tasks = allTasks?.tasks;
  if (!Array.isArray(tasks)) throw new SnapshotError("/api/tasks 沒有 tasks 陣列");
  // 先全部檢查編號（窗口外的那一筆沒編號也一樣擋），再取一次現在時間。
  for (const t of tasks) {
    if (!Number.isInteger(t?.number)) throw new SnapshotError("/api/tasks 有一筆沒有任務編號");
  }
  const nowMs = clock();
  const inWindow = new Set();
  for (const t of tasks) {
    // 展示版不收「工廠外迴圈」頁，外迴圈任務跟著不收：留著的話點下去到不了任何地方。
    if (t.outer !== undefined || !inSnapshotWindow(t, nowMs)) continue;
    inWindow.add(t.number);
    // 列表的那一筆就是完整版（含 line.stations、line.edges），不再逐筆讀。
    raw.set(`/api/tasks/${t.number}`, t);
  }
  // load、poll 的任務清單只留窗口內的編號。其他欄位不動。
  const loadBody = raw.get("/api/load");
  if (Array.isArray(loadBody)) {
    raw.set(
      "/api/load",
      loadBody.map((ev) => (ev && Array.isArray(ev.tasks) ? { ...ev, tasks: ev.tasks.filter((t) => inWindow.has(t?.number)) } : ev)),
    );
  }
  const pollBody = raw.get("/api/poll");
  if (pollBody && Array.isArray(pollBody.tasks)) {
    raw.set("/api/poll", { ...pollBody, tasks: pollBody.tasks.filter((t) => inWindow.has(t?.number)) });
  }
  // 設定只留白名單欄位（不用黑名單：後端多一個欄位不會自己漏出去）。
  // status 不是 ok 時 error 是帶路徑與狀態碼的原文，換成固定字。
  const settingsBody = raw.get("/api/settings");
  if (settingsBody && typeof settingsBody === "object" && !Array.isArray(settingsBody)) {
    const kept = {};
    for (const k of SETTINGS_KEYS) if (k in settingsBody) kept[k] = settingsBody[k];
    if (kept.status !== "ok") kept.error = SETTINGS_ERROR;
    raw.set("/api/settings", kept);
  }
  // 展示版不放任何一台的即時 CPU 與記憶體（multi-machine 9.5）。主機的在 /api/usage 的 machine。
  const usageBody = raw.get("/api/usage");
  if (usageBody && typeof usageBody === "object") {
    const { machine: _machine, ...rest } = usageBody;
    raw.set("/api/usage", rest);
  }
  const machinesBody = raw.get("/api/machines");
  if (Array.isArray(machinesBody?.machines)) {
    raw.set("/api/machines", { ...machinesBody, machines: machinesBody.machines.map((m) => ({ ...m, cpu: null, memory: null })) });
  }
  // 更新日誌丟掉每一則的 evidence：展示版不放證據檔，也不畫縮圖（update-log-redesign 6.9）。
  const logBody = raw.get("/api/update-log");
  if (logBody && Array.isArray(logBody.items)) {
    raw.set("/api/update-log", {
      ...logBody,
      items: logBody.items.map((it) => {
        if (!it || typeof it !== "object") return it;
        const { evidence: _evidence, ...rest } = it;
        return rest;
      }),
    });
  }
  // 每週結論列的是工廠帳本的字（含廠主原話），展示版不帶（outer-loop-log 6.1）。列數的句子只有數字，留著。
  const weeklyBody = raw.get("/api/usage/weekly");
  if (Array.isArray(weeklyBody?.better?.steps)) {
    const steps = weeklyBody.better.steps.map((s) =>
      s?.trace?.kind === "changes" ? { ...s, trace: { ...s.trace, log: [] } } : s,
    );
    raw.set("/api/usage/weekly", { ...weeklyBody, better: { ...weeklyBody.better, steps } });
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

// 比對時跳過的欄位，只寫在這一處。每一輪都會變、但不是新資料。
// anyDepth：任何層級的鍵名是 now 或以 as_of 結尾，且值是可解析的時間字串。
// topLevel：只在該檔的頂層跳過（/api/usage/timeline 的 machine 是歷史點，不跳過）。
export const STABLE_SKIP = {
  anyDepth: { names: ["now"], suffixes: ["as_of"] },
  topLevel: { "/api/usage": ["machine"] },
};

const isTimeString = (v) => typeof v === "string" && Number.isFinite(Date.parse(v));

function skipsKey(key, value, path, depth) {
  if (depth === 0 && STABLE_SKIP.topLevel[path]?.includes(key)) return true;
  const named = STABLE_SKIP.anyDepth.names.includes(key) || STABLE_SKIP.anyDepth.suffixes.some((s) => key.endsWith(s));
  return named && isTimeString(value);
}

function stripVolatile(value, path, depth = 0) {
  if (Array.isArray(value)) return value.map((v) => stripVolatile(v, path, depth + 1));
  if (value && typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (skipsKey(k, v, path, depth)) continue;
      out[k] = stripVolatile(v, path, depth + 1);
    }
    return out;
  }
  return value;
}

// 穩定雜湊：略過 STABLE_SKIP 的欄位之後算。一行一個事件的檔逐行處理，用換行串接。
export function stableSha256(path, value, isNdjson = false) {
  const text = isNdjson
    ? value.map((v) => JSON.stringify(stripVolatile(v, path))).join("\n")
    : JSON.stringify(stripVolatile(value, path));
  return sha256(text);
}

// 寫到 dir。dir 已存在就整個換掉。
export function writeSnapshot(result, dir, { now = () => new Date().toISOString() } = {}) {
  const staging = `${dir}.writing`;
  rmSync(staging, { recursive: true, force: true });
  mkdirSync(join(staging, "api"), { recursive: true });
  const files = {};
  for (const [path, value] of [...result.files].sort(([a], [b]) => (a < b ? -1 : 1))) {
    // 一行一個事件的 API 照原格式寫回，展示版原樣重放。
    const isNdjson = Boolean(result.ndjson?.has(path));
    const text = isNdjson ? value.map((v) => JSON.stringify(v)).join("\n") : JSON.stringify(value);
    const file = fileNameFor(path);
    writeFileSync(join(staging, "api", file), text);
    files[path] = { file, sha256: sha256(text), stable_sha256: stableSha256(path, value, isNdjson) };
  }
  const manifest = { version: MANIFEST_VERSION, generated_at: now(), files, removed: [...result.removed].sort() };
  writeFileSync(join(staging, "manifest.json"), JSON.stringify(manifest, null, 2));
  rmSync(dir, { recursive: true, force: true });
  renameSync(staging, dir);
  return manifest;
}

// 比內容：檔名與 stable_sha256。generated_at 不參與（Req 3.3）。
// 條目沒有 stable_sha256（舊狀態檔）視為不同。
export function sameContent(a, b) {
  if (!a || !b) return false;
  const ka = Object.keys(a.files).sort();
  const kb = Object.keys(b.files).sort();
  if (ka.length !== kb.length) return false;
  return ka.every((k, i) => {
    const x = a.files[k];
    const y = b.files[k];
    return k === kb[i] && x.file === y.file && typeof x.stable_sha256 === "string" && x.stable_sha256 === y.stable_sha256;
  });
}

// 一輪：讀 → 過濾 → 寫（先寫暫存）→ 整份掃描 → 比上次。
// 讀失敗丟錯，不動 outDir。掃描命中回 scan-hit，暫存清掉，outDir 不動。
export async function runSnapshot({ base, fetch, cache, ctx, outDir, previous, now, clock }) {
  const result = await takeSnapshot({ base, fetch, cache, ctx, ...(clock ? { clock } : {}) });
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
