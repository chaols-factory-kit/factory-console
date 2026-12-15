import { execFileSync } from "node:child_process";
import { existsSync, realpathSync } from "node:fs";
import { readJsonCached } from "./local/fs-cache.ts";
import { basename, dirname, join, resolve, sep } from "node:path";

export type Source = "github" | "seed";

export interface Config {
  repo: string;
  local_path: string;
  port: number;
  // 方案 port。只綁 127.0.0.1，跟控制台 port 不同 origin。預設 4879（4871 是展示版）。
  annotate_port: number;
  source: Source;
  // 預覽讀慢一點用。只在 seed 模式生效，github 模式一律是 0。
  seed_delay_ms: number;
  // 區網模式。只有明確開才開；seed 模式一律關。
  lan: boolean;
  // 區網模式要不要配對。只有 lan 開、非 seed、且明確關才是 false；其他一律 true。
  lan_pairing: boolean;
  // 工廠的工人留言用的帳號。沒寫就問 gh。
  account?: string;
}

export interface RawConfig {
  account?: string;
  repo?: string;
  local_path?: string;
  port?: number;
  annotate_port?: number;
  source?: string;
  lan?: unknown;
  lan_pairing?: unknown;
}

const REPO_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

// 不是非負整數就當沒設。
function parseDelay(v: string | undefined): number {
  return v !== undefined && /^\d+$/.test(v) ? Number(v) : 0;
}

export function findFactoryRoot(from: string): string | undefined {
  let dir = resolve(from);
  for (;;) {
    if (existsSync(join(dir, ".factory", "manifest.json"))) return dir;
    const up = dirname(dir);
    if (up === dir) return undefined;
    dir = up;
  }
}

function repoFromOrigin(localPath: string): string | undefined {
  let url: string;
  try {
    url = execFileSync("git", ["-C", localPath, "remote", "get-url", "origin"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return undefined;
  }
  const m = /github\.com[:/]([^/]+)\/(.+?)(?:\.git)?\/?$/.exec(url);
  return m ? `${m[1]}/${m[2]}` : undefined;
}

function resolveSource(raw: RawConfig, env: Record<string, string | undefined>): Source {
  let source: Source;
  if (raw.source === undefined) source = "github";
  else if (raw.source === "github" || raw.source === "seed") source = raw.source;
  else throw new Error(`設定的 source 只能是 github 或 seed，拿到 ${String(raw.source)}`);
  if (env.CONSOLE_SOURCE === "seed") source = "seed";
  return source;
}

export function loadConfig(opts: {
  root: string;
  env: Record<string, string | undefined>;
  raw: RawConfig;
}): Config {
  const { root, env, raw } = opts;

  const source = resolveSource(raw, env);
  const localPath = resolveLocalPath({ root, env, raw });

  const repo = raw.repo ?? repoFromOrigin(localPath);
  if (!repo) {
    throw new Error(`設定沒有 repo，而且從 ${localPath} 的 origin 推不出來。不猜，請在 console.config.json 寫 repo。`);
  }
  if (!REPO_RE.test(repo)) throw new Error(`設定的 repo 必須是 <owner>/<name>，拿到 ${repo}`);

  const lan = source !== "seed" && (env.CONSOLE_LAN === "1" || raw.lan === true);
  const pairingOff = env.CONSOLE_LAN_PAIRING === "0" || raw.lan_pairing === false;

  const port = raw.port ?? 4870;
  const annotatePort = raw.annotate_port ?? 4879;
  if (!Number.isInteger(annotatePort) || annotatePort < 1 || annotatePort > 65535) {
    throw new Error(`設定的 annotate_port 必須是 1 到 65535 的整數，拿到 ${String(annotatePort)}`);
  }
  if (annotatePort === port) throw new Error(`設定的 annotate_port 不能跟 port 一樣（${port}）`);

  return {
    repo,
    local_path: localPath,
    port,
    annotate_port: annotatePort,
    source,
    seed_delay_ms: source === "seed" ? parseDelay(env.CONSOLE_SEED_DELAY_MS) : 0,
    lan,
    lan_pairing: !(lan && pairingOff),
    ...(raw.account ? { account: raw.account } : {}),
  };
}

// 順序：CONSOLE_CONFIG、<root>、<root> 上一層、上一層叫 releases 時再上一層。
// CONSOLE_CONFIG 有設而檔案不存在就丟錯，不往下找。空字串當沒設。
export function resolveConfigPath(root: string, env: Record<string, string | undefined>): string | undefined {
  const explicit = env.CONSOLE_CONFIG;
  if (explicit !== undefined && explicit !== "") {
    if (!existsSync(explicit)) throw new Error(`CONSOLE_CONFIG 指到的設定檔不存在：${explicit}`);
    return explicit;
  }
  const r = resolve(root);
  const parent = dirname(r);
  const candidates = [r, parent];
  if (basename(parent) === "releases") candidates.push(dirname(parent));
  for (const dir of candidates) {
    const p = join(dir, "console.config.json");
    if (existsSync(p)) return p;
  }
  return undefined;
}

export function readConfigFile(root: string, env: Record<string, string | undefined> = {}): RawConfig {
  const path = resolveConfigPath(root, env);
  if (!path) return {};
  return structuredClone(readJsonCached<RawConfig>(path)) as RawConfig;
}

// 路徑含 releases 這一段，或等於同層 current 連結的目標。
export function isReleaseDir(dir: string): boolean {
  const d = resolve(dir);
  if (d.split(sep).includes("releases")) return true;
  const real = safeRealpath(d);
  for (const base of [dirname(d), dirname(dirname(d))]) {
    const link = join(base, "current");
    if (existsSync(link) && safeRealpath(link) === real) return true;
  }
  return false;
}

function safeRealpath(p: string): string {
  try {
    return realpathSync(p);
  } catch {
    return p;
  }
}

// 兩個進入點共用。有 local_path 照用；沒有就往上找 manifest，github 模式下找到 release 目錄就失敗。
export function resolveLocalPath(opts: {
  root: string;
  env: Record<string, string | undefined>;
  raw: RawConfig;
}): string {
  const { root, env, raw } = opts;
  if (raw.local_path !== undefined) return raw.local_path;
  const found = findFactoryRoot(root);
  const candidate = found ?? root;
  if (resolveSource(raw, env) === "github" && isReleaseDir(candidate)) {
    throw new Error(
      `找到的目錄 ${candidate} 是 release 目錄，不是工廠的本機路徑。請在 console.config.json 設 local_path，或用 CONSOLE_CONFIG 指到設定檔。`,
    );
  }
  return candidate;
}
