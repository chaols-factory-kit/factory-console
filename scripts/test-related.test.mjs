import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { GUARDS, changedFiles, loadRepo, selectTests } from "./test-related.mjs";

const ROOT = join(import.meta.dirname, "..");
const pick = (files, changed) => selectTests({ files: new Map(Object.entries(files)), changed }).tests;

describe("selectTests", () => {
  it("改到的測試自己會被挑到，沒關的不會", () => {
    expect(pick({ "src/a.test.ts": "", "src/b.test.ts": "" }, ["src/a.test.ts"])).toEqual(["src/a.test.ts"]);
  });

  it("隔一層 import 也挑得到，副檔名與 index 可省略", () => {
    const files = {
      "src/x.ts": "",
      "src/mid/index.ts": 'export { x } from "../x";',
      "src/mid.test.ts": 'import { x } from "./mid";',
      "src/dyn.test.ts": 'const m = await import("./x.ts");',
      "src/other.test.ts": 'import { y } from "./y.ts";',
    };
    expect(pick(files, ["src/x.ts"])).toEqual(["src/dyn.test.ts", "src/mid.test.ts"]);
  });

  it("測試直接讀檔案，用字串提到檔名就挑到", () => {
    const files = {
      "src/web/styles.css": "",
      "src/web/a.test.ts": 'readFileSync(join(import.meta.dirname, "styles.css"), "utf8")',
      "src/web/b.test.ts": 'readFileSync("src/web/styles.css", "utf8")',
      "src/web/c.test.ts": 'readFileSync("src/web/otherstyles.css", "utf8")',
      "src/web/d.test.ts": "// 說明：styles.css 不在這裡驗",
    };
    expect(pick(files, ["src/web/styles.css"])).toEqual(["src/web/a.test.ts", "src/web/b.test.ts"]);
  });

  it("透過輔助檔讀檔案，用輔助檔的測試也挑到", () => {
    const files = {
      "src/web/styles.css": "",
      "src/web/testCss.ts": 'export const css = readFileSync("src/web/styles.css", "utf8");',
      "src/web/a.test.ts": 'import { css } from "./testCss.ts";',
    };
    expect(pick(files, ["src/web/styles.css"])).toEqual(["src/web/a.test.ts"]);
  });

  it("列資料夾的測試，資料夾底下多一個檔案就挑到", () => {
    const files = {
      "src/web/New.tsx": "",
      "src/web/scan.test.ts": 'readdirSync("src/web", { recursive: true })',
      "src/web/here.test.ts": "readdirSync(import.meta.dirname)",
      "src/server/scan.test.ts": "readdirSync(import.meta.dirname)",
    };
    expect(pick(files, ["src/web/New.tsx"])).toEqual(["src/web/here.test.ts", "src/web/scan.test.ts"]);
  });

  it("globalThis 不是列資料夾", () => {
    const files = { "src/web/New.tsx": "", "src/web/a.test.ts": 'globalThis.fetch = vi.fn(); const s = "..";' };
    expect(pick(files, ["src/web/New.tsx"])).toEqual([]);
  });

  it("只引用型別的不算，tsc 會檢查", () => {
    const files = {
      "src/x.ts": "",
      "src/a.test.ts": 'import type { X } from "./x.ts";',
      "src/b.test.ts": 'import type {\n  X,\n} from "./x.ts";\nimport { y } from "./x.ts";',
    };
    expect(pick(files, ["src/x.ts"])).toEqual(["src/b.test.ts"]);
  });

  it("別的資料夾裡同名的檔案不算", () => {
    const files = { "src/a/model.ts": "", "src/b/model.ts": "", "src/b/b.test.ts": 'import { m } from "./model.ts";' };
    expect(pick(files, ["src/a/model.ts"])).toEqual([]);
  });

  it("純 CSS 只算直接讀它的，不從 import 往上追；CSS module 照追", () => {
    const files = {
      "src/web/styles.css": "",
      "src/web/a.module.css": "",
      "src/web/main.tsx": 'import "./styles.css";',
      "src/web/A.tsx": 'import css from "./a.module.css";',
      "src/web/main.test.tsx": 'import "./main.tsx";',
      "src/web/A.test.tsx": 'import { A } from "./A.tsx";',
    };
    expect(pick(files, ["src/web/styles.css"])).toEqual([]);
    expect(pick(files, ["src/web/a.module.css"])).toEqual(["src/web/A.test.tsx"]);
  });

  it("改初始資料，提到 seed 的測試都挑到", () => {
    const files = {
      "seed/issues/7.json": "",
      "src/a.test.ts": 'const SEED = join(ROOT, "seed");',
      "src/b.test.ts": 'new URL("../seed/now.txt", import.meta.url)',
      "src/c.test.ts": 'const seedling = "x";',
    };
    expect(pick(files, ["seed/issues/7.json"])).toEqual(["src/a.test.ts", "src/b.test.ts"]);
  });

  it("刪掉的檔案照樣挑得到提到它的測試", () => {
    expect(pick({ "src/a.test.ts": 'import "./gone.ts";' }, ["src/gone.ts"])).toEqual(["src/a.test.ts"]);
  });

  it("改 src/web 一定帶上全站守門測試", () => {
    expect(GUARDS).toHaveLength(4);
    const files = Object.fromEntries([["src/web/New.tsx", ""], ...GUARDS.map((g) => [g, ""])]);
    expect(pick(files, ["src/web/New.tsx"])).toEqual([...GUARDS].sort());
  });

  it("影響全部測試的設定檔不展開成整套，另外列出來", () => {
    const files = new Map([["package.json", ""], ["src/a.test.ts", ""], ["src/b.test.ts", 'read("package.json")']]);
    const r = selectTests({ files, changed: ["package.json"] });
    expect(r.tests).toEqual(["src/b.test.ts"]);
    expect(r.global).toEqual(["package.json"]);
  });
});

describe("對著這個 repo", () => {
  it("只改 styles.css，程式碼裡提到它的測試一支都不漏", () => {
    const { files } = loadRepo(ROOT);
    const { tests } = selectTests({ files, changed: ["src/web/styles.css"] });
    const direct = [...files].filter(([p, t]) => /\.test\.(tsx?|mjs)$/.test(p) && /readFileSync\([^;\n]*["'/]styles\.css["']/.test(t));
    expect(direct.length).toBeGreaterThan(30);
    expect(direct.map(([p]) => p).filter((p) => !tests.includes(p))).toEqual([]);
  });

  it("守門測試的路徑都還在", () => {
    expect(GUARDS.filter((g) => !existsSync(join(ROOT, g)))).toEqual([]);
  });

  it("checks.json 填的指令在 package.json 裡，整套的指令沒變", () => {
    const { commands } = JSON.parse(readFileSync(join(ROOT, ".factory/checks.json"), "utf8"));
    const { scripts } = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
    expect(commands.test).toBe("npm test");
    expect(commands.test_related).toBe("npm run test:related");
    expect(scripts["test:related"]).toContain("scripts/test-related.mjs");
  });
});

describe("changedFiles", () => {
  it("合起已 commit、沒 commit 與新檔案，比的是分岔點", () => {
    const out = {
      "merge-base HEAD origin/main": "abc\n",
      "diff --name-only --no-renames -z abc": "src/a.ts\0src/中文.ts\0",
      "ls-files --others --exclude-standard -z": "src/new.ts\0",
    };
    expect(changedFiles((args) => out[args.join(" ")])).toEqual(["src/a.ts", "src/new.ts", "src/中文.ts"]);
  });
});
