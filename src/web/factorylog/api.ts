import type { FactoryLogResponse } from "../../shared/factory-log.ts";

// 預覽情境：頁面網址的 seed-factory-log 只放行兩個值，原樣帶給路由。server 只在 seed 模式才看。
export function factoryLogUrl(search: string): string {
  const v = new URLSearchParams(search).get("seed-factory-log");
  return v === "empty" || v === "missing" ? `/api/factory-log?seed-factory-log=${v}` : "/api/factory-log";
}

function isResponse(x: unknown): x is FactoryLogResponse {
  if (typeof x !== "object" || x === null) return false;
  const r = x as Record<string, unknown>;
  return (r.ok === true && Array.isArray(r.entries)) || (r.ok === false && typeof r.reason === "string");
}

// 讀一次帳本。HTTP 錯誤、連不上、讀不懂都回成「讀不到」與原因，不當成空的。
export async function readFactoryLog(search: string): Promise<FactoryLogResponse> {
  try {
    const res = await fetch(factoryLogUrl(search));
    if (!res.ok) return { ok: false, reason: `HTTP ${res.status}` };
    const body: unknown = await res.json();
    return isResponse(body) ? body : { ok: false, reason: "回應讀不懂" };
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : String(e) };
  }
}
