import type { ScaffoldView } from "../../shared/scaffold-diff.ts";

// 預覽情境：頁面網址的 seed-scaffold 原樣帶給讀取與送出。server 只在 seed 模式才看，名字它自己認。
// seed-action 不用在這裡帶：sendAction 會帶。
export function scaffoldUrl(path: string, search: string): string {
  const v = new URLSearchParams(search).get("seed-scaffold");
  return v === null ? path : `${path}?seed-scaffold=${encodeURIComponent(v)}`;
}

function isView(x: unknown): x is ScaffoldView {
  if (typeof x !== "object" || x === null) return false;
  const r = x as Record<string, unknown>;
  if (r.ok === false) return typeof r.reason === "string";
  if (r.ok !== true) return false;
  return r.state === "latest" || Array.isArray(r.changes);
}

export type ScaffoldRead = { ok: true; view: ScaffoldView } | { ok: false; reason: string };

// HTTP 錯誤、連不上、讀不懂都回成失敗與原因，不當成已經是最新的。
export async function readScaffoldDiff(search: string, signal: AbortSignal): Promise<ScaffoldRead> {
  try {
    const res = await fetch(scaffoldUrl("/api/scaffold-diff", search), { signal });
    if (!res.ok) return { ok: false, reason: `HTTP ${res.status}` };
    const body: unknown = await res.json();
    return isView(body) ? { ok: true, view: body } : { ok: false, reason: "回應讀不懂" };
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : String(e) };
  }
}
