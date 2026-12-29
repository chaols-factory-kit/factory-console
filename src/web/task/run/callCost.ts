import type { RunStep } from "../../../shared/run-record.ts";
import { formatTokens } from "../../../shared/run-text.ts";

// 動作那一列的時間、費用字，以及慢與貴的判斷。純函式，不讀任何東西。
// 讀不到的格一律回空字串，呼叫端不畫那一格，不猜。

// 慢與貴的門檻。要調只改這兩處。
export const SLOW_MS = 60_000;
export const COSTLY_USD = 0.06;

function finite(n: number | null): n is number {
  return n !== null && Number.isFinite(n);
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

// 本機時區 HH:MM:SS。
export function formatClock(ms: number | null): string {
  if (!finite(ms)) return "";
  const d = new Date(ms);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export function formatDuration(ms: number | null, pending: boolean): string {
  if (pending) return "進行中";
  if (!finite(ms)) return "";
  if (ms < 1000) return "<1s";
  const total = Math.round(ms / 1000);
  if (total < 60) return `${total}s`;
  return `${Math.floor(total / 60)}m${total % 60}s`;
}

function cents(usd: number): number {
  return Math.round(usd * 100);
}

export function formatCostShort(usd: number | null): string {
  if (!finite(usd)) return "";
  const c = cents(usd);
  if (c <= 0) return "<$0.01";
  return `~$${(c / 100).toFixed(2)}`;
}

export function isSlow(ms: number | null): boolean {
  return finite(ms) && ms >= SLOW_MS;
}

// 四捨五入到分之後再比，所以 $0.055 算貴、$0.054 不算。
export function isCostly(usd: number | null): boolean {
  return finite(usd) && cents(usd) >= cents(COSTLY_USD);
}

// 攤平後每個動作的費用：一個 step 的費用只放在它的第一個動作。
export function rowCosts(steps: RunStep[]): (number | null)[] {
  const out: (number | null)[] = [];
  for (const s of steps) {
    s.calls.forEach((_, i) => {
      out.push(i === 0 ? s.cost_usd : null);
    });
  }
  return out;
}

export function tokenLine(step: RunStep, callsInStep: number): string | null {
  const t = step.tokens;
  if (t === null) return null;
  const read = t.input + t.cache_creation;
  const write = t.output;
  const parts = [`token +${formatTokens(read + write)}（讀 ${formatTokens(read)}、寫 ${formatTokens(write)}）`];
  const cost = formatCostShort(step.cost_usd);
  if (cost !== "") parts.push(cost);
  if (callsInStep > 1) parts.push(`${callsInStep} 個動作合計`);
  return parts.join(" · ");
}

// 把標題是「工廠回饋」的那一節分出來：從該標題行到下一個同級或更高的標題、或文末。
// body 是拿掉之後的全文；feedback 是被拿掉的那幾節（不含標題），沒有是空字串。
export function feedbackParts(summary: string): { body: string; feedback: string } {
  const lines = summary.split("\n");
  const out: string[] = [];
  const taken: string[] = [];
  let skipLevel: number | null = null;
  for (const line of lines) {
    const m = /^(#{1,6})\s+(.*?)\s*$/.exec(line);
    if (m !== null) {
      const level = m[1]?.length ?? 0;
      if (skipLevel !== null && level <= skipLevel) skipLevel = null;
      if (skipLevel === null && m[2] === "工廠回饋") {
        skipLevel = level;
        continue;
      }
    }
    (skipLevel === null ? out : taken).push(line);
  }
  if (out.length === lines.length) return { body: summary, feedback: "" };
  return { body: out.join("\n").replace(/\s+$/, ""), feedback: taken.join("\n").trim() };
}

// 去掉「工廠回饋」那一節之後的全文。
export function splitFeedback(summary: string): string {
  return feedbackParts(summary).body;
}
