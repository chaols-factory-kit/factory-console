// 只跑跟這個分支的改動有關的測試。用法：npm run test:related（加 -- --list 只列出，不跑）
// 為什麼不用 vitest --changed：它只照 import 挑，直接讀檔案或列資料夾的測試它看不到。
// 挑法寧可多挑：import 往上追到測試，再加上用字串提到檔名、列到那個資料夾的。
// 檔名是組出來的（`${name}.css`）挑不到，整套由 CI 跑。
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { basename, dirname, join, posix } from "node:path";
import { fileURLToPath } from "node:url";

// 全站守門測試，見 docs/tech-spec.md「測試慣例」。改到 src/web/ 就一定跑。
export const GUARDS = [
  "src/web/poll/mergeSlim.test.tsx",
  "src/web/noDefaultControls.test.ts",
  "src/web/help/coverage.test.ts",
  "src/web/icons/guard.test.ts",
];

// 改了等於每一支都有關。不展開成整套，只印出來，交給 CI。
const GLOBAL = new Set(["package.json", "package-lock.json", "tsconfig.json", "vitest.config.ts", "src/web/testSetup.ts"]);

const TEST = /^(src\/.*\.test\.tsx?|scripts\/.*\.test\.mjs)$/;
const CODE = /\.(tsx?|mjs|js)$/;
const IMPORT = /(?:\bfrom|\bimport|\b(?:import|require|mock|doMock|importActual|importOriginal)(?:<[^()]*>)?\()\s*["'](\.[^"'\n]+)["']/g;
// 只引用型別的執行時不存在，由 tsc 檢查。
const TYPE_ONLY = /\b(?:import|export)\s+type\s[^;"']*?\bfrom\s*["'][^"'\n]+["']/g;
const READS = /readFile|readdir|existsSync|createReadStream|import\.meta\.glob|\bglob(?:Sync)?\(|new URL\(|\bcp(?:Sync)?\(|\?raw/;
const LISTS = /readdir|import\.meta\.glob|\bglob(?:Sync)?\(/;
const SPAWNS = /\b(?:spawn|exec|fork)/;
const SUFFIXES = ["", ".ts", ".tsx", ".mjs", ".js", ".css", ".json", "/index.ts", "/index.tsx"];

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** 整行都是註解的不算提到。 */
const withoutComments = (text) => text.replace(/^\s*(?:\/\/|\/?\*).*$/gm, "");

function resolveImport(from, spec, known) {
  const base = posix.join(posix.dirname(from), spec.replace(/\?.*$/, ""));
  const bases = [base, base.replace(/\.m?js$/, ".ts"), base.replace(/\.js$/, ".tsx")];
  return bases.flatMap((b) => SUFFIXES.map((s) => b + s)).find((p) => known.has(p));
}

/** 列資料夾的檔案列到哪幾個。一個都看不出來就當成列自己所在的資料夾。 */
function listedDirs(path, code, dirs) {
  const found = new Set();
  for (const [, , s] of code.matchAll(/(["'`])([^"'`\n]+)\1/g)) {
    const clean = s.replace(/\/\*.*$/, "").replace(/\/$/, "");
    if (dirs.has(clean)) found.add(clean);
    const relative = posix.join(posix.dirname(path), clean);
    if (dirs.has(relative)) found.add(relative);
  }
  if (found.size === 0 || /readdir\w*\(\s*(?:import\.meta\.dirname|__dirname)\s*[,)]/.test(code)) found.add(posix.dirname(path));
  return [...found];
}

/** files：路徑 → 內容（不是程式碼的可以是空字串）。changed：改到的路徑，刪掉的也算。 */
export function selectTests({ files, changed }) {
  const known = new Set([...files.keys(), ...changed]);
  const dirs = new Set();
  for (const p of known) for (let d = posix.dirname(p); d !== "."; d = posix.dirname(d)) dirs.add(d);

  const importers = new Map();
  const readers = [];
  const spawners = [];
  for (const [path, text] of files) {
    if (!CODE.test(path)) continue;
    // 解析得到的 import 拿掉，剩下的字串才拿去比檔名，不然別處同名的檔案也會算進來。
    const code = withoutComments(text)
      .replace(TYPE_ONLY, "")
      .replace(IMPORT, (whole, spec) => {
        const target = resolveImport(path, spec, known);
        if (!target) return whole;
        if (!importers.has(target)) importers.set(target, []);
        importers.get(target).push(path);
        return "";
      });
    if (TEST.test(path) || READS.test(code)) {
      readers.push({ path, code, dirs: LISTS.test(code) ? listedDirs(path, code, dirs) : [] });
    }
    if (SPAWNS.test(code)) spawners.push({ path, code });
  }

  const mentions = (name) => {
    const re = new RegExp(`(?<![\\w.-])${escape(name)}(?![\\w-])`);
    return ({ code }) => re.test(code);
  };
  const seen = new Set();
  const queue = [];
  const add = (p) => {
    if (!seen.has(p)) {
      seen.add(p);
      queue.push(p);
    }
  };

  const global = changed.filter((p) => GLOBAL.has(p));
  for (const p of changed) {
    for (const r of readers.filter(mentions(basename(p)))) add(r.path);
    for (const r of readers) if (r.dirs.some((d) => p.startsWith(`${d}/`))) add(r.path);
    if (!GLOBAL.has(p)) add(p);
  }
  // 初始資料多半是整個資料夾一起讀，不會提到檔名。
  if (changed.some((p) => p.startsWith("seed/"))) for (const r of readers.filter(mentions("seed"))) add(r.path);
  if (changed.some((p) => p.startsWith("src/web/"))) GUARDS.filter((g) => files.has(g)).forEach(add);

  while (queue.length > 0) {
    const p = queue.pop();
    // vitest 預設不處理純 CSS 的內容，import 它的測試看不到改動。直接讀檔的上面已經挑了。
    if (/(?<!\.module)\.css$/.test(p)) continue;
    for (const i of importers.get(p) ?? []) add(i);
    // 測試把腳本當成指令跑，腳本 import 的東西改了也算。
    if (p.startsWith("scripts/")) for (const s of spawners.filter(mentions(basename(p)))) add(s.path);
  }
  return { tests: [...seen].filter((p) => TEST.test(p) && files.has(p)).sort(), global };
}

const lines = (out) => out.split("\0").filter(Boolean);

/** 跟預設分支的分岔點比。還沒 commit 的與沒追蹤的新檔案也算。 */
export function changedFiles(git) {
  const base = git(["merge-base", "HEAD", "origin/main"]).trim();
  const tracked = lines(git(["diff", "--name-only", "--no-renames", "-z", base]));
  const fresh = lines(git(["ls-files", "--others", "--exclude-standard", "-z"]));
  return [...new Set([...tracked, ...fresh])].sort();
}

const gitIn = (root) => (args) => execFileSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 1 << 28 });

export function loadRepo(root) {
  const files = new Map();
  for (const p of lines(gitIn(root)(["ls-files", "--cached", "--others", "--exclude-standard", "-z"]))) {
    if (!CODE.test(p)) {
      files.set(p, "");
      continue;
    }
    try {
      files.set(p, readFileSync(join(root, p), "utf8"));
    } catch (e) {
      if (e.code !== "ENOENT") throw e; // 刪了還沒 commit
    }
  }
  return { files };
}

function main() {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  const changed = changedFiles(gitIn(root));
  const { files } = loadRepo(root);
  const { tests, global } = selectTests({ files, changed });
  const total = [...files.keys()].filter((p) => TEST.test(p)).length;
  if (global.length > 0) console.log(`${global.join("、")} 影響全部測試，這裡不展開，整套看 CI。`);
  console.log(`改到 ${changed.length} 個檔案，挑到 ${tests.length} 支測試（全部 ${total} 支）。`);
  if (process.argv.includes("--list")) {
    for (const t of tests) console.log(t);
    return 0;
  }
  if (tests.length === 0) return 0;
  const run = spawnSync(process.execPath, [join(root, "node_modules/vitest/vitest.mjs"), "run", ...tests], { cwd: root, stdio: "inherit" });
  return run.status ?? 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exitCode = main();
