import type { DispatchStopped } from "../../shared/model.ts";
import type { PullInfo, TimelineEvent } from "../source/types.ts";
import type { StateEntry } from "./comments.ts";

// 派工停手留言的第一行。這是共用零件（dispatch.py）的字；它改字，這裡就認不得，退回舊行為。
export const HEADLINE = "派工：autopilot 沒有合併這一筆，等你。";
const REASON_PREFIX = "理由：";
const MAX_REASON = 80;

// design 6.1：從任務自己的時間線找最新的停手留言。只有任務上的留言，PR 的不在時間線裡。
export function findDispatchStopped(
  timeline: TimelineEvent[],
  chain: StateEntry[],
  account: string | null,
  pulls: PullInfo[] = [],
): DispatchStopped | null {
  if (account === null) return null;
  let latest: { at: string; body: string } | null = null;
  for (const e of timeline) {
    if (e.type !== "commented" || e.actor !== account) continue;
    if ((e.body.split("\n", 1)[0] ?? "").trimEnd() !== HEADLINE) continue;
    if (latest === null || Date.parse(e.at) > Date.parse(latest.at)) latest = { at: e.at, body: e.body };
  }
  if (latest === null) return null;
  const last = chain.at(-1);
  if (last && !(Date.parse(latest.at) > Date.parse(last.at))) return null;

  const stoppedAt = Date.parse(latest.at);
  let merged: { ms: number; at: string } | null = null;
  for (const p of pulls) {
    if (p.state !== "merged" || p.merged_at === undefined) continue;
    const ms = Date.parse(p.merged_at);
    if (Number.isNaN(ms) || !(ms > stoppedAt)) continue;
    if (merged === null || ms > merged.ms) merged = { ms, at: p.merged_at };
  }
  const tail = merged ? { merged_at: merged.at } : {};

  const line = latest.body.split("\n").find((l) => l.startsWith(REASON_PREFIX));
  const text = line === undefined ? "" : line.slice(REASON_PREFIX.length).trim();
  if (text === "") return { at: latest.at, reason: null, ...tail };
  const chars = [...text];
  return { at: latest.at, reason: chars.length > MAX_REASON ? `${chars.slice(0, MAX_REASON).join("")}…` : text, ...tail };
}
