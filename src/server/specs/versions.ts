// 規格檔案的歷史版本。只讀：不寫任何東西，不新增憑證。
import { SPEC_VERSION_FILES, SPEC_VERSION_MAX, type SpecVersionsResponse } from "../../shared/model.ts";
import type { ReadSource } from "../source/types.ts";

export const isVersionFile = (f: string): boolean => (SPEC_VERSION_FILES as readonly string[]).includes(f);

const empty = (reason: string): SpecVersionsResponse => ({ versions: [], reason });

// 讀不到一律回空清單與原因，不丟例外。呼叫端要先過 isVersionFile 與 isValidFeature。
export async function loadSpecVersions(reader: ReadSource, feature: string, file: string): Promise<SpecVersionsResponse> {
  if (!reader.readSpecVersions) return empty("這個讀取來源沒有歷史版本");
  const path = `specs/${feature}/${file}`;
  try {
    const found = (await reader.listSpecFiles()).find((f) => f.path === path);
    if (!found) return empty(`找不到 ${path}`);
    const versions = await reader.readSpecVersions(path, found.ref);
    return { versions: versions.slice(-SPEC_VERSION_MAX) };
  } catch (e) {
    return empty(e instanceof Error ? e.message : String(e));
  }
}
