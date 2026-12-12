import { afterEach, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  MAX_PER_HOUR,
  acquireLock,
  assertSnapshotRemote,
  classifyError,
  publishSnapshot,
  recentPushes,
  readState,
  writeState,
} from "./publish.mjs";

const dirs = [];
function tmp() {
  const d = mkdtempSync(join(tmpdir(), "publish-"));
  dirs.push(d);
  return d;
}
afterEach(() => {
  while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true });
});

const TOKEN = "github_pat_TESTTOKEN0123456789";
const git = (cwd, ...args) => execFileSync("git", args, { cwd, encoding: "utf8" });

function setup() {
  const root = tmp();
  const remote = join(root, "factory-console-snapshot.git");
  execFileSync("git", ["init", "--bare", "-q", remote]);
  const site = join(root, "site");
  mkdirSync(site);
  writeFileSync(join(site, "index.html"), "<h1>展示版</h1>");
  const snap = join(root, "snap");
  mkdirSync(join(snap, "api"), { recursive: true });
  writeFileSync(join(snap, "manifest.json"), "{}");
  writeFileSync(join(snap, "api", "load.json"), "{}");
  const tokenFile = join(root, "token");
  writeFileSync(tokenFile, `${TOKEN}\n`, { mode: 0o600 });
  return { root, remote, site, snap, tokenFile };
}

describe("remote 檢查", () => {
  it("只認 factory-console-snapshot，不認別的 repo，也不認帶帳密的網址", () => {
    expect(() => assertSnapshotRemote("https://github.com/o/factory-console-snapshot.git")).not.toThrow();
    expect(() => assertSnapshotRemote("https://github.com/o/factory-console.git")).toThrow();
    expect(() => assertSnapshotRemote("https://github.com/o/factory-console-snapshot-x.git")).toThrow();
    expect(() => assertSnapshotRemote(`https://x:${TOKEN}@github.com/o/factory-console-snapshot.git`)).toThrow();
    expect(() => assertSnapshotRemote("")).toThrow();
    expect(() => assertSnapshotRemote(undefined)).toThrow();
  });
});

describe("publishSnapshot", () => {
  it("只推一個 commit 到 gh-pages，內容是前端加快照，權杖不進命令列", async () => {
    const s = setup();
    const calls = [];
    const exec = (cmd, args, opts) => {
      calls.push({ cmd, args, env: opts.env });
      return execFileSync(cmd, args, { ...opts, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    };
    const r = await publishSnapshot({ snapshotDir: s.snap, siteDir: s.site, remote: s.remote, tokenFile: s.tokenFile, exec });
    expect(r.ok).toBe(true);
    expect(git(s.remote, "rev-list", "--count", "gh-pages").trim()).toBe("1");
    expect(git(s.remote, "branch", "--list").replace(/[\s*]/g, "")).toBe("gh-pages");
    const files = git(s.remote, "ls-tree", "-r", "--name-only", "gh-pages").split("\n").filter(Boolean).sort();
    expect(files).toEqual([".nojekyll", "api/load.json", "index.html", "manifest.json"]);
    // 第二次推還是只有一個 commit（force-push 換掉，不留歷史）
    writeFileSync(join(s.snap, "api", "load.json"), '{"n":2}');
    await publishSnapshot({ snapshotDir: s.snap, siteDir: s.site, remote: s.remote, tokenFile: s.tokenFile, exec });
    expect(git(s.remote, "rev-list", "--count", "gh-pages").trim()).toBe("1");
    for (const c of calls) {
      expect(JSON.stringify(c.args)).not.toContain(TOKEN);
      expect(JSON.stringify(c.env)).not.toContain(TOKEN);
    }
    const pushes = calls.filter((c) => c.args.includes("push"));
    expect(pushes).toHaveLength(2);
    for (const p of pushes) {
      expect(p.args).toContain("--force");
      expect(p.args).toContain(s.remote);
      expect(p.env.GIT_ASKPASS).toMatch(/\S/);
    }
  });

  it("推送失敗回種類，不丟權杖進結果", async () => {
    const s = setup();
    const r = await publishSnapshot({
      snapshotDir: s.snap,
      siteDir: s.site,
      remote: join(s.root, "missing", "factory-console-snapshot.git"),
      tokenFile: s.tokenFile,
    });
    expect(r.ok).toBe(false);
    expect(["auth", "network", "rejected", "other"]).toContain(r.kind);
    expect(JSON.stringify(r)).not.toContain(TOKEN);
  });

  it("權杖檔不在就是 auth，不起 git", async () => {
    const s = setup();
    let ran = 0;
    const r = await publishSnapshot({
      snapshotDir: s.snap,
      siteDir: s.site,
      remote: s.remote,
      tokenFile: join(s.root, "nope"),
      exec: () => {
        ran += 1;
        return "";
      },
    });
    expect(r).toEqual({ ok: false, kind: "auth" });
    expect(ran).toBe(0);
  });

  it("要推的整個目錄掃到機密就不推，回 scan-hit，log 只有前綴與檔", async () => {
    const s = setup();
    const SECRET = "ghp_abcDEF0123456789";
    writeFileSync(join(s.site, "app.js"), `var t="${SECRET}"`);
    let ran = 0;
    const r = await publishSnapshot({
      snapshotDir: s.snap,
      siteDir: s.site,
      remote: s.remote,
      tokenFile: s.tokenFile,
      exec: () => {
        ran += 1;
        return "";
      },
    });
    expect(r.ok).toBe(false);
    expect(r.kind).toBe("scan-hit");
    expect(ran).toBe(0);
    expect(r.log.join("\n")).toContain("前綴 ghp_");
    expect(r.log.join("\n")).toContain("app.js");
    expect(JSON.stringify(r)).not.toContain(SECRET);
  });

  it("remote 不是 factory-console-snapshot 就不推", async () => {
    const s = setup();
    const r = await publishSnapshot({
      snapshotDir: s.snap,
      siteDir: s.site,
      remote: join(s.root, "other.git"),
      tokenFile: s.tokenFile,
    });
    expect(r.ok).toBe(false);
    expect(r.kind).toBe("other");
  });
});

describe("classifyError", () => {
  it("四種", () => {
    expect(classifyError("fatal: Authentication failed for 'x'")).toBe("auth");
    expect(classifyError("remote: Permission to o/r denied\nfatal: unable to access: The requested URL returned error: 403")).toBe("auth");
    expect(classifyError("fatal: unable to access 'x': Could not resolve host: github.com")).toBe("network");
    expect(classifyError("! [remote rejected] HEAD -> gh-pages (protected branch hook declined)")).toBe("rejected");
    expect(classifyError("something odd")).toBe("other");
  });
});

describe("頻率上限與狀態檔", () => {
  it("一小時內達 8 次就是滿了，一小時前的不算", () => {
    expect(MAX_PER_HOUR).toBe(8);
    const now = 10_000_000_000;
    const eight = Array.from({ length: 8 }, (_, i) => now - i * 60_000);
    expect(recentPushes({ pushes: eight }, now)).toBe(8);
    expect(recentPushes({ pushes: [...eight.slice(0, 7), now - 3_600_001] }, now)).toBe(7);
    expect(recentPushes({}, now)).toBe(0);
  });

  it("狀態檔讀寫；壞掉或不在讀成空的", () => {
    const d = tmp();
    const f = join(d, "sub", "last.json");
    expect(readState(f)).toEqual({});
    writeState(f, { pushes: [1], manifest: { files: {} } });
    expect(readState(f).pushes).toEqual([1]);
    writeFileSync(f, "{not json");
    expect(readState(f)).toEqual({});
  });
});

describe("單一鎖", () => {
  it("上一輪還在就拿不到；放掉之後拿得到；死掉的行程留下的鎖會被換掉", () => {
    const d = tmp();
    const lock = join(d, "run.lock");
    const a = acquireLock(lock);
    expect(a).toBeTruthy();
    expect(acquireLock(lock)).toBeNull();
    a.release();
    expect(existsSync(lock)).toBe(false);
    const b = acquireLock(lock);
    expect(b).toBeTruthy();
    b.release();
    writeFileSync(lock, "2147483646");
    const c = acquireLock(lock);
    expect(c).toBeTruthy();
    expect(readFileSync(lock, "utf8")).toBe(String(process.pid));
    c.release();
  });
});
