import type { DispatchHalt, DispatchHaltResponse } from "../../shared/dispatch-halt.ts";

// 預覽情境開關：只有 seed 模式讀網址的 seed-halt，名稱只認小寫字母與連字號。帶了它才另帶 step。
export function dispatchHaltUrl(search: string, seed: boolean, step: number): string {
  const name = seed ? new URLSearchParams(search).get("seed-halt") : null;
  return name !== null && /^[a-z-]+$/.test(name) ? `/api/dispatch-halt?seed-halt=${name}&step=${step}` : "/api/dispatch-halt";
}

function isHalt(x: unknown): x is DispatchHalt | null {
  if (x === null) return true;
  if (typeof x !== "object") return false;
  const h = x as Record<string, unknown>;
  if (h["kind"] === "unreadable") return true;
  if (h["kind"] === "silent") return typeof h["last_at"] === "string";
  return (
    h["kind"] === "halted" &&
    typeof h["code"] === "string" &&
    typeof h["reason"] === "string" &&
    (h["since"] === null || typeof h["since"] === "string") &&
    Array.isArray(h["running"]) &&
    h["running"].every((n) => typeof n === "number")
  );
}

// 讀不到、讀不懂一律回 null。呼叫的人保留上一次的結果。
export async function fetchDispatchHalt(url: string, signal: AbortSignal): Promise<DispatchHaltResponse | null> {
  try {
    const res = await fetch(url, { signal });
    if (!res.ok) return null;
    const body = (await res.json()) as Partial<DispatchHaltResponse> | null;
    if (body === null || typeof body.now !== "string" || !isHalt(body.halt)) return null;
    return { now: body.now, halt: body.halt };
  } catch {
    return null;
  }
}
