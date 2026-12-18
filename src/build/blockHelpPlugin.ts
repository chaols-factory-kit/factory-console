import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { Plugin } from "vite";
import { parseBlockHelp } from "../shared/blockHelpParse.ts";

const MODULE_ID = "virtual:block-help";
const RESOLVED_ID = `\0${MODULE_ID}`;
// 固定檔名，固定在這個 repo 的根目錄。不收環境變數，不讀 config.local_path。
const FILE = "CONTEXT.md";
const REPO_ROOT = resolve(import.meta.dirname, "..", "..");

// 讀 <root>/CONTEXT.md 並解析成模組內容。讀不到就丟錯，訊息含檔名與原因。只讀不寫。
export function buildBlockHelpModule(root: string): { file: string; code: string } {
  const file = join(root, FILE);
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch (e) {
    throw new Error(`區塊說明打包失敗，讀不到 ${FILE}（${file}）：${e instanceof Error ? e.message : String(e)}`);
  }
  return { file, code: `export const blockHelp = ${JSON.stringify(parseBlockHelp(text))};\n` };
}

export function blockHelpPlugin(): Plugin {
  return {
    name: "block-help",
    resolveId(id) {
      return id === MODULE_ID ? RESOLVED_ID : undefined;
    },
    load(id) {
      if (id !== RESOLVED_ID) return undefined;
      const { file, code } = buildBlockHelpModule(REPO_ROOT);
      this.addWatchFile(file);
      return code;
    },
  };
}
