import { afterEach, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { scanDir } from "../check-secrets.mjs";
import { pack, versionFromTag } from "./pack.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, "..", "..");
const dirs = [];
function tmp() {
  const d = mkdtempSync(join(tmpdir(), "pack-"));
  dirs.push(d);
  return d;
}
afterEach(() => {
  while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true });
});

function put(root, path, text = "x") {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
}

function fakeRoot() {
  const root = tmp();
  put(root, "dist/client/index.html", "<html></html>");
  put(root, "dist/server/main.js", "console.log(1)");
  put(root, "dist/server/main.test.js", "leak");
  put(root, "package.json", JSON.stringify({ name: "x", engines: { node: ">=26 <27" } }));
  put(root, "package-lock.json", "{}");
  put(root, "node_modules/hono/index.js", "x");
  put(root, "node_modules/hono/src/a.js", "第三方的 src 照放");
  put(root, "scripts/console-release/cli.mjs", "cli");
  put(root, "scripts/console-release/cli.test.mjs", "test");
  put(root, "scripts/other.mjs", "不在白名單");
  put(root, "src/server/a.ts", "x");
  put(root, "src/a.test.ts", "x");
  put(root, "console.config.json", "{}");
  put(root, ".env.local", "X=1");
  put(root, "seed/a.json", "{}");
  put(root, ".factory/manifest.json", "{}");
  put(root, "specs/a/tasks.md", "x");
  return root;
}

describe("pack", () => {
  it("清單有該有的，沒有不該有的", () => {
    const { files } = pack({ root: fakeRoot(), version: "1.2.3", repo: "o/r", outDir: tmp() });
    expect(files).toContain("dist/client/index.html");
    expect(files).toContain("release.json");
    expect(files).toContain("package.json");
    expect(files).toContain("package-lock.json");
    expect(files).toContain("node_modules/hono/index.js");
    expect(files).toContain("scripts/console-release/cli.mjs");
    expect(files.some((f) => f.startsWith("src/"))).toBe(false);
    expect(files.some((f) => /\.test\./.test(f))).toBe(false);
    for (const banned of ["console.config.json", ".env.local", "seed/", ".factory/", "specs/", "scripts/other.mjs"]) {
      expect(files.some((f) => f.startsWith(banned))).toBe(false);
    }
  });

  it("release.json 有 version、repo、node，repo 來自參數", () => {
    const out = tmp();
    const a = pack({ root: fakeRoot(), version: "1.2.3", repo: "someone/else", outDir: out });
    const x = tmp();
    execFileSync("tar", ["-xzf", a.archive, "-C", x]);
    expect(JSON.parse(readFileSync(join(x, "release.json"), "utf8"))).toEqual({
      version: "1.2.3",
      repo: "someone/else",
      node: ">=26 <27",
    });
  });

  it(".sha256 與檔案實際的雜湊一致，格式是「雜湊  檔名」", () => {
    const { archive, sha256File } = pack({ root: fakeRoot(), version: "1.2.3", repo: "o/r", outDir: tmp() });
    const actual = createHash("sha256").update(readFileSync(archive)).digest("hex");
    expect(readFileSync(sha256File, "utf8")).toBe(`${actual}  factory-console-1.2.3.tgz\n`);
    expect(archive.endsWith("factory-console-1.2.3.tgz")).toBe(true);
  });

  it("解開後的內容跑 check-secrets 沒有命中", () => {
    const { archive } = pack({ root: fakeRoot(), version: "1.2.3", repo: "o/r", outDir: tmp() });
    const x = tmp();
    execFileSync("tar", ["-xzf", archive, "-C", x]);
    expect(scanDir(x)).toEqual([]);
  });

  it("內容有像憑證的字串時，check-secrets 掃得到", () => {
    const root = fakeRoot();
    put(root, "dist/server/leak.js", "ghp_abcDEF0123456789");
    const { archive } = pack({ root, version: "1.2.3", repo: "o/r", outDir: tmp() });
    const x = tmp();
    execFileSync("tar", ["-xzf", archive, "-C", x]);
    expect(scanDir(x)).toHaveLength(1);
  });

  it("沒有 dist/ 就失敗", () => {
    const root = tmp();
    put(root, "package.json", "{}");
    expect(() => pack({ root, version: "1.0.0", repo: "o/r", outDir: tmp() })).toThrow(/dist/);
  });
});

describe("versionFromTag", () => {
  it.each([
    ["v1.2.3", "1.2.3"],
    ["v0.0.1", "0.0.1"],
    ["v10.20.30", "10.20.30"],
  ])("%s → %s", (tag, v) => {
    expect(versionFromTag(tag)).toBe(v);
  });
  it.each(["1.2.3", "v1.2", "v1.2.3.4", "v1.2.3-rc1", "vx.y.z", "v1.2.3\n", "", "release", undefined])(
    "%s 不發",
    (tag) => {
      expect(versionFromTag(tag)).toBeNull();
    },
  );
});

describe("console-release.yml", () => {
  const yml = readFileSync(join(repoRoot, ".github/workflows/console-release.yml"), "utf8");

  it("觸發只有 v* 標籤", () => {
    const on = yml.slice(yml.indexOf("\non:"), yml.indexOf("\npermissions:"));
    expect(on).toMatch(/push:\s*\n\s+tags:\s*\n\s+- "v\*"/);
    expect(on).not.toMatch(/pull_request|branches|workflow_dispatch|schedule/);
  });

  it("contents: write 只出現在這一個工作流程檔", () => {
    const wfDir = join(repoRoot, ".github/workflows");
    const names = execFileSync("ls", [wfDir], { encoding: "utf8" }).split("\n").filter(Boolean);
    const withWrite = names.filter((n) => /contents:\s*write/.test(readFileSync(join(wfDir, n), "utf8")));
    expect(withWrite).toEqual(["console-release.yml"]);
  });

  it("不含寫死的帳號，repo 取自 GITHUB_REPOSITORY", () => {
    expect(yml).toContain("${{ github.repository }}");
    expect(yml).not.toMatch(/github\.com\/[A-Za-z0-9_-]+\//);
    expect(yml).not.toMatch(/\/home\//);
  });

  it("用 GITHUB_TOKEN 發，標籤格式交給 pack.mjs 判斷", () => {
    expect(yml).toContain("secrets.GITHUB_TOKEN");
    expect(yml).toContain("--parse-tag");
    expect(yml).toContain("steps.tag.outputs.version");
  });
});
