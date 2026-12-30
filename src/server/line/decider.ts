import { screenName } from "../../shared/check-note.ts";
import type { Decision, DecisionStation, DecisionWho, Station } from "../../shared/model.ts";
import { contentFirstLine, type RawComment, type StateEntry } from "./comments.ts";
import { HEADLINE } from "./stopped.ts";
import type { DispatchTable } from "./table.ts";

// 每一站最多留幾筆。
export const DECISIONS_PER_STATION = 20;

// 決定留言與核准留言相差多久以內算同一次（specs/right-column-2/design.md B1）。
const MERGE_WINDOW_MS = 10 * 60 * 1000;

type Gate = NonNullable<Decision["gate"]>;
type Action = NonNullable<Decision["action"]>;

// 看留言內容判誰決定的，不看帳號（R6.4）。判不出來一律 unknown，不猜。
// 只認三種開頭（比內容第一行，跳過站名註記），其他都不算決定：
//   decision：「## 決定：」「## 廠主決定：」。
//   approval：approve-spec.sh 寫的「代設核准」「預先核准」「核准（依關卡設定）」。
//   dispatch：派工寫的「派工：autopilot …」。停手那一則是在請廠主決定，不算。
const DECISION_HEAD = /^## (廠主)?決定：/;
const APPROVAL_HEADS = ["**代設核准：", "**預先核准**", "**核准（依關卡設定）："];
const BY_SETTING_HEADS = ["**預先核准**（依關卡設定）", "**核准（依關卡設定）："];
const DISPATCH_HEAD = "派工：autopilot ";

const PROXY_WORDS = /依授權選的|依授權代為決定/;
const SIGNED_QUOTE = /^\s*>\s*(——|—|--)\s*廠主/m;

// 「設計稿」是畫面，不是設計那一道。
const GATE_WORDS: [Gate, RegExp][] = [
  ["requirements", /需求|requirements/],
  ["design", /設計(?!稿)|design/],
  ["tasks", /拆任務|拆單|tasks/],
];
// 動詞與道的名字連在一起（「核准需求」「退回設計」）才一看就知道是規格的那一道。
const GATE_NAMES = "(?:需求與畫面|需求|技術設計|設計(?!稿)|拆任務|拆單|requirements|design|tasks)";
const SPEC_TITLE = new RegExp(`(?:核准|退回)${GATE_NAMES}|${GATE_NAMES}(?:核准|退回)`);
// 整句只是重複動作：後面最多接一個道的名字。
const REPEATS_ACTION = /^(核准合併|核准|合併|退回)(需求與畫面|需求|技術設計|設計|拆任務|拆單|requirements|design|tasks)?。?$/;

const STATION_KEY: Partial<Record<Station, DecisionStation>> = {
  分辨: "triage",
  規格: "spec",
  實作: "implement",
  審查: "review",
  驗證: "verify",
  上線: "ship",
};

const plain = (s: string): string => s.replace(/[`*]/g, "").trim();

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

// 內文：第一行（與站名註記）之後。開頭是粗體的話取那一段，去掉句尾句號。
function boldLead(body: string): string {
  const lines = body.split(/\r?\n/);
  const head = lines.findIndex((l) => l === contentFirstLine(body));
  const next = lines.slice(head + 1).find((l) => l.trim() !== "");
  const m = /^\*\*(.+?)\*\*/.exec(next?.trim() ?? "");
  return m ? plain(m[1]!).replace(/。$/, "") : "";
}

// 沒有關鍵字的決定：留言那一刻之前，最後一個屬於某一站的狀態標籤。停靠點不算。
function stationAt(at: string, states: StateEntry[], table: DispatchTable): DecisionStation {
  const t = Date.parse(at);
  let station: DecisionStation = "triage";
  for (const s of [...states].sort((a, b) => Date.parse(a.at) - Date.parse(b.at))) {
    if (Date.parse(s.at) > t) break;
    const node = table.nodeOf(s.label);
    if (node.kind === "station") station = STATION_KEY[node.station] ?? station;
  }
  return station;
}

const gateOf = (text: string): Gate | undefined => GATE_WORDS.find(([, re]) => re.test(text))?.[0];
const squeeze = (title: string): string => title.replace(/[「」\s]/g, "");

// 從標題看得出是哪一站。看不出來回 null，照留言當下停在哪一站算。
function placeOf(title: string): { station: DecisionStation; gate?: Gate } | null {
  // 合併與證據先算：「核准合併，需求都做到了」是驗證站。
  if (/合併|證據/.test(title)) return { station: "verify" };
  const spec = SPEC_TITLE.exec(squeeze(title))?.[0];
  if (spec !== undefined) return { station: "spec", gate: gateOf(spec)! };
  // 舊標題先換成現在的名稱再比，兩種寫法都認。
  if (screenName(title).includes("程式檢查結果")) return { station: "review" };
  return null;
}

function approvalWho(body: string, first: string): DecisionWho {
  if (BY_SETTING_HEADS.some((h) => first.startsWith(h))) return "auto";
  const source = /^\|\s*出處\s*\|(.*)\|\s*$/m.exec(body)?.[1] ?? "";
  // 出處是工廠設定（autopilot、gates）：照設定自動過的，不是廠主當下核准。
  if (/factory\.json 的 dispatch\.(autopilot|gates)/.test(source)) return "auto";
  if (PROXY_WORDS.test(source)) return "proxy";
  return quoteOf(body) === undefined ? "unknown" : "owner";
}

function decisionWho(body: string, first: string): DecisionWho {
  const own = body
    .split(/\r?\n/)
    .filter((l) => !/^\s*>/.test(l))
    .join("\n");
  if (PROXY_WORDS.test(own)) return "proxy";
  if (first.startsWith("## 廠主決定：")) return "owner";
  return SIGNED_QUOTE.test(body) ? "owner" : "unknown";
}

interface Item {
  kind: "decision" | "approval" | "dispatch";
  decision: Decision;
  comments: RawComment[];
}

function itemOf(c: RawComment, states: StateEntry[], table: DispatchTable): Item | null {
  const first = contentFirstLine(c.body).trim();
  const kind = DECISION_HEAD.test(first)
    ? "decision"
    : APPROVAL_HEADS.some((h) => first.startsWith(h))
      ? "approval"
      : first.startsWith(DISPATCH_HEAD) && first !== HEADLINE
        ? "dispatch"
        : null;
  if (kind === null) return null;

  // 「決定：」後面那一句。派工那一種是「派工：autopilot 」後面的字。
  const title = kind === "decision" ? plain(first.replace(DECISION_HEAD, "")) : "";
  const dispatched = kind === "dispatch" ? plain(first.slice(DISPATCH_HEAD.length)) : "";

  let station: DecisionStation;
  let gate: Gate | undefined;
  let who: DecisionWho;
  if (kind === "approval") {
    station = "spec";
    gate = (["requirements", "design", "tasks"] as const).find((s) => first.includes(`\`${s}\``));
    who = approvalWho(c.body, first);
  } else if (kind === "dispatch") {
    // 合併的是驗證關卡那一格。
    station = "verify";
    who = "auto";
  } else {
    const place = placeOf(title);
    station = place?.station ?? stationAt(c.at, states, table);
    // 停在規格而標題講得到某一道（「退回，需求少一條」）：那一道。
    gate = place !== null ? place.gate : station === "spec" && /核准|退回/.test(title) ? gateOf(title) : undefined;
    who = decisionWho(c.body, first);
  }

  let action: Action = "決定";
  if (!(title + dispatched).includes("退回")) {
    if (station === "spec" && (title.includes("核准") || kind === "approval")) action = "核准";
    else if (station === "verify" && (/^(核准)?合併/.test(squeeze(title)) || kind === "dispatch")) action = "合併";
  }

  const headline = title !== "" && !REPEATS_ACTION.test(squeeze(title));
  const result = headline ? title : boldLead(c.body) || dispatched;
  const quote = quoteOf(c.body);

  return {
    kind,
    comments: [c],
    decision: {
      station,
      at: c.at,
      what: plain(first),
      result,
      who,
      action,
      ...(headline ? { headline: true as const } : {}),
      ...(gate !== undefined ? { gate } : {}),
      ...(quote !== undefined ? { quote } : {}),
    },
  };
}

// 同一道的決定留言與核准留言併成一筆。退回、自動核准、超過 10 分鐘不併；一則只併一次，挑時間最近的。
function mergePairs(items: Item[]): Item[] {
  const pairs: { d: Item; a: Item; gap: number }[] = [];
  for (const d of items) {
    if (d.kind !== "decision" || d.decision.gate === undefined || d.decision.action !== "核准") continue;
    for (const a of items) {
      if (a.kind !== "approval" || a.decision.gate !== d.decision.gate || a.decision.who === "auto") continue;
      const gap = Math.abs(Date.parse(a.decision.at) - Date.parse(d.decision.at));
      if (gap <= MERGE_WINDOW_MS) pairs.push({ d, a, gap });
    }
  }
  pairs.sort((x, y) => x.gap - y.gap);

  const used = new Set<Item>();
  const merged = new Map<Item, Item>();
  for (const { d, a } of pairs) {
    if (used.has(d) || used.has(a)) continue;
    used.add(d).add(a);
    const either = [d.decision.who, a.decision.who];
    const at = Date.parse(a.decision.at) < Date.parse(d.decision.at) ? a.decision.at : d.decision.at;
    const { quote: _own, ...rest } = d.decision;
    merged.set(d, {
      kind: d.kind,
      comments: [...d.comments, ...a.comments],
      decision: {
        ...rest,
        at,
        who: either.includes("proxy") ? "proxy" : either.includes("owner") ? "owner" : "unknown",
        ...(a.decision.quote !== undefined ? { quote: a.decision.quote } : {}),
      },
    });
  }
  return items.flatMap((i) => (merged.has(i) ? [merged.get(i)!] : used.has(i) ? [] : [i]));
}

// 判出決定，並記下每一筆併了哪幾則留言（決定留言排最前面）。歷史合成用它。
export function groupDecisions(comments: RawComment[], states: StateEntry[], table: DispatchTable): { decision: Decision; comments: RawComment[] }[] {
  const items = comments.flatMap((c) => itemOf(c, states, table) ?? []);
  return mergePairs(items)
    .map(({ decision, comments: own }) => ({ decision, comments: own }))
    .sort((a, b) => Date.parse(a.decision.at) - Date.parse(b.decision.at));
}

// 只要決定。任務組裝用它。
export function deriveDecisions(comments: RawComment[], states: StateEntry[], table: DispatchTable): Decision[] {
  const out = groupDecisions(comments, states, table).map((g) => g.decision);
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
