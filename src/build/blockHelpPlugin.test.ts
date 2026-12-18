import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { parseBlockHelp } from "../shared/blockHelpParse.ts";
import { blockHelpPlugin, buildBlockHelpModule } from "./blockHelpPlugin.ts";

const REPO_CONTEXT = join(import.meta.dirname, "..", "..", "CONTEXT.md");
const dirs: string[] = [];

function tmp(): string {
  const d = mkdtempSync(join(tmpdir(), "block-help-"));
  dirs.push(d);
  return d;
}

function evalModule(code: string): unknown {
  return new Function(`${code.replace("export const blockHelp =", "return")}`)();
}

afterEach(() => {
  vi.unstubAllEnvs();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe("buildBlockHelpModule", () => {
  it("模組內容等於 parseBlockHelp(CONTEXT.md)", () => {
    const root = tmp();
    const text = "### 區塊說明\n\n#### A\n\n##### 這一區是什麼\n\n一\n\n### 學習順序\n\n1. 甲\n";
    writeFileSync(join(root, "CONTEXT.md"), text);
    expect(evalModule(buildBlockHelpModule(root).code)).toEqual(parseBlockHelp(text));
  });

  it("CONTEXT.md 不存在就丟錯，訊息含檔名與原因", () => {
    expect(() => buildBlockHelpModule(tmp())).toThrow(/CONTEXT\.md.*ENOENT/s);
  });

  it("只讀不寫：跑完之後 CONTEXT.md 沒變", () => {
    const root = tmp();
    const file = join(root, "CONTEXT.md");
    writeFileSync(file, "### 區塊說明\n");
    buildBlockHelpModule(root);
    expect(readFileSync(file, "utf8")).toBe("### 區塊說明\n");
  });
});

describe("blockHelpPlugin", () => {
  const plugin = blockHelpPlugin();
  const resolveId = plugin.resolveId as (id: string) => string | undefined;
  const load = plugin.load as (this: { addWatchFile(f: string): void }, id: string) => string | undefined;

  it("只認 virtual:block-help，內部 id 加 \\0 前綴", () => {
    expect(resolveId("virtual:block-help")).toBe("\0virtual:block-help");
    expect(resolveId("other")).toBeUndefined();
    expect(load.call({ addWatchFile() {} }, "other")).toBeUndefined();
  });

  it("載入的內容等於 repo 根目錄 CONTEXT.md 的解析，並監看那個檔", () => {
    const watched: string[] = [];
    const code = load.call({ addWatchFile: (f) => watched.push(f) }, "\0virtual:block-help")!;
    expect(evalModule(code)).toEqual(parseBlockHelp(readFileSync(REPO_CONTEXT, "utf8")));
    expect(watched).toEqual([REPO_CONTEXT]);
  });

  it("環境變數與工作目錄不影響來源（config.local_path 不參與）", () => {
    const before = load.call({ addWatchFile() {} }, "\0virtual:block-help");
    vi.stubEnv("LOCAL_PATH", tmp());
    vi.stubEnv("FACTORY_LOCAL_PATH", tmp());
    const cwd = process.cwd();
    process.chdir(tmp());
    try {
      expect(load.call({ addWatchFile() {} }, "\0virtual:block-help")).toBe(before);
    } finally {
      process.chdir(cwd);
    }
  });

  it("vite.config.ts 只掛一處外掛", () => {
    const text = readFileSync(join(import.meta.dirname, "..", "..", "vite.config.ts"), "utf8");
    expect(text.match(/blockHelpPlugin\(\)/g)).toHaveLength(1);
  });
});
