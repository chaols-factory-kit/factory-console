import type { RunAt } from "./run-position.ts";

// 「外迴圈」的畫面資料。規則見 specs/outer-loop-page/design.md 第 6、7 節。
// 全部是純函式：伺服器的外迴圈路由與任務清單共用，兩邊判「要不要決定」才不會不一樣。
// 狀態檔由派工寫（.factory/dispatch.py「外迴圈的六站」），這裡只讀。欄位缺了或型別不對，那一格是 null 或空的。

export const OUTER_LABEL = "fac-outer";

// 外迴圈任務只有等廠主做事時才進任務清單的各種畫面（產線圖、歷史、更新日誌、完成清單、關係圖、快照）。
export const listable = (task: { outer?: unknown; place?: { state: string } | null }): boolean =>
  task.outer === undefined || task.place?.state === "waiting";

export const OUTER_STATIONS = ["找問題", "查原因", "分層級", "開任務", "決定", "進行"] as const;
export type OuterStation = (typeof OUTER_STATIONS)[number];

// check：改好了、派工在比對內容。blocked：改的工人停下來了，只等廠主選「都不改」。
const STAGES = ["find", "decide", "apply", "check", "different", "blocked", "merging", "done", "nothing", "dropped", "failed"] as const;
export type OuterStage = (typeof STAGES)[number];

export type OuterPhase =
  | "never"
  | "waiting"
  | "finding"
  | "deciding"
  // stage 是 apply（正在改）或 check（改好了、正在比對）。
  | "applying"
  | "different"
  | "blocked"
  | "merging"
  | "done"
  | "nothing"
  | "failed"
  | "closed";

const KINDS = ["error", "slow", "tokens"] as const;
const LEVELS = ["factory", "scaffold", "unsure"] as const;
const DECISIONS = ["approved", "declined", "returned"] as const;
export type OuterDecision = (typeof DECISIONS)[number];

// 決定與選擇的標籤。順序照派工：兩個都貼上時，排前面的算。
const DECISION_WORDS = [
  ["approve", "approved"],
  ["decline", "declined"],
  ["return", "returned"],
] as const;
export type OuterDecisionWord = (typeof DECISION_WORDS)[number][0];
export const OUTER_DECISION_WORDS: readonly OuterDecisionWord[] = DECISION_WORDS.map(([word]) => word);
// 整次一起選的三個。
export const OUTER_CHOICES = ["keep-approved", "keep-all", "drop"] as const;
export type OuterChoice = (typeof OUTER_CHOICES)[number];
// 內容不一樣時一個建議選一個：keep 照改的留下，drop 這一個不改。
const PICKS = ["keep", "drop"] as const;
export type OuterPick = (typeof PICKS)[number];
export type OuterPickChoice = `${OuterPick}-${1 | 2}`;
// 鍵是建議編號（從 1 算），跟狀態檔一樣。
export type OuterPicks = Record<string, OuterPick>;
export const OUTER_PICK_CHOICE = /^(keep|drop)-([12])$/;

// 標籤名稱照派工（.factory/dispatch.py 的 DECIDE_RE、OUTER_CHOICES、CHOICE_RE）。決定的標籤帶建議的版本，版本對不上派工不認。
export const outerDecisionLabel = (word: OuterDecisionWord, k: number, version: string): string => `fac-outer-${word}-${k}-${version}`;
export const outerChoiceLabel = (choice: OuterChoice | OuterPickChoice): string => `fac-outer-${choice}`;
// 控制台送得出去的就是決定與選擇。
export const OUTER_ACTION_LABEL = /^fac-outer-(?:(?:approve|decline|return)-[12]-[0-9a-f]{8}|(?:keep|drop)-[12]|keep-approved|keep-all|drop)$/;

export interface OuterSource {
  task: number | null;
  run: string | null;
  action: string | null;
  quote: string | null;
}

export interface OuterProblem {
  title: string | null;
  station: string | null;
  kind: (typeof KINDS)[number] | null;
  count: number | null;
  investigate: boolean | null;
  sources: OuterSource[];
  cause: string | null;
  level: (typeof LEVELS)[number] | null;
}

export interface OuterSuggestion {
  title: string | null;
  files: string[];
  before: string | null;
  after: string | null;
  // find.problems 的第幾個，從 0 算。
  problem: number | null;
  unsure_scaffold: boolean;
  version: string | null;
  decision: OuterDecision | null;
  // 不改會怎樣。
  if_not: string | null;
  // 改的跟這一個建議一不一樣、為什麼。比對過才有。
  check: { same: boolean | null; why: string | null } | null;
}

export interface OuterApply {
  step: string | null;
  branch: string | null;
  head: string | null;
  files: string[];
  extra: string[];
  // blocked 時改的工人寫的停下來原因。
  asked: string | null;
  // 改的工人沒有在帳本記一列。
  no_ledger: boolean;
  // PR 編號。合併之後那幾步才找，由伺服器填；這裡一律 null。
  pull: number | null;
}

export interface OuterState {
  issue: number;
  stage: OuterStage;
  since: string | null;
  next_due: string | null;
  started: string | null;
  ended: string | null;
  // 正在重寫第幾個建議（從 1 算）。
  rewrite: number | null;
  stopped_at: string | null;
  reason: string | null;
  find: { since: string | null; problems: OuterProblem[] } | null;
  suggestions: OuterSuggestion[];
  apply: OuterApply | null;
  // 內容跟核准的不一樣的是哪幾個建議（從 1 算）。只有多出檔案或沒有記帳時是空的。
  different: number[];
  // 一個一個選、已經選過的。畫面資料裡併上任務上貼了、派工還沒處理的。
  picks: OuterPicks;
  // 廠主選了「都留下」：多改的檔案留著。
  keep_extra: boolean;
}

export interface OuterView extends Omit<OuterState, "issue" | "stage"> {
  phase: OuterPhase;
  issue: number | null;
  stage: OuterStage | null;
  // 停在哪一站。never、waiting、done 沒有。finding 時前三站一起進行中，這一格是第一站。
  station: OuterStation | null;
  // 走到過、點得開的站。
  reached: OuterStation[];
  // 還有幾個建議等廠主決定。
  count: number;
  // different 與 blocked 時廠主已經貼上的整次選擇。blocked 只有 drop 算數。
  choice: OuterChoice | null;
  last_started: string | null;
  can_start: boolean;
  // 開著的那一筆任務什麼時候開的。任務關了就沒有。
  opened_at: string | null;
}

export type OuterLoopResponse = { ok: true; view: OuterView } | { ok: false; reason: string };

// 頁首 icon 要的那幾個字。規則見 specs/outer-loop-entry/design.md 第 6 節 A。
export type OuterTone = "queue" | "station" | "wait" | "error";
export interface OuterBadge {
  tone: OuterTone;
  // 角標：數字、"!" 或沒有。
  mark: string | null;
  // 說明字，含「外迴圈：」開頭。
  text: string;
}
// ok: false 是讀不到。ran 是跑過沒有；badge 是 null 就是不畫 icon。
export type OuterStatus = { ok: true; ran: boolean; badge: OuterBadge | null } | { ok: false };

const badge = (tone: OuterTone, text: string, mark: string | null = null): OuterBadge => ({ tone, mark, text: `外迴圈：${text}` });
const WORKING = "都決定完了，工人正在改";

function badgeOf(view: OuterView): OuterBadge | null {
  switch (view.phase) {
    case "never":
    case "done":
    case "nothing":
    case "closed":
      return null;
    case "waiting":
      return badge("queue", "已經送出，等派工");
    case "finding":
      return badge("station", "正在找問題、查原因、分層級");
    case "deciding":
      return view.count > 0 ? badge("wait", `還有 ${view.count} 個建議等你決定`, String(view.count)) : badge("station", WORKING);
    case "applying":
    case "merging":
      return badge("station", WORKING);
    case "different":
    case "blocked": {
      // 「選完了」跟 outerWaiting 同一個判法。
      const picked = view.phase === "different" && view.different.length > 0 && view.different.every((k) => view.picks[k] !== undefined);
      if (view.choice !== null || picked) return badge("station", "已經送出你的選擇，等派工");
      return badge("wait", view.phase === "different" ? "工人改的跟建議不一樣，等你看" : "工人停下來了，等你看", "!");
    }
    case "failed":
      // station 對過六站的名單；狀態檔的 stopped_at 不直接放進回應。
      return badge("error", `停在「${view.station ?? "—"}」`, "!");
  }
}

export function outerStatus(view: OuterView): OuterStatus {
  return { ok: true, ran: view.phase !== "never", badge: badgeOf(view) };
}

// GET /api/outer-loop/sources?issue=&problem=&from=&take=：一個問題的來源，點開才查。
export interface ResolvedSource {
  task: number | null;
  // 「驗證站」。找得到那一輪照它的，找不到照問題寫的。
  station: string | null;
  // 那一輪開始的時間。
  at: string | null;
  kind: OuterProblem["kind"];
  // 動作的種類，例如「Bash .factory/preview.sh up」。
  action: string | null;
  quote: string | null;
  // null 是紀錄已經不在。
  link: RunAt | null;
  // 只有太久與太花 token 的。
  numbers: {
    duration_ms: number | null;
    typical_duration_ms: number | null;
    tokens: number | null;
    typical_tokens: number | null;
  } | null;
}

export type OuterSourcesResponse = { ok: true; sources: ResolvedSource[] } | { ok: false; reason: string };

export interface OuterTaskRef {
  number: number;
  labels: readonly string[];
  created_at: string;
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const obj = (v: unknown): Obj => (isObj(v) ? v : {});
const list = (v: unknown): readonly unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string | null => (typeof v === "string" ? v : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const strings = (v: unknown): string[] => list(v).filter((x): x is string => typeof x === "string");
const oneOf = <T extends string>(all: readonly T[], v: unknown): T | null => all.find((x) => x === v) ?? null;

// 清單裡壞掉的那一項照樣佔一格：problem 與建議的編號照位置指。
function problemOf(raw: unknown): OuterProblem {
  const p = obj(raw);
  return {
    title: str(p.title),
    station: str(p.station),
    kind: oneOf(KINDS, p.kind),
    count: num(p.count),
    investigate: typeof p.investigate === "boolean" ? p.investigate : null,
    sources: list(p.sources).map((s) => {
      const x = obj(s);
      return { task: num(x.task), run: str(x.run), action: str(x.action), quote: str(x.quote) };
    }),
    cause: str(p.cause),
    level: oneOf(LEVELS, p.level),
  };
}

const isSuggestionNo = (v: unknown): v is 1 | 2 => v === 1 || v === 2;

function picksOf(raw: unknown): OuterPicks {
  const picks: OuterPicks = {};
  for (const [k, v] of Object.entries(obj(raw))) {
    const pick = oneOf(PICKS, v);
    if (pick && isSuggestionNo(Number(k))) picks[k] = pick;
  }
  return picks;
}

function suggestionOf(raw: unknown): OuterSuggestion {
  const s = obj(raw);
  const check = isObj(s.check) ? s.check : null;
  return {
    if_not: str(s.if_not),
    check: check && { same: typeof check.same === "boolean" ? check.same : null, why: str(check.why) },
    title: str(s.title),
    files: strings(s.files),
    before: str(s.before),
    after: str(s.after),
    problem: num(s.problem),
    unsure_scaffold: s.unsure_scaffold === true,
    version: str(s.version),
    decision: oneOf(DECISIONS, s.decision),
  };
}

// 不是物件、stage 認不得回 null。issue 用檔名的編號。
export function parseOuterState(issue: number, raw: unknown): OuterState | null {
  if (!isObj(raw)) return null;
  const stage = oneOf(STAGES, raw.stage);
  if (stage === null) return null;
  const find = isObj(raw.find) ? raw.find : null;
  const apply = isObj(raw.apply) ? raw.apply : null;
  return {
    issue,
    stage,
    since: str(raw.since),
    next_due: str(raw.next_due),
    started: str(raw.started),
    ended: str(raw.ended),
    rewrite: num(raw.rewrite),
    stopped_at: str(raw.stopped_at),
    reason: str(raw.reason),
    find: find && { since: str(find.since), problems: list(find.problems).map(problemOf) },
    suggestions: list(raw.suggestions).map(suggestionOf),
    apply: apply && {
      step: str(apply.step),
      branch: str(apply.branch),
      head: str(apply.head),
      files: strings(apply.files),
      extra: strings(apply.extra),
      asked: str(apply.asked),
      no_ledger: apply.no_ledger === true,
      pull: null,
    },
    different: list(raw.different).filter(isSuggestionNo),
    picks: picksOf(raw.picks),
    keep_extra: raw.keep_extra === true,
  };
}

// 任務開著時這一份狀態算哪一個 phase。任務關了的另外判。
function openPhase(state: OuterState): OuterPhase {
  switch (state.stage) {
    case "find":
      return state.rewrite === null ? "finding" : "deciding";
    case "decide":
      return "deciding";
    case "apply":
    case "check":
      return "applying";
    case "dropped":
      return "done";
    default:
      return state.stage;
  }
}

// 派工不改是整個檔案一起還原，而且改它的建議全部選了不改才還原。另一個核准的建議改到同一個檔案時，
// 單獨一個「這一個不改」拆不開。回那一個的編號，沒有是 null。k 從 1 算。
export function outerSharedWith(suggestions: readonly Pick<OuterSuggestion, "files" | "decision">[], k: number): number | null {
  const mine = suggestions[k - 1]?.files ?? [];
  const i = suggestions.findIndex((s, i) => i + 1 !== k && s.decision === "approved" && s.files.some((f) => mine.includes(f)));
  return i === -1 ? null : i + 1;
}
export const outerSharedReason = (other: number): string => `建議 ${other} 也改了這個檔案，拆不開。要不改，請選「都不改」`;

// 任務上貼了、派工還沒處理的那個決定。k 從 1 算。只認現在這一版的標籤。
export function outerLabelDecision(labels: readonly string[], k: number, version: string | null): OuterDecision | null {
  if (version === null) return null;
  return DECISION_WORDS.find(([word]) => labels.includes(outerDecisionLabel(word, k, version)))?.[1] ?? null;
}

export const outerLabelChoice = (labels: readonly string[]): OuterChoice | null =>
  OUTER_CHOICES.find((c) => labels.includes(outerChoiceLabel(c))) ?? null;

// 任務上一個一個選的標籤。同一個建議兩個都貼上時，後面的算（跟派工一樣）。
export function outerLabelPicks(labels: readonly string[]): OuterPicks {
  const picks: OuterPicks = {};
  for (const label of labels) {
    const m = /^fac-outer-(.+)$/.exec(label)?.[1]?.match(OUTER_PICK_CHOICE);
    if (m) picks[m[2]!] = m[1] as OuterPick;
  }
  return picks;
}

// 選過的：派工記在狀態檔的，加上任務上貼了還沒處理的。只有內容不一樣的那幾個算。
function pickedOf(state: OuterState, labels: readonly string[]): OuterPicks {
  const sent = Object.entries(outerLabelPicks(labels)).filter(([k]) => state.different.includes(Number(k)));
  return { ...state.picks, ...Object.fromEntries(sent) };
}

// 要不要廠主決定。給開著的那一筆任務用；沒有狀態檔給 null。
export function outerWaiting(
  state: OuterState | null,
  labels: readonly string[],
): { waiting: "decide" | "different" | "blocked" | null; count: number } {
  const none = { waiting: null, count: 0 };
  if (!state) return none;
  const phase = openPhase(state);
  if (phase === "deciding") {
    const count = state.suggestions.filter(
      (s, i) => s.decision === null && outerLabelDecision(labels, i + 1, s.version) === null && state.rewrite !== i + 1,
    ).length;
    return { waiting: count > 0 ? "decide" : null, count };
  }
  // 停下來時派工只認「都不改」。
  if (phase === "blocked") return outerLabelChoice(labels) === "drop" ? none : { waiting: "blocked", count: 0 };
  if (phase !== "different" || outerLabelChoice(labels) !== null) return none;
  const picks = pickedOf(state, labels);
  const all = state.different.length > 0 && state.different.every((k) => picks[k] !== undefined);
  return all ? none : { waiting: "different", count: 0 };
}

const upTo = (station: OuterStation): OuterStation[] => OUTER_STATIONS.slice(0, OUTER_STATIONS.indexOf(station) + 1);

// 停在哪一站，走到哪幾站。
function position(phase: OuterPhase, state: OuterState | null): { station: OuterStation | null; reached: OuterStation[] } {
  const at = (station: OuterStation) => ({ station, reached: upTo(station) });
  switch (phase) {
    case "never":
    case "waiting":
      return { station: null, reached: [] };
    case "finding":
      return { station: "找問題", reached: upTo("分層級") };
    case "deciding":
      return at("決定");
    case "applying":
    case "different":
    case "blocked":
    case "merging":
      return at("進行");
    case "done":
      return { station: null, reached: [...OUTER_STATIONS] };
    case "nothing":
      return at("開任務");
    case "failed": {
      const stopped = oneOf(OUTER_STATIONS, state?.stopped_at);
      return stopped === null ? { station: null, reached: [] } : at(stopped);
    }
    case "closed":
      // 停在原處。
      return position(state ? openPhase(state) : "never", state);
  }
}

const time = (iso: string | null): number => {
  const t = iso === null ? NaN : Date.parse(iso);
  return Number.isNaN(t) ? -Infinity : t;
};

const NO_STATE: Omit<OuterState, "issue" | "stage"> = {
  since: null,
  next_due: null,
  started: null,
  ended: null,
  rewrite: null,
  stopped_at: null,
  reason: null,
  find: null,
  suggestions: [],
  apply: null,
  different: [],
  picks: {},
  keep_extra: false,
};

// open 是開著的 fac-outer 任務；states 是 .factory/outer/ 裡的每一份狀態檔。
export function buildOuterView(input: { open: readonly OuterTaskRef[]; states: readonly { issue: number; raw: unknown }[] }): OuterLoopResponse {
  const states: OuterState[] = [];
  for (const { issue, raw } of input.states) {
    const parsed = parseOuterState(issue, raw);
    if (parsed === null) return { ok: false, reason: `狀態檔 ${issue}.json 的 stage 認不得` };
    states.push(parsed);
  }

  // 最近一次：開著的任務裡編號最大的；沒有就是 started 最晚的那一份。
  const task = [...input.open].sort((a, b) => b.number - a.number)[0];
  const state = task
    ? (states.find((s) => s.issue === task.number) ?? null)
    : ([...states].sort((a, b) => time(b.started) - time(a.started) || b.issue - a.issue)[0] ?? null);

  let phase: OuterPhase;
  if (state === null) phase = task ? "waiting" : "never";
  else {
    phase = openPhase(state);
    // 任務被手動關掉。merging 不算：PR 合併時任務本來就會關。
    const open = phase === "finding" || phase === "deciding" || phase === "applying" || phase === "different" || phase === "blocked";
    if (!task && open) phase = "closed";
  }

  const labels = task?.labels ?? [];
  const chosen = outerLabelChoice(labels);
  const started = [...states.map((s) => s.started), task?.created_at ?? null].sort((a, b) => time(b) - time(a))[0] ?? null;
  const { issue: _issue, stage, suggestions, ...rest } = state ?? { issue: null, stage: null, ...NO_STATE };

  return {
    ok: true,
    view: {
      ...rest,
      phase,
      issue: task?.number ?? state?.issue ?? null,
      stage,
      ...position(phase, state),
      count: phase === "deciding" ? outerWaiting(state, labels).count : 0,
      choice: phase === "different" || (phase === "blocked" && chosen === "drop") ? chosen : null,
      picks: state && phase === "different" ? pickedOf(state, labels) : (state?.picks ?? {}),
      suggestions: suggestions.map((s, i) => ({
        ...s,
        decision: s.decision ?? (phase === "deciding" && state?.rewrite !== i + 1 ? outerLabelDecision(labels, i + 1, s.version) : null),
      })),
      last_started: started,
      can_start: input.open.length === 0,
      opened_at: task?.created_at ?? null,
    },
  };
}
