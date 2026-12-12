// 發布：單一 commit force-push 到 factory-console-snapshot 的 gh-pages。design 第 6.2 節。
// 權杖只在憑證檔裡。推送用 GIT_ASKPASS 腳本讀它，不進命令列、不進 remote URL、不進日誌。
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describeHits, scanSnapshot } from "./scan.mjs";

export const REPO_NAME = "factory-console-snapshot";
export const BRANCH = "gh-pages";
// 本機上限：一小時最多推 8 次。GitHub Pages 的軟上限 10 次來自 requirements，未對照過官方文件（design 第 11 節）。
export const MAX_PER_HOUR = 8;
export const HOUR_MS = 3_600_000;

// remote 只准是 factory-console-snapshot，而且網址裡不帶帳密（Req 4.1、4.3）。
export function assertSnapshotRemote(remote) {
  if (typeof remote !== "string" || remote === "") throw new Error("沒有設 remote（SHOWCASE_REMOTE）");
  if (/^[a-z][a-z0-9+.-]*:\/\/[^/@]*@/i.test(remote)) throw new Error("remote 網址不可以帶帳密");
  const last = remote.replace(/\/+$/, "").split("/").pop();
  if (last !== REPO_NAME && last !== `${REPO_NAME}.git`) throw new Error(`remote 只准是 ${REPO_NAME}`);
}

// 錯誤種類。只回種類，不回 git 的原文（原文可能帶網址）。
export function classifyError(text) {
  const s = String(text ?? "");
  if (/authentication failed|permission to .* denied|could not read (username|password)|error: 40[13]|invalid credentials|bad credentials/i.test(s)) return "auth";
  if (/could not resolve host|unable to access|timed out|connection (refused|reset)|network is unreachable|early eof/i.test(s)) return "network";
  if (/\[remote rejected\]|rejected|declined/i.test(s)) return "rejected";
  return "other";
}

export function readState(file) {
  try {
    const v = JSON.parse(readFileSync(file, "utf8"));
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
}

// 先寫暫存再換名，半寫的狀態檔不會出現。
export function writeState(file, state) {
  mkdirSync(dirname(file), { recursive: true });
  const tmpFile = `${file}.tmp`;
  writeFileSync(tmpFile, JSON.stringify(state));
  renameSync(tmpFile, file);
}

export function recentPushes(state, now) {
  const list = Array.isArray(state?.pushes) ? state.pushes : [];
  return list.filter((t) => typeof t === "number" && t > now - HOUR_MS && t <= now + HOUR_MS).length;
}

function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e?.code === "EPERM";
  }
}

// 單一鎖。拿不到（上一輪還活著）回 null。死掉的行程留下的鎖換掉。
export function acquireLock(file) {
  mkdirSync(dirname(file), { recursive: true });
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      writeFileSync(file, String(process.pid), { flag: "wx" });
      return { release: () => rmSync(file, { force: true }) };
    } catch (e) {
      if (e?.code !== "EEXIST") throw e;
      const pid = Number(readFileSync(file, "utf8"));
      if (Number.isInteger(pid) && pid > 0 && alive(pid)) return null;
      rmSync(file, { force: true });
    }
  }
  return null;
}

function defaultExec(cmd, args, opts) {
  return execFileSync(cmd, args, { ...opts, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

// 推一次。回 { ok: true } 或 { ok: false, kind }。結果裡沒有 git 的原文。
export async function publishSnapshot({ snapshotDir, siteDir, remote, tokenFile, exec = defaultExec }) {
  try {
    assertSnapshotRemote(remote);
  } catch {
    return { ok: false, kind: "other" };
  }
  if (!tokenFile || !existsSync(tokenFile)) return { ok: false, kind: "auth" };
  const work = mkdtempSync(join(tmpdir(), "showcase-publish-"));
  try {
    cpSync(siteDir, work, { recursive: true });
    cpSync(snapshotDir, work, { recursive: true });
    writeFileSync(join(work, ".nojekyll"), "");
    // 整個要推的目錄再掃一次：siteDir 是這台機器上的那一份，快照掃描沒碰到它。
    const scan = scanSnapshot(work);
    if (!scan.ok) return { ok: false, kind: "scan-hit", log: describeHits(scan.hits, work) };
    const askpass = join(mkdtempSync(join(tmpdir(), "showcase-askpass-")), "askpass.sh");
    // 權杖在憑證檔裡，腳本只在被問密碼時讀它。
    writeFileSync(askpass, '#!/bin/sh\ncase "$1" in\n  Username*) echo x-access-token ;;\n  *) cat "$SHOWCASE_TOKEN_FILE" ;;\nesac\n', { mode: 0o700 });
    const env = {
      PATH: process.env.PATH ?? "/usr/bin:/bin",
      HOME: process.env.HOME ?? work,
      GIT_ASKPASS: askpass,
      GIT_TERMINAL_PROMPT: "0",
      SHOWCASE_TOKEN_FILE: tokenFile,
    };
    const g = (...args) => exec("git", ["-c", "credential.helper=", "-c", "user.name=snapshot", "-c", "user.email=snapshot@invalid", ...args], { cwd: work, env });
    try {
      g("init", "-q", "-b", BRANCH);
      g("add", "-A");
      g("commit", "-q", "-m", "snapshot");
      g("push", "--force", "-q", remote, `HEAD:refs/heads/${BRANCH}`);
    } finally {
      rmSync(dirname(askpass), { recursive: true, force: true });
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, kind: classifyError(`${e?.stderr ?? ""}\n${e?.message ?? ""}`) };
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}
