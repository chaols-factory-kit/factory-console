import type { MachinesResponse } from "../../shared/machines.ts";

// 預覽情境開關：網址的 seed-machines 只認小寫字母與連字號，其餘丟掉。做法照 version/api.ts。
export function machinesUrl(search: string): string {
  const raw = new URLSearchParams(search).get("seed-machines");
  return raw !== null && /^[a-z-]+$/.test(raw) ? `/api/machines?seed-machines=${raw}` : "/api/machines";
}

function isMachines(x: unknown): x is MachinesResponse {
  if (typeof x !== "object" || x === null) return false;
  const v = x as Record<string, unknown>;
  return Array.isArray(v["machines"]) && Array.isArray(v["tasks"]);
}

// 讀不到、讀不懂一律回 null。呼叫的人決定保留上一次的結果。
export async function fetchMachines(
  opts: { fetch?: typeof fetch; search?: string; signal?: AbortSignal } = {},
): Promise<MachinesResponse | null> {
  const doFetch = opts.fetch ?? fetch;
  const search = opts.search ?? globalThis.location?.search ?? "";
  try {
    const res = await doFetch(machinesUrl(search), opts.signal ? { signal: opts.signal } : undefined);
    if (!res.ok) return null;
    const body: unknown = await res.json();
    return isMachines(body) ? body : null;
  } catch {
    return null;
  }
}
