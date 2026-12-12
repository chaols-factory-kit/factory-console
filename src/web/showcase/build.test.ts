// 3.1、3.3：建置產物。
// 不帶旗標的建置不含 shim；展示版建置不含憑證與本機位址。
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
// @ts-expect-error 腳本是 .mjs，沒有型別宣告
import { scanDir as scanDirUntyped } from "../../../scripts/check-secrets.mjs";

const scanDir = scanDirUntyped as (dir: string) => { file: string; prefix: string }[];

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const tmp = mkdtempSync(join(tmpdir(), "showcase-build-"));
const normalDir = join(tmp, "normal");
const showcaseDir = join(tmp, "showcase");

function build(outDir: string, showcase: boolean): void {
  const env = { ...process.env };
  delete env.VITE_SHOWCASE;
  // vitest 把 NODE_ENV 設成 test，子行程繼承會建出開發版的 React。建置要照正式的樣子。
  env.NODE_ENV = "production";
  if (showcase) env.VITE_SHOWCASE = "1";
  execFileSync("npx", ["vite", "build", "--outDir", outDir, "--emptyOutDir"], { cwd: ROOT, env, stdio: "pipe" });
}

function files(dir: string): string[] {
  const out: string[] = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...files(p));
    else out.push(p);
  }
  return out;
}

// 本機位址：127.0.0.1、localhost、/home/。
// 例外只有一個：相依套件（檔案網址轉路徑）的錯誤訊息文字 `"localhost" or empty`，它不是位址。
// 要掃出 `http://localhost:4870` 這類真的位址，所以例外只吃那一句，不吃整個詞。
const LOCAL = /127\.0\.0\.1|localhost|\/home\//g;
const KNOWN_LIBRARY_TEXT = '"localhost" or empty';

function localHits(dir: string): string[] {
  const hits: string[] = [];
  for (const f of files(dir)) {
    const text = readFileSync(f, "latin1");
    for (const m of text.matchAll(LOCAL)) {
      const around = text.slice(Math.max(0, m.index - 1), m.index + m[0].length + 10);
      if (m[0] === "localhost" && around.startsWith(KNOWN_LIBRARY_TEXT)) continue;
      hits.push(`${f}：${m[0]}`);
    }
  }
  return hits;
}

// 樣本快照：manifest 加一個 API 檔。格式照 snapshot.mjs 的輸出。
function writeSampleSnapshot(dir: string): void {
  mkdirSync(join(dir, "api"), { recursive: true });
  writeFileSync(join(dir, "api", "tasks.json"), JSON.stringify({ tasks: [] }));
  writeFileSync(
    join(dir, "manifest.json"),
    JSON.stringify({ version: 1, generated_at: "2026-12-12T03:00:00.000Z", files: { "/api/tasks": { file: "tasks.json", sha256: "x" } }, removed: [] }),
  );
}

beforeAll(() => {
  build(normalDir, false);
  build(showcaseDir, true);
  writeSampleSnapshot(showcaseDir);
}, 180_000);

afterAll(() => {
  rmSync(tmp, { recursive: true, force: true });
});

describe("3.1 不帶旗標的建置不含 shim", () => {
  it("沒有 shim 的檔案與字串", () => {
    const names = files(normalDir).map((f) => f.slice(normalDir.length));
    expect(names.filter((n) => /shim/.test(n))).toEqual([]);
    for (const f of files(normalDir).filter((p) => /\.js$/.test(p))) {
      const text = readFileSync(f, "utf8");
      expect(text).not.toContain("展示版只讀");
      expect(text).not.toContain("展示版快照時間");
    }
  });

  it("展示版建置有 shim", () => {
    const text = files(showcaseDir)
      .filter((p) => /\.js$/.test(p))
      .map((p) => readFileSync(p, "utf8"))
      .join("\n");
    expect(text).toContain("展示版只讀");
  });
});

describe("3.3 展示版建置不含憑證與本機位址", () => {
  it("樣本快照加建置：check-secrets 與位址掃描全過", () => {
    expect(scanDir(showcaseDir)).toEqual([]);
    expect(localHits(showcaseDir)).toEqual([]);
  });

  it("塞一個 ghp_ 字串就變紅", () => {
    const bad = join(showcaseDir, "api", "planted.json");
    writeFileSync(bad, JSON.stringify({ note: `ghp_${"a".repeat(36)}` }));
    try {
      expect(scanDir(showcaseDir).length).toBeGreaterThan(0);
    } finally {
      rmSync(bad);
    }
  });

  it("塞本機位址與家目錄路徑就變紅", () => {
    const bad = join(showcaseDir, "api", "planted.json");
    for (const planted of ["http://127.0.0.1:4870/api", "http://localhost:4870", "/home/someone/factory"]) {
      writeFileSync(bad, JSON.stringify({ note: planted }));
      try {
        expect(localHits(showcaseDir).length).toBeGreaterThan(0);
      } finally {
        rmSync(bad);
      }
    }
  });
});
