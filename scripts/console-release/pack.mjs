// 把建置好的控制台打成發行檔。見 specs/console-release/design.md 6.1。
// 只用 Node 內建模組與系統的 tar。
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const TAG_PATTERN = /^v(\d+\.\d+\.\d+)$/;
const TEST_FILE = /\.test\./;

// 標籤 v1.2.3 → "1.2.3"。格式不對回 null，CI 不發。
export function versionFromTag(tag) {
  const m = TAG_PATTERN.exec(String(tag ?? ""));
  return m ? m[1] : null;
}

function isTestFile(name) {
  return TEST_FILE.test(name);
}

// 走一遍目錄，回相對路徑（只列檔案與 symlink，用 / 分隔，排序）。不跟著 symlink 走。
function walk(dir, base = dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(path, base));
    else out.push(relative(base, path).split("\\").join("/"));
  }
  return out.sort();
}

function sha256Of(file) {
  return createHash("sha256").update(readFileSync(file)).digest("hex");
}

export function pack({ root, version, repo, outDir }) {
  if (!root || !version || !repo || !outDir) {
    throw new Error("pack 需要 root、version、repo、outDir");
  }
  if (!existsSync(join(root, "dist"))) {
    throw new Error("root 底下沒有 dist/。先 build，再打包。");
  }
  const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  const stage = mkdtempSync(join(tmpdir(), "console-pack-"));
  try {
    // 只放白名單裡的東西。src/、console.config.json、.env*、seed/、.factory/、specs/ 因此不會進來。
    const keepNoTests = (src) => !isTestFile(src.split(/[\\/]/).pop());
    cpSync(join(root, "dist"), join(stage, "dist"), {
      recursive: true,
      verbatimSymlinks: true,
      filter: keepNoTests,
    });
    for (const f of ["package.json", "package-lock.json"]) {
      if (existsSync(join(root, f))) cpSync(join(root, f), join(stage, f));
    }
    // node_modules 由 CI 先 `npm prune --omit=dev`，這裡原樣收。第三方套件裡的檔名不動它。
    if (existsSync(join(root, "node_modules"))) {
      cpSync(join(root, "node_modules"), join(stage, "node_modules"), {
        recursive: true,
        verbatimSymlinks: true,
      });
    }
    const scriptsSrc = join(root, "scripts", "console-release");
    if (existsSync(scriptsSrc)) {
      mkdirSync(join(stage, "scripts", "console-release"), { recursive: true });
      for (const name of readdirSync(scriptsSrc)) {
        if (name.endsWith(".mjs") && !isTestFile(name)) {
          cpSync(join(scriptsSrc, name), join(stage, "scripts", "console-release", name));
        }
      }
    }
    writeFileSync(
      join(stage, "release.json"),
      JSON.stringify({ version, repo, node: pkg.engines?.node ?? null }, null, 2) + "\n",
    );

    const files = walk(stage);
    // 自檢：node_modules 以外不該有 src/ 或測試檔。
    const bad = files.filter(
      (f) => !f.startsWith("node_modules/") && (f.startsWith("src/") || isTestFile(f.split("/").pop())),
    );
    if (bad.length > 0) throw new Error(`發行檔不該含這些：${bad.slice(0, 3).join("、")}`);

    mkdirSync(outDir, { recursive: true });
    const name = `factory-console-${version}.tgz`;
    const archive = join(outDir, name);
    const sha256File = `${archive}.sha256`;
    rmSync(archive, { force: true });
    execFileSync("tar", ["-czf", archive, "-C", stage, "."]);
    writeFileSync(sha256File, `${sha256Of(archive)}  ${name}\n`);
    return { archive, sha256File, files };
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}

function arg(argv, flag) {
  const i = argv.indexOf(flag);
  return i >= 0 ? argv[i + 1] : undefined;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2);
  if (argv.includes("--parse-tag")) {
    // 給 CI 判斷標籤。不合格式就不印、結束碼 1。
    const v = versionFromTag(arg(argv, "--parse-tag"));
    if (!v) process.exit(1);
    console.log(v);
  } else {
    const { archive, sha256File, files } = pack({
      root: arg(argv, "--root") ?? process.cwd(),
      version: arg(argv, "--version"),
      repo: arg(argv, "--repo"),
      outDir: arg(argv, "--out") ?? "release-out",
    });
    console.log(`${archive}\n${sha256File}\n${files.length} 個檔案`);
  }
}
