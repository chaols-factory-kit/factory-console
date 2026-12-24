import type { Task } from "../../../shared/model.ts";
import { pickSource } from "../../actions/decision.ts";
import { sourceText } from "../../detail/sourceText.ts";

// 字頭：「實作站停下 · 派工 12-24 04:29 貼上 · 等了 6 小時」。
// 每一段都有來源：站名來自 sourceText（固定站名），幾點來自提問那一則的 at，等了多久是 now 減 at。
const p2 = (n: number): string => String(n).padStart(2, "0");

export function waitedText(at: string, now: string): string | null {
  const from = Date.parse(at);
  const to = Date.parse(now);
  if (!Number.isFinite(from) || !Number.isFinite(to)) return null;
  const min = Math.max(0, Math.floor((to - from) / 60_000));
  if (min < 60) return `等了 ${min} 分鐘`;
  if (min < 60 * 48) return `等了 ${Math.floor(min / 60)} 小時`;
  return `等了 ${Math.floor(min / 60 / 24)} 天`;
}

export function decideHead(task: Task, now: string): string[] {
  const out: string[] = [];
  const from = sourceText(task);
  if (from !== null) out.push(from);
  const source = pickSource(task);
  if (source !== null) {
    const d = new Date(source.at);
    if (!Number.isNaN(d.getTime())) out.push(`派工 ${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())} 貼上`);
    const waited = waitedText(source.at, now);
    if (waited !== null) out.push(waited);
  }
  return out;
}
