import type { PullRequest } from "../../shared/model.ts";

export type PullQueue = NonNullable<PullRequest["queue"]>;

// 「合併中」後面那幾段。算不出或讀不到的那一段不寫。now 是對齊 server 的現在，不是瀏覽器的時間。
export function mergingSegments(queue: PullQueue, now: string): string[] {
  const out: string[] = [];
  if (queue.position > 0) out.push(`第 ${queue.position} 位`);
  const since = Date.parse(queue.enqueued_at ?? "");
  const at = Date.parse(now);
  if (!Number.isNaN(since) && !Number.isNaN(at)) {
    const minutes = Math.floor((at - since) / 60_000);
    out.push(minutes < 1 ? "已經不到 1 分鐘" : `已經 ${minutes} 分鐘`);
  }
  const t = queue.typical;
  if (t !== undefined) out.push(t.min === t.max ? `平常 ${t.min} 分鐘` : `平常 ${t.min} 到 ${t.max} 分鐘`);
  return out;
}
