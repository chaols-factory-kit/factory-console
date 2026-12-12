import type { Relations } from "../../shared/model.ts";
import type { RawRelations } from "../source/types.ts";

// 一筆任務讀取的結果：讀到原始關係，或讀失敗帶原文。
export type RawResult = { ok: true; raw: RawRelations } | { ok: false; reason: string };

const asc = (a: number, b: number) => a - b;

function empty(status: Relations["status"], reason?: string): Relations {
  return {
    status,
    parent: null,
    children: [],
    blocked_by: [],
    blocked_by_unlisted: [],
    blocks: [],
    mentioned_by: [],
    ...(reason === undefined ? {} : { reason }),
  };
}

// 純函式：只在清單的任務之間算。一筆失敗就是那一筆 unreadable，不由別筆補。
// opts.partial：清單只是全部任務的一部分，清單外的參照照樣算「有」（它們是同一個 repo 的 issue）。
export function relate(
  tasks: { number: number }[],
  results: Record<number, RawResult | undefined>,
  opts: { partial?: boolean } = {},
): Record<number, Relations> {
  const numbers = tasks.map((t) => t.number).sort(asc);
  const inList = new Set(numbers);
  const known = (n: number) => opts.partial === true || inList.has(n);
  const keep = (list: number[], self: number) =>
    [...new Set(list)].filter((n) => known(n) && n !== self).sort(asc);

  const out: Record<number, Relations> = {};
  for (const n of numbers) {
    const r = results[n];
    if (!r) {
      out[n] = empty("unreadable", "沒有讀取結果");
    } else if (!r.ok) {
      out[n] = empty("unreadable", r.reason);
    } else {
      out[n] = {
        status: "ok",
        parent: r.raw.parent !== undefined && known(r.raw.parent) && r.raw.parent !== n ? r.raw.parent : null,
        children: keep(r.raw.sub_issues, n),
        blocked_by: keep(r.raw.blocked_by, n),
        blocked_by_unlisted: [...new Set(r.raw.blocked_by)].filter((b) => !known(b) && b !== n).sort(asc),
        blocks: [],
        mentioned_by: keep(r.raw.mentioned_by, n),
      };
    }
  }

  // blocks：只用讀成功的任務的 blocked_by 反推，而且只補給讀成功的那一筆。
  for (const n of numbers) {
    const a = out[n];
    if (!a || a.status !== "ok") continue;
    for (const b of a.blocked_by) {
      const target = out[b];
      if (target && target.status === "ok") target.blocks.push(n);
    }
  }
  for (const n of numbers) out[n]?.blocks.sort(asc);

  // 兩筆之間已有拆分或先後（任一方向），就不再標提到。
  for (const n of numbers) {
    const a = out[n];
    if (!a || a.status !== "ok") continue;
    const linked = new Set<number>([...(a.parent === null ? [] : [a.parent]), ...a.children, ...a.blocked_by, ...a.blocks]);
    for (const [m, other] of Object.entries(out)) {
      if (other.status !== "ok") continue;
      if (other.parent === n || other.children.includes(n) || other.blocked_by.includes(n) || other.blocks.includes(n)) {
        linked.add(Number(m));
      }
    }
    a.mentioned_by = a.mentioned_by.filter((m) => !linked.has(m));
  }

  return out;
}
