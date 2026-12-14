// 從 listSpecFiles() 挑出 specs/<feature>/ui/<name>.html。不碰檔案系統。
// <name> 不含 "/"，所以 ui/ref/ 底下的檔不在清單裡。
import type { ReadSource } from "../source/types.ts";
import { isValidFeature } from "../specs/specs.ts";

export const PLAN_NAME = /^[A-Za-z0-9._-]+\.html$/;

export interface Plan {
  feature: string;
  name: string;
  content: string;
}

const PLAN_PATH = /^specs\/([^/]+)\/ui\/([^/]+)$/;

export function pickPlans(files: { path: string; content: string }[], feature?: string): Plan[] {
  const out = new Map<string, Plan>();
  for (const f of files) {
    const m = PLAN_PATH.exec(f.path);
    if (!m) continue;
    const [, feat, name] = m as unknown as [string, string, string];
    if (!isValidFeature(feat) || !PLAN_NAME.test(name)) continue;
    if (feature !== undefined && feat !== feature) continue;
    out.set(`${feat}/${name}`, { feature: feat, name, content: f.content });
  }
  return [...out.values()].sort((a, b) => (a.feature + a.name).localeCompare(b.feature + b.name));
}

// 讀一次 listSpecFiles。丟錯就讓它往上丟，由呼叫端決定怎麼回。
export async function listPlans(reader: ReadSource, feature?: string): Promise<Plan[]> {
  return pickPlans(await reader.listSpecFiles(), feature);
}
