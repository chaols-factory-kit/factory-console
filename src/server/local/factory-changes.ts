import { execFileSync } from "node:child_process";

// 用量頁第二區的設定改動歷史：.factory/factory.json 的 git 歷史。
// 只跑本機的 git log，不經 shell，不連網。結果只放在記憶體 60 秒。
// 回應只放設定項名稱與值；commit 標題只在解析不出設定項時放（前 80 字）。
// 機器的名稱與位址不放：值不放，改到它們或 machines 的 commit 標題也不放。

export const GIT_TIMEOUT_MS = 5000;
export const GIT_LIMIT_BYTES = 4 * 1024 * 1024;
export const CACHE_MS = 60_000;
const TITLE_CHARS = 80;
const VALUE_CHARS = 40;
const EXCLUDED_KEYS = new Set(["note", "notes", "description", "name", "ssh"]);
// 同一行裡帶著名稱或位址的值。
const MACHINE_VALUE = /"(name|ssh)"\s*:/;
// 改到機器的行：那個 commit 的標題可能寫了機器名稱。
const MACHINE_LINE = /^[-+].*"(name|ssh|machines)"\s*:/;

export interface ConfigItem {
  key: string;
  from: string | null;
  to: string | null;
}

export interface ConfigChange {
  at: number; // commit 的時間，毫秒
  items: ConfigItem[]; // 空陣列 = 解析不出
  title: string; // 只在 items 空時有字
}

export type ConfigChanges = { state: "ok"; changes: ConfigChange[] } | { state: "failed" };

// 注入的 git 執行器：參數陣列進，標準輸出出，失敗（逾時、輸出超限、不是 repo）就丟錯。
export type RunGit = (args: readonly string[]) => string;

export function configLogArgs(localPath: string): string[] {
  return [
    "-C",
    localPath,
    "log",
    "-n",
    "100",
    "--format=%x1e%ct%x1f%s",
    "-p",
    "-U0",
    "--no-color",
    "--no-ext-diff",
    "--",
    ".factory/factory.json",
  ];
}

export const runGit: RunGit = (args) =>
  execFileSync("git", [...args], {
    encoding: "utf8",
    timeout: GIT_TIMEOUT_MS,
    maxBuffer: GIT_LIMIT_BYTES,
    stdio: ["ignore", "pipe", "ignore"],
  });

const LINE = /^([-+])\s*"([^"]+)"\s*:\s*(.*?)\s*$/;

// 值的原文轉成要放的字。物件、陣列開頭、太長的字串不放。
function valueOf(raw: string): string | null {
  let v = raw.endsWith(",") ? raw.slice(0, -1).trimEnd() : raw;
  if (v === "" || v.startsWith("{") || v.startsWith("[")) return null;
  if (v.startsWith('"')) {
    try {
      const s: unknown = JSON.parse(v);
      if (typeof s !== "string") return null;
      v = s;
    } catch {
      return null;
    }
  }
  return v.length > VALUE_CHARS ? null : v;
}

interface Side {
  key: string;
  value: string | null;
}

function itemsOf(diff: string[]): ConfigItem[] {
  const minus: Side[] = [];
  const plus: Side[] = [];
  const order: string[] = [];
  for (const line of diff) {
    if (line.startsWith("---") || line.startsWith("+++")) continue;
    const m = LINE.exec(line);
    if (m === null) continue;
    const key = m[2]!;
    if (EXCLUDED_KEYS.has(key)) continue;
    const side: Side = { key, value: MACHINE_VALUE.test(m[3]!) ? null : valueOf(m[3]!) };
    (m[1] === "-" ? minus : plus).push(side);
    if (!order.includes(key)) order.push(key);
  }
  const items: ConfigItem[] = [];
  for (const key of order) {
    const a = minus.filter((s) => s.key === key);
    const b = plus.filter((s) => s.key === key);
    // 兩邊都有、次數卻對不上：同名的 key 在不同層，配不上，整個 commit 當解析不出。
    if (a.length > 0 && b.length > 0 && a.length !== b.length) return [];
    const n = Math.max(a.length, b.length);
    for (let i = 0; i < n; i += 1) items.push({ key, from: a[i]?.value ?? null, to: b[i]?.value ?? null });
  }
  return items;
}

export function parseConfigLog(out: string): ConfigChange[] {
  const changes: ConfigChange[] = [];
  for (const block of out.split("\x1e")) {
    if (block.trim() === "") continue;
    const us = block.indexOf("\x1f");
    if (us < 0) continue;
    const ct = block.slice(0, us);
    if (!/^\d+$/.test(ct)) continue;
    const rest = block.slice(us + 1).split("\n");
    const subject = rest[0] ?? "";
    const items = itemsOf(rest.slice(1));
    const hideTitle = items.length > 0 || rest.some((line, i) => i > 0 && MACHINE_LINE.test(line));
    changes.push({
      at: Number(ct) * 1000,
      items,
      title: hideTitle ? "" : subject.slice(0, TITLE_CHARS),
    });
  }
  return changes;
}

export function createConfigChangeReader(): (localPath: string, run: RunGit, nowMs: number) => ConfigChanges {
  const cache = new Map<string, { at: number; result: ConfigChanges }>();
  return (localPath, run, nowMs) => {
    const hit = cache.get(localPath);
    if (hit !== undefined && nowMs >= hit.at && nowMs - hit.at < CACHE_MS) return hit.result;
    try {
      const out = run(configLogArgs(localPath));
      if (typeof out !== "string" || Buffer.byteLength(out) > GIT_LIMIT_BYTES) {
        cache.delete(localPath);
        return { state: "failed" };
      }
      const result: ConfigChanges = { state: "ok", changes: parseConfigLog(out) };
      cache.set(localPath, { at: nowMs, result });
      return result;
    } catch {
      cache.delete(localPath);
      return { state: "failed" };
    }
  };
}

export const readConfigChanges = createConfigChangeReader();
