// 線上檢查：每一輪最後對線上首頁發一次 GET，0 位元組就回報空白。design 第 6.1 節。
// 只回報，不重推。檢查失敗不等於空白。日誌只寫種類與狀態碼，不寫回應內容、不寫權杖。
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { assertSnapshotRemote } from "./publish.mjs";

export const LIVE_TIMEOUT_MS = 15000;

const REPO = "factory-console-snapshot";
const HTTPS = new RegExp(`^https://github\\.com/([A-Za-z0-9](?:[A-Za-z0-9-]*))/${REPO}(?:\\.git)?/*$`);
const SSH = new RegExp(`^git@github\\.com:([A-Za-z0-9](?:[A-Za-z0-9-]*))/${REPO}(?:\\.git)?/*$`);

// 由 SHOWCASE_REMOTE 推線上網址。推不出來回 null，不丟例外。
export function liveUrl(remote) {
  try {
    assertSnapshotRemote(remote);
  } catch {
    return null;
  }
  const m = HTTPS.exec(remote) ?? SSH.exec(remote);
  return m ? `https://${m[1].toLowerCase()}.github.io/${REPO}/` : null;
}

// 取一次。回 { state: "blank" | "ok" } 或 { state: "check-failed", kind, status? }。
export async function checkLive({ url, fetchImpl = globalThis.fetch, timeoutMs = LIVE_TIMEOUT_MS } = {}) {
  if (!url) return { state: "check-failed", kind: "url" };
  try {
    const res = await fetchImpl(url, { method: "GET", redirect: "manual", signal: AbortSignal.timeout(timeoutMs) });
    if (!(res.status >= 200 && res.status < 300)) return { state: "check-failed", kind: "http", status: res.status };
    const size = (await res.arrayBuffer()).byteLength;
    return { state: size === 0 ? "blank" : "ok" };
  } catch (e) {
    const name = e && typeof e === "object" ? e.name : "";
    return { state: "check-failed", kind: name === "TimeoutError" || name === "AbortError" ? "timeout" : "network" };
  }
}

export function readLive(stateDir) {
  try {
    const file = join(stateDir, "live.json");
    if (!existsSync(file)) return null;
    const s = JSON.parse(readFileSync(file, "utf8"))?.state;
    return s === "blank" || s === "ok" ? s : null;
  } catch {
    return null;
  }
}

export function writeLive(stateDir, state) {
  writeFileSync(join(stateDir, "live.json"), JSON.stringify({ state }));
}

// 檢查一次、寫日誌、更新 live.json。檢查失敗不改 live.json。
export async function runLiveCheck({ remote, stateDir, log, fetchImpl, timeoutMs }) {
  const r = await checkLive({ url: liveUrl(remote), fetchImpl, timeoutMs });
  if (r.state === "check-failed") {
    log(`線上檢查失敗 ${r.kind}${r.status ? ` ${r.status}` : ""}`);
    return r;
  }
  const previous = readLive(stateDir);
  if (r.state === "blank") {
    log("線上 index.html 是空的（0 位元組）");
  } else if (previous === "blank") {
    log("線上已恢復");
  }
  writeLive(stateDir, r.state);
  return r;
}

// main() 用：只有空白算失敗。
export const liveFailed = (live) => live?.state === "blank";
