import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { BlockHelpResponse } from "../../shared/model.ts";
import { parseBlockHelp } from "../../shared/blockHelpParse.ts";

// 固定檔名。路徑只由呼叫端給的根目錄加這個名字組成，不收請求帶來的東西。
const FILE = "CONTEXT.md";

// 每一次呼叫重讀，不快取。
export async function readBlockHelp(dir: string): Promise<BlockHelpResponse> {
  let text: string;
  try {
    text = await readFile(join(dir, FILE), "utf8");
  } catch (e) {
    return { status: "unreadable", reason: `${FILE}：${e instanceof Error ? e.message : String(e)}` };
  }
  return { status: "ok", ...parseBlockHelp(text) };
}
