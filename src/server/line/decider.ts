import type { Decision, DecisionStation, DecisionWho } from "../../shared/model.ts";
import { contentFirstLine as firstLine, type RawComment } from "./comments.ts";

// 每一站最多留幾筆。
export const DECISIONS_PER_STATION = 20;

const SPEC_STAGES = ["requirements", "design", "tasks"] as const;

// 看留言內容判誰決定的，不看帳號（R6.4）。判不出來一律 unknown，不猜。
//   owner：approve-spec.sh 寫的核准留言。第一行「代設核准」或「預先核准」，而且帶「廠主原話：」與引文。
//   auto ：派工逐字寫的留言：「核准（依關卡設定）」「預先核准（依關卡設定）」「派工：autopilot …」。
// 只有長得像決定的留言才進來（第一行含「核准」或以「派工：autopilot」開頭）。

function isQuoted(body: string): boolean {
  const lines = body.split(/\r?\n/);
  const i = lines.findIndex((l) => l.trim() === "廠主原話：");
  if (i < 0) return false;
  // 原話底下要有至少一行非空的引文（> 開頭）。
  return lines.slice(i + 1).some((l) => /^>\s*\S/.test(l));
}

// 「廠主原話：」下的引文：去掉開頭的 >，去掉最後的「—— 廠主，…」署名行。沒有原話回 undefined。
function quoteOf(body: string): string | undefined {
  const lines = body.split(/\r?\n/);
  const i = lines.findIndex((l) => l.trim() === "廠主原話：");
  if (i < 0) return undefined;
  const quoted: string[] = [];
  for (const l of lines.slice(i + 1)) {
    if (/^>/.test(l)) quoted.push(l.replace(/^>\s?/, ""));
    else if (quoted.length > 0) break;
    else if (l.trim() !== "") break;
  }
  while (quoted.length > 0 && /^\s*(——|—|--)\s*廠主/.test(quoted[quoted.length - 1]!)) quoted.pop();
  const text = quoted.join("\n").trim();
  return text === "" ? undefined : text;
}

type Classified = { station: DecisionStation; who: DecisionWho; result: string };

function classify(body: string): Classified | null {
  const first = firstLine(body).trim();
  if (first.startsWith("派工：autopilot ")) {
    // 合併的是驗證關卡那一格。
    return { station: "verify", who: "auto", result: first.replace(/[`*]/g, "") };
  }
  if (!first.includes("核准")) return null;
  // 工人來請廠主核准或退回，是在問，不是決定。
  if (first.includes("請核准") || first.includes("核准或退回")) return null;
  const stage = SPEC_STAGES.find((s) => first.includes(`\`${s}\``));
  const station: DecisionStation = "spec";
  const result = first.replace(/[`*]/g, "");
  const bySetting = first.includes("（依關卡設定）");
  const proxy = first.startsWith("**代設核准：") || first.startsWith("**預先核准**：");
  if (bySetting && (first.startsWith("**核准（依關卡設定）：") || first.startsWith("**預先核准**（依關卡設定）"))) {
    return { station, who: "auto", result };
  }
  if (proxy && !bySetting && isQuoted(body) && (stage !== undefined || first.startsWith("**預先核准**"))) {
    // 出處是工廠設定（autopilot、gates）：照設定自動過的，不是廠主當下核准。
    if (/\|\s*出處\s*\|\s*factory\.json 的 dispatch\.(autopilot|gates)/.test(body)) {
      return { station, who: "auto", result };
    }
    return { station, who: "owner", result };
  }
  return { station, who: "unknown", result };
}

export function deriveDecisions(comments: RawComment[]): Decision[] {
  const out: Decision[] = [];
  for (const c of comments) {
    const hit = classify(c.body);
    if (!hit) continue;
    const gate = hit.station === "spec" ? SPEC_STAGES.find((s) => firstLine(c.body).includes(`\`${s}\``)) : undefined;
    const quote = quoteOf(c.body);
    out.push({
      station: hit.station,
      at: c.at,
      what: firstLine(c.body).replace(/[`*]/g, "").trim(),
      result: hit.result,
      who: hit.who,
      ...(gate !== undefined ? { gate } : {}),
      ...(quote !== undefined ? { quote } : {}),
    });
  }
  out.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  // 每站只留最近 20 筆。
  const count = new Map<DecisionStation, number>();
  const keep: Decision[] = [];
  for (const d of [...out].reverse()) {
    const n = (count.get(d.station) ?? 0) + 1;
    count.set(d.station, n);
    if (n <= DECISIONS_PER_STATION) keep.push(d);
  }
  return keep.reverse();
}
