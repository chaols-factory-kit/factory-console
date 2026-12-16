// 換版、健康檢查、自動退回、清舊版本。見 specs/console-release/design.md 6.5。
// 外部動作（重起、health、等待）由參數注入。
import { existsSync, readdirSync, readlinkSync, renameSync, rmSync, symlinkSync } from "node:fs";
import { basename, join } from "node:path";
import { switchCurrent } from "./layout.mjs";

export const HEALTH_MAX = 30;
export const HEALTH_INTERVAL_MS = 1000;

// symlink 指到的版本名稱。沒有就回 null。
export function linkVersion(root, name) {
  try {
    return basename(readlinkSync(join(root, name)));
  } catch {
    return null;
  }
}

// previous 的切換：先建暫時 symlink 再 rename。version 為 null 就移除。
function setPrevious(root, version) {
  const link = join(root, "previous");
  if (version === null) {
    rmSync(link, { force: true });
    return;
  }
  const tmp = join(root, `previous.tmp-${process.pid}`);
  rmSync(tmp, { force: true });
  symlinkSync(join("releases", version), tmp);
  try {
    renameSync(tmp, link);
  } catch (e) {
    rmSync(tmp, { force: true });
    throw e;
  }
}

// 最多 HEALTH_MAX 次、每次間隔一秒。回 ok 就是 true。
export async function waitHealthy({ port, health, sleep, max = HEALTH_MAX, intervalMs = HEALTH_INTERVAL_MS }) {
  for (let i = 0; i < max; i++) {
    try {
      const body = await health(port);
      if (String(body).trim() === "ok") return true;
    } catch {
      // 還沒起來。下一輪再試
    }
    if (i < max - 1) await sleep(intervalMs);
  }
  return false;
}

// 清掉 current 與 previous 指到的以外的 releases/*。
export function prune(root) {
  const keep = new Set([linkVersion(root, "current"), linkVersion(root, "previous")].filter(Boolean));
  const dir = join(root, "releases");
  if (!existsSync(dir)) return [];
  const removed = [];
  for (const name of readdirSync(dir)) {
    if (keep.has(name)) continue;
    rmSync(join(dir, name), { recursive: true, force: true });
    removed.push(name);
  }
  return removed;
}

// 換到新版：previous 指舊的 current、current 切到新的、重起、等 health。
// health 不回 ok：切回舊版、previous 還原、再重起。回 { ok, from, to }。
export async function swapTo({ root, version, port, restart, health, sleep }) {
  const old = linkVersion(root, "current");
  if (!old) throw new Error("沒有 current，不能換版");
  const oldPrevious = linkVersion(root, "previous");

  setPrevious(root, old);
  switchCurrent(root, version);
  restart();
  const ok = await waitHealthy({ port, health, sleep });
  if (ok) {
    prune(root);
    return { ok: true, from: old, to: version };
  }
  switchCurrent(root, old);
  setPrevious(root, oldPrevious);
  restart();
  return { ok: false, from: old, to: version };
}

// current 與 previous 互換、重起。沒有 previous 回 null。不做 health 檢查。
export function swapBack({ root, restart }) {
  const prev = linkVersion(root, "previous");
  const cur = linkVersion(root, "current");
  if (!prev || !cur || !existsSync(join(root, "releases", prev))) return null;
  switchCurrent(root, prev);
  setPrevious(root, cur);
  restart();
  return { from: cur, to: prev };
}
