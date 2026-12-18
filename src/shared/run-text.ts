import type { StepTokens } from "./run-record.ts";

// 一輪的數字怎麼寫成字。右欄與中間共用，口徑才對得上。缺值回「沒有」，不是 0。

const NONE = "沒有";

// 四個欄位都加，跟 TraceRound.tokens（llm.token_count.total）同口徑。
export function tokenTotal(t: StepTokens): number {
  return t.input + t.output + t.cache_read + t.cache_creation;
}

// 永遠帶「約」：每一步的費用是整輪總額照比例攤的。
export function formatCost(usd: number | null): string {
  if (usd === null || !Number.isFinite(usd)) return NONE;
  return `約 $${(usd < 0.01 ? 0 : usd).toFixed(2)}`;
}

export function formatTokens(n: number | null): string {
  if (n === null || !Number.isFinite(n)) return NONE;
  return Math.round(n).toLocaleString("en-US");
}

export function formatSpan(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms) || ms < 0) return NONE;
  const total = Math.round(ms / 1000);
  return `${Math.floor(total / 60)} 分 ${total % 60} 秒`;
}
