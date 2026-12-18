// 讀預設分支的 gates.json 與 factory.json，交給 interpretSettings 解讀。
// 每一次呼叫都問來源；檔沒變時不耗額度，是請求層的條件式請求做的。
import type { GateSettings } from "../../shared/model.ts";
import type { ReadSource, SettingsPath } from "../source/types.ts";
import { interpretSettings, type FileResult } from "./gates.ts";

// 失敗原文：有狀態碼就帶上。
function failure(e: unknown): string {
  const status = (e as { status?: unknown } | null)?.status;
  const message = e instanceof Error ? e.message : String(e);
  return typeof status === "number" ? `HTTP ${status}：${message}` : message;
}

async function readOne(reader: ReadSource, path: SettingsPath, variant?: string): Promise<FileResult> {
  try {
    const f = await reader.readDefaultBranchFile!(path, variant);
    return { ok: true, content: f.content, sha: f.sha };
  } catch (e) {
    return { ok: false, error: failure(e) };
  }
}

// 兩個檔同時開始讀，各自一個 promise。永遠不丟例外：讀不到的原因在 FileResult 裡。
// 沒有憑證、來源不能讀設定時，兩個都是已經失敗的結果，不打任何請求。
export function readSettingsFiles(
  reader: ReadSource | undefined,
  variant?: string,
): { gates: Promise<FileResult>; factory: Promise<FileResult> } {
  if (!reader || !reader.readDefaultBranchFile) {
    const error = !reader ? "沒有憑證，讀不到" : "這個讀取來源讀不了設定";
    const failed: FileResult = { ok: false, error };
    return { gates: Promise.resolve(failed), factory: Promise.resolve(failed) };
  }
  return {
    gates: readOne(reader, ".factory/gates.json", variant),
    factory: readOne(reader, ".factory/factory.json", variant),
  };
}

export async function readSettings(reader: ReadSource | undefined, variant?: string): Promise<GateSettings> {
  const files = readSettingsFiles(reader, variant);
  const [gates, factory] = await Promise.all([files.gates, files.factory]);
  return interpretSettings(gates, factory);
}
