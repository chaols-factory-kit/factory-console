// design 第 7 節的十二個模型。server 與前端共用。
// 控制台不存資料，這些是 server 每一次請求重算的形狀。

import type { RateInfo } from "./rate.ts";
import type { SeverityView } from "./severity.ts";

export const STATIONS =["分辨", "規格", "實作", "審查", "驗證", "上線", "監控"] as const;
export type Station = (typeof STATIONS)[number];

// 核准或退回時，畫面上那一道文件已經被改過。畫面收到就重新載入那一道文件。
export const DOC_STALE = "文件已經改過，請重新看";

// 路的端點：八站之一，或一個停靠點（用標籤名稱）。
export type PathNode = string;

export interface Console {
  repo: string;
  has_credential: boolean;
  source: "github" | "seed";
  // 現在。github 模式是處理這次請求的時間，seed 模式是 seed/now.txt 那一行。
  // 前端算「等了多久」只用 now - since，不讀瀏覽器的時鐘。
  now: string;
  // server 啟動的時間，ISO 字串。只放記憶體。seed 模式是 seed/now.txt 那一行，證據才穩。
  started_at: string;
}

// 任務在產品產線圖上的哪一框。
export type Box =
  | "規格關卡" | "審查關卡" | "驗證關卡"
  | "分辨" | "規格" | "實作" | "審查" | "驗證" | "上線" | "監控"
  | "待補充" | "待裁決" | "不處理"
  | "異常"
  // 外迴圈任務停在等廠主的那一格。產線圖沒有它。
  | "工廠外迴圈";

export type TaskState = "running" | "waiting" | "queued";

export interface Place {
  box: Box;
  state: TaskState;
  // 開始在這個狀態的時間。找不到就是 null。
  since: string | null;
  // 這一站派工會因擋住者而不派（實作；規格看 spec.json 的 phase，同 dispatch.py 的 spec_reads_code）。
  blocker_station: boolean;
  // 待裁決的來源：固定站名或「來源不明」。只有 box 是待裁決才不是 null。
  stopped_from: Station | "來源不明" | null;
  // 規格站、spec.json 的 phase 是 implementing：拆完了，子任務在跑（照 dispatch.py 的 spec.get("phase") == "implementing"）。
  // 舊的快取沒有這兩個欄位，讀的一側當 false、null。
  awaiting_children?: boolean;
  // tasks.md 不重複的塊號個數。tasks.md 讀不到、或 awaiting_children 為假是 null（不是 0）。
  spec_blocks?: number | null;
  // 規格框的任務現在在哪一道。只有 box 是規格、phase 不是 implementing／done 才有值，否則 null。
  // 舊的快取沒有這個欄位，讀的一側當 null。
  spec_stage?: "需求" | "設計" | "拆任務" | null;
  // 合併過、還沒關的任務上線到哪。不是這種任務沒有這個欄位（舊的快取也當沒有）。
  ship?: ShipState;
}

// 等上線、上線中、上線沒成功。
export type ShipState = "waiting" | "running" | "failed";

export interface GlossaryEntry {
  term: string;
  definition: string;
  source: "CONTEXT.md" | "CLAUDE.md";
}

// missing：讀不到的那一份檔名。tip_order：只有預覽要求固定順序時才有。
export type GlossaryResponse =
  | { status: "ok"; entries: GlossaryEntry[]; missing: string[]; tip_order?: "fixed" }
  | { status: "unreadable"; reason: string };

// 區塊說明。文字欄位是未經處理的字串，粗體與行內程式碼標記留著。
export interface BlockHelp {
  name: string;
  what: string;
  terms: string;
  plain?: string;
  todo?: string;
  learn?: string;
}

export interface Lesson {
  order: number;
  name: string;
  // 找不到那個名詞時是 null。
  body: string | null;
}

export interface LabelEvent {
  label: string;
  action: "labeled" | "unlabeled";
  at: string;
  actor: string;
}

export interface Comment {
  body: string;
  at: string;
  station: Station | null;
  // 歸屬是照時間推的就是 true。第一行是標題的留言不是推定。
  presumed: boolean;
  // 第一行長得像風險說明或證據，但不是設定的帳號寫的。不算數，畫面要標出來。
  impersonated: boolean;
  // 是設定的派工帳號寫的。舊資料沒有這格，當 false。
  from_account?: boolean;
  // GitHub 留言的 id 與連結。舊資料沒有，就缺值，不猜。
  id?: number;
  url?: string;
}

export interface PathEdge {
  from: PathNode;
  to: PathNode;
  count: number;
  // 在一定畫的路上。false 就是「表外的路」。
  required: boolean;
}

export interface DispatchRecord {
  raw: string;
  label?: string;
  phase?: string;
  marks?: string;
}

export interface TraceToolCall {
  name: string;
  input: string;
  input_truncated: boolean;
  started_at: string | null;
  denied: boolean;
  failed: boolean;
}

// 缺的欄位是 null，不是 0。
export interface TraceRound {
  id: string;
  started_at: string;
  result: "success" | "failure" | "other";
  turns: number | null;
  model: string | null;
  tokens: number | null;
  cost: number | null;
  blocked: number | null;
  // 根 span 結束減開始，毫秒。缺或不合理是 null，不是 0。
  duration_ms: number | null;
  tokens_high: boolean;
  duration_high: boolean;
  tools: TraceToolCall[];
}

export interface TraceSummary {
  rounds: number;
  failed_rounds: number;
  tokens: number | null;
  tokens_missing: number;
  cost: number | null;
  cost_missing: number;
  blocked: number | null;
  blocked_missing: number;
  duration_ms: number | null;
  duration_missing: number;
  models: string[];
}

// 一站至少有一輪才有。沒有任何一輪的站，StationView.trace 是 null。
export interface StationTrace {
  rounds: TraceRound[];
  summary: TraceSummary;
  repeated_failure: boolean;
}

// GET /api/standing/runs。進行中那一格的「站內時間」用。
// runs：派工記的 dispatch-running.json 裡，每一筆還在跑的任務與它這一站的開始時間。started_at 是 ISO UTC。
// typical：每一站的「平常」毫秒（中位數）。輪數不足或沒有任何一輪有時間的站不放。
export interface StandingRuns {
  ok: boolean;
  runs: { task: number; station: Station; started_at: string }[];
  typical: Partial<Record<Station, number>>;
  // 同時最多幾個工人：factory.json 的 dispatch.parallel 加主 checkout 的 1。讀不到是 null，不猜。
  max?: number | null;
}

// GitHub 額度。state 只有 low（剩 500 以下）與 out（剩 0）；夠或不知道就是沒有 Quota。
export interface Quota {
  state: "low" | "out";
  remaining: number;
  // 取自 x-ratelimit-reset（秒）轉出來的 ISO 字串，不由控制台推算。
  reset_at: string;
}

// 用量頁的額度一條線。none 是還沒有資料或重置時間已過；failed 追蹤器自己不產生。
export type QuotaLine =
  | { state: "none" }
  | {
      state: "ok";
      remaining: number;
      limit: number;
      reset_at: string;
      // GraphQL 那一條才有：派工紀錄那一行的 at，與是否超過 10 分鐘。
      as_of?: string;
      stale?: boolean;
    }
  | { state: "failed" };

// GET /api/usage：四塊各自帶 ok，一塊壞不影響其他塊。只有數字與時間。
export interface UsageResponse {
  cooldown: { ok: boolean; minutes_left: number };
  workers: {
    ok: boolean;
    runs: { task: number; station: Station; started_at: string }[];
    // 主機的工人總數：factory.json 的 dispatch.parallel 加固定留下的 1。原值不是正整數是 null。
    limit: number | null;
  };
  quota: { rest: QuotaLine; graphql: QuotaLine };
  claude: {
    ok: boolean;
    today: { cost: number; tokens: number };
    avg7: { cost: number; tokens: number } | null;
  };
  // 第五塊。第 2 塊起才有人填，前端不認得它之前先當選填。
  machine?: MachineUsage;
}

// GET /api/usage/where：用量頁第三區。只有數字、站名、任務編號與時間。
export type WhereRange = "24h" | "7d" | "all";

export interface WhereTotal {
  rounds: number;
  tokens: number | null;
  cost: number | null;
  tokens_missing: number;
  cost_missing: number;
}

export interface WhereStation {
  station: Station;
  rounds: number;
  tokens: number | null;
  share_pct: number | null;
  median_tokens: number | null;
}

export interface WhereTask {
  task: number;
  tokens: number | null;
  cost: number | null;
  rounds: number;
  has_missing: boolean;
  turns: number | null;
  cache_pct: number | null;
}

export interface WhereHeavyRound {
  id: string;
  task: number;
  station: Station;
  tokens: number;
  cost: number | null;
  ratio: number;
  turns: number | null;
  cache_pct: number | null;
}

export type WhereMonitor =
  | { state: "none" }
  | { state: "ok"; at: string; result: "success" | "failure" | "other" };

export interface WhereResponse {
  // false：動作紀錄讀不到，其餘欄位是空的。
  ok: boolean;
  range: WhereRange;
  ratio: number;
  total: WhereTotal;
  stations: WhereStation[];
  unknown_rounds: number;
  tasks: WhereTask[];
  heavy: WhereHeavyRound[];
  monitor: WhereMonitor;
}

// GET /api/usage/timeline：用量頁第二區「怎麼變化」。只有數字、站名、任務編號、時間與設定項名稱與值。
export type TimelineRange = "24h" | "7d" | "all";
export type TimelineBlockState = "ok" | "empty" | "failed";

export interface TimelineSources {
  traces: { state: "ok" | "failed"; since: string | null };
  dispatch: { state: "ok" | "none" | "failed"; since: string | null; keep_days: number };
  changes: { state: "ok" | "failed" };
}

export interface TimelineUsagePoint {
  at: string;
  cost: number | null;
  tokens: number | null;
}

export type HaltReason = "github-quota" | "usage-limit" | "code-changed" | "max-starts" | "docker-down" | "github-app" | "off-default-branch" | "network-down" | "github-down" | "monitor-due" | "other";

export interface HaltSpan {
  from: string;
  to: string;
  reason: HaltReason;
  raw: string | null;
}

export interface TimelineUsage {
  state: TimelineBlockState;
  bucket: "hour" | "day" | "week";
  points: TimelineUsagePoint[];
  cost_missing: number;
  tokens_missing: number;
}

export interface TimelineWorkers {
  state: TimelineBlockState;
  points: ({ at: string; running: number } | null)[];
  halts: HaltSpan[];
  halt_truncated: boolean;
}

export interface TimelineQuota {
  state: TimelineBlockState;
  points: ({ at: string; used: number } | null)[];
  limit: number | null;
  threshold: number | null;
  max_used: number | null;
  over_count: number | null;
}

// 輔機連不上的一段。
export interface TimelineOutage {
  from: string; // ISO
  to: string | null; // ongoing 是 null
  end: "recovered" | "ongoing" | "unasked";
}

export interface TimelineHelper {
  key: string; // "h0"、"h1"…，照登記順序。不用機器名稱
  label: string; // "輔機"、"輔機 A"
  log: "ok" | "empty" | "failed";
  points: ({ at: string; cpu: number | null; mem: number | null } | null)[];
  outages: TimelineOutage[]; // 舊到新，最多最新的 300 筆
  outage_count: number; // 範圍內總共幾次
}

export interface TimelineMachine {
  state: TimelineBlockState; // 只講主機
  points: ({ at: string; cpu: number | null; mem: number | null } | null)[]; // 只有主機
  helpers?: TimelineHelper[]; // 沒登記輔機就沒有
}

export interface TimelineLimitHits {
  state: TimelineBlockState;
  count: number;
  total_ms: number;
  hits: { from: string; ms: number; before_range: boolean; ongoing: boolean }[];
}

export interface TimelineMark {
  at: string;
  label: string;
  full: string;
  fallback_title: string | null;
}

export interface TimelineChanges {
  state: "ok" | "failed";
  marks: TimelineMark[];
}

export interface CompareSide {
  from: string;
  to: string;
  task_tokens_median: number | null;
  stations: { station: Station; median_ms: number | null }[];
  halt_ms: number | null;
}

export type TimelineCompare =
  | {
      state: "ok";
      at: string;
      label: string;
      full: string;
      before: CompareSide;
      after: CompareSide;
      shortened: boolean;
      options: { at: string; label: string }[];
    }
  | { state: "no-change" }
  | { state: "too-short" }
  | { state: "failed" };

export interface TimelineResponse {
  range: TimelineRange;
  now: string;
  sources: TimelineSources;
  usage: TimelineUsage;
  workers: TimelineWorkers;
  quota: TimelineQuota;
  machine: TimelineMachine;
  limit_hits: TimelineLimitHits;
  changes: TimelineChanges;
  compare: TimelineCompare;
}

// GET /api/usage/reports：用量頁最後一區「監控報告」。只有日期、報告全文與四個指標的字，不含路徑。
export const REPORT_METRIC_NAMES = ["交付量", "人的時間", "token 時間", "判準落差"] as const;
export type ReportMetricName = (typeof REPORT_METRIC_NAMES)[number];

export type ReportMetric =
  | { name: ReportMetricName; readable: true; current: string; previous: string }
  | { name: ReportMetricName; readable: false };

export type ReportNext =
  | { state: "none" }
  | { state: "no-interval"; latest: string }
  // overdue_days 0 是準時。
  | { state: "ok"; latest: string; every_days: number; next: string; overdue_days: number };

export type ReportsResponse =
  | { ok: false }
  | {
      ok: true;
      dates: string[]; // 新到舊，YYYY-MM-DD
      next: ReportNext;
      // content null：這一份讀不到。
      latest: null | { date: string; content: string | null };
      // latest 為 null 時是 null；content 為 null 時四筆都是 unreadable。
      metrics: null | ReportMetric[];
    };

// GET /api/usage/reports/:date
export interface ReportBody {
  ok: boolean;
  date: string;
  content: string | null;
}

// 本機（WSL）的用量。百分比是整數，GB 一位小數，不含主機名稱與路徑。
export type MachineUsage =
  | { ok: false }
  | {
      ok: true;
      cpu: { now: number | null; avg: number | null; minutes: number };
      memory: { percent: number; used_gb: number; total_gb: number };
    };

export interface QuotaResponse {
  quota: Quota | null;
}

// 控制台這一版是哪個 commit、什麼時候合併的。讀不到就只有 commit: null。
export type VersionInfo = { commit: string; merged_at: string; url: string } | { commit: null };

export interface StationView {
  station: Station;
  visited: boolean;
  current: boolean;
  skill: string;
  label_events: LabelEvent[];
  comments: Comment[];
  dispatch: DispatchRecord | null;
  trace: StationTrace | null;
  not_visited_note?: string;
}

export interface Line {
  stations: StationView[];
  edges: PathEdge[];
  // 現在所在的站。停在停靠點時是那個標籤。異常或沒有就是 null。
  current: PathNode | null;
  previous_state: string | null;
  anomaly: boolean;
  anomaly_reasons: string[];
  // 狀態串裡出現、但派工表沒有的標籤。畫面標「表外的標籤」。
  unknown_labels: string[];
  waiting: string[];
  // 與 waiting 同長同序，手機首頁用它決定卡片連到哪裡。
  waiting_items: WaitingItem[];
  // 精簡版（slim）拿掉 stations 與 edges 之前算好的兩個數字。完整版沒有。
  summary?: { visited: number; back: number };
}

export type WaitingKind = "spec-gate" | "triage-question" | "other";

export interface WaitingItem {
  kind: WaitingKind;
  // 同一位置 Line.waiting 的那一句。
  text: string;
  // 只有 spec-gate 有。
  gate?: "requirements" | "design" | "tasks";
  // 這一條在等哪一格。spec-gate 是它的 gate，fac-evidence 是 verify。審查由前端補。
  cell?: "requirements" | "design" | "tasks" | "review" | "verify";
  // 不論關卡設定都要廠主親自決定。spec-gate 是該筆 spec.json 有非空的 hold 字串；另外只有「上線沒成功」那一條會填。
  hold?: true;
  // 該筆規格有畫面稿（specs/<feature>/ui/ 底下有檔案）。只填在 spec-gate。
  has_ui?: true;
}

export interface PullNote {
  body: string;
  at: string;
  // 標題裡的 commit 碼（七碼或更長）。
  commit: string;
}

// 證據區要畫的檔案。name 相對於證據資料夾，只有 shots/ 與 run1/ 底下的圖片與錄影。
// GET /api/design-origin：設計稿 .html 的框要指向的方案 port origin。
export interface DesignOriginResponse {
  origin: string;
}

// GET /api/design-dir：設計稿資料夾的一層。資料夾在前，同類照檔名排。
export interface DesignDirEntry {
  name: string;
  type: "file" | "dir";
}
export interface DesignDirResponse {
  entries: DesignDirEntry[];
}

export interface EvidenceIndexResponse {
  files: { name: string; kind: "image" | "video"; poster?: string }[];
}

// 冒充的證據或程式檢查結果：標題對，但寫的人不是設定的帳號。
export interface ImpersonatedNote {
  kind: "證據" | "程式檢查結果";
  actor: string;
  at: string;
  body: string;
}

// 一輪：一則設定帳號寫的風險說明或證據，加上它的 commit。同一個 commit 後來的取代前面的。
export interface PullRound {
  commit: string;
  risk_note: PullNote | null;
  evidence: PullNote | null;
  evidence_valid: boolean;
}

// 決定掛在哪一站。值是任務頁網址的站名片段。
export type DecisionStation = "triage" | "spec" | "implement" | "review" | "verify" | "ship";

// 誰決定的。看留言內容判，不看帳號；判不出來是 unknown，不猜。proxy 是代你。
export type DecisionWho = "auto" | "owner" | "proxy" | "unknown";

export interface Decision {
  station: DecisionStation;
  at: string;
  // 當時問什麼，取自該筆留言。
  what: string;
  // 結論，取自留言。沒有結論是空字串。
  result: string;
  who: DecisionWho;
  // 做了什麼。沒有就照站的預設字；舊快取沒有這個欄位。
  action?: "核准" | "合併" | "決定";
  // 結論取自「決定：」後面那句。
  headline?: true;
  // 規格那一筆是哪一道。沒有就不填；舊快取沒有這個欄位。
  gate?: "requirements" | "design" | "tasks";
  // 留言裡「廠主原話：」下的引文。沒有原話就不填；舊快取沒有這個欄位。
  quote?: string;
}

export interface PullRequest {
  number: number;
  branch: string;
  state: "open" | "closed" | "merged";
  ci: "success" | "failure" | "pending" | "none";
  head_sha: string;
  risk_note: PullNote | null;
  evidence: PullNote | null;
  evidence_valid: boolean;
  // 每一輪，新到舊。rounds[0] 與上面三個欄位同一份。舊快取沒有這個欄位時，讀的一側用 roundsOf 當成一輪。
  // 已關任務的精簡版（slim）不帶。
  rounds?: PullRound[];
  impersonated_notes: ImpersonatedNote[];
  // 排在合併佇列裡才有值。沒排、佇列沒開、讀不到佇列都是 null 或缺。
  // enqueued_at：排進佇列的時間。typical：佇列檢查平常跑幾分鐘。沒有值就不帶欄位。
  queue?: { position: number; state: string; enqueued_at?: string; typical?: { min: number; max: number } } | null;
}

// 派工停手留言算出來的小欄位。reason 是留言「理由：」那一行，最多 80 字；沒有就是 null。
export interface DispatchStopped {
  at: string;
  reason: string | null;
  // 停手留言之後有 PR 合併，這是最晚的合併時間。沒有就不填。
  merged_at?: string;
}

// 派工等待檔裡這一筆任務的理由，經標籤比對才放上任務。reason 取第一行，最多 300 字。
// cause 是派工給的原因代號；沒有、不是字串、空字串時沒有這個欄位。
export interface WaitingNote {
  code: string;
  human: boolean;
  reason: string;
  cause?: string;
  // 派工寫這一筆的時間。不是字串時沒有這個欄位。
  at?: string;
}

// 合併佇列對這一筆還沒定。pending：還沒讀到。unreadable：讀失敗，附原因。
export type QueueCheck = { status: "pending" } | { status: "unreadable"; reason: string };

export interface Task {
  number: number;
  title: string;
  body: string;
  state: "open" | "closed";
  status_labels: string[];
  kind_labels: string[];
  // 關卡標籤（fac-gate- 開頭）：模式標籤與看過了。沒有就是 []；舊資料沒有這個欄位時當作 []。
  gate_labels?: string[];
  // 從 fac-sev-* 標籤讀的等級。每一筆都有，每一次請求重算。
  severity: SeverityView;
  line: Line;
  // 這筆任務全部的標籤事件，由舊到新，含不屬於任何一站的停靠點標籤。沒有就是 []。
  label_events: LabelEvent[];
  // 關掉的任務是 null。
  place: Place | null;
  pulls: PullRequest[];
  // 停在驗證關卡、有開著的 PR，而合併佇列還沒讀到或讀失敗才有。讀到了（含沒有合併佇列）沒有這個欄位。
  queue_check?: QueueCheck;
  // 停在驗證關卡、關卡上沒有東西可看（證據與任務內文都寫沒有可操作的畫面、好撤銷 × 小範圍、CI 沒有停住）才有。
  // 要不要因此算自動決定，還要看模式沿用自誰：見 shared/handling.ts。
  nothing_to_see?: true;
  // 誰在哪一站決定了什麼，由舊到新，每站最近 20 筆。精簡版也帶。舊資料沒有這個欄位時當作 []。
  decisions?: Decision[];
  // 帶 fac-outer 的任務才有。waiting 是現在要廠主做哪一件事（從外迴圈狀態檔算），count 是還沒決定的建議數。
  // unreadable：它的狀態檔讀不懂，而任務停在等廠主。
  outer?: { waiting: "decide" | "different" | "blocked" | "unreadable" | null; count: number };
  // 派工停手留言（autopilot 沒有合併這一筆）晚於最近一次狀態標籤才有。沒停手就沒有這個欄位。
  dispatch_stopped?: DispatchStopped;
  // 派工等待檔對得上任務現在的狀態標籤才有。沒有就是沒有理由，照舊。
  waiting_note?: WaitingNote;
  // 帶重新派工的標籤、派工還沒接走。只在前端算（shared/rerun-queued.ts），API 不送。
  rerun_queued?: true;
  // 還問不到廠主的 GitHub 帳號才有。這時證據與風險說明都不採信。帳號已知就沒有這個欄位。
  account_unknown?: true;
  // 關掉的任務才有，ISO 字串。開著的任務沒有這個欄位。
  closed_at?: string;
  // 這一筆的時間線是從快取回的才有，值是當初讀 GitHub 的時間（ISO）。讀線上的沒有這個欄位。
  cached_at?: string;
  // /api/poll 對已關掉的任務送瘦的版本：line.stations 與 line.edges 是空的。前端用 mergeSlim 換回先前讀過的完整版。
  slim?: true;
}

export interface SpecFeature {
  name: string;
  issue: number | null;
  spec_json: { content: string; sha: string };
  files: Record<string, { content: string; sha: string }>;
}

// 一份規格檔案的一個歷史版本。GET /api/specs/:feature/versions/:file 由舊到新回。
export interface SpecVersion {
  at: string;
  sha: string;
  content: string;
}

// 歷史版本路由只准這四個檔名。
export const SPEC_VERSION_FILES = ["requirements.md", "design.md", "tasks.md", "spec.json"] as const;

// 歷史版本最多回幾版。超過取最近的。
export const SPEC_VERSION_MAX = 20;

export interface SpecVersionsResponse {
  versions: SpecVersion[];
  // 讀不到時才有。versions 一定是空的。
  reason?: string;
}

// 一筆任務的關係。status 不是 ok 時其他欄位一律是空的，畫面不准讀它們。
export interface Relations {
  status: "ok" | "unreadable" | "no-credential";
  parent: number | null;
  children: number[];
  blocked_by: number[];
  // 同 repo 的擋住者，但不在已載入的任務清單裡。status 不是 ok 時是空陣列。
  blocked_by_unlisted: number[];
  blocks: number[];
  mentioned_by: number[];
  // 失敗時的原文
  reason?: string;
}

export interface RelationsResponse {
  // 最上層。no-credential 時 relations 是空的，畫面照它畫「沒有憑證，讀不到關係」。
  status: "ok" | "no-credential";
  relations: Record<number, Relations>;
}

// 打開控制台時 /api/load 讀的八類資料。畫面上的順序在 useLoad.ts 的 LOAD_KEYS。
// gates、factory、weekly 是設定頁與用量每週的項目（specs/loading-screen-slow-pages/design.md 6.1），首頁不讀。
export type LoadKey = "console" | "tasks" | "pulls" | "specs" | "traces" | "timeline" | "queue" | "relations" | "gates" | "factory" | "weekly";

// /api/load 一行一個。名稱與說明不在事件裡，前端照 key 對。
export type LoadEvent =
  | { type: "run"; key: LoadKey }
  | { type: "count"; key: LoadKey; done: number; total: number }
  | { type: "done"; key: LoadKey; total: number | null; repo?: string } // repo 只有 console 帶
  | { type: "fail"; key: LoadKey; reason: string }
  | { type: "ready"; info: Console; tasks: Task[] }
  | { type: "tasks"; tasks: Task[] } // ready 之後，規格檔案與動作紀錄都讀完，補完整的任務清單
  | { type: "relations"; body: RelationsResponse };

// 單筆讀取讀到的這一筆的原始關係，只有編號。blocking 是這一筆在等誰（它擋住的那幾筆）。
export interface TaskRawRelations {
  parent?: number;
  sub_issues: number[];
  blocked_by: number[];
  mentioned_by: number[];
  blocking: number[];
}

// 讀成功帶原始關係，讀失敗帶原文。失敗只標在關係上，不擋 task。
export type TaskRelationsRead = { status: "ok"; raw: TaskRawRelations } | { status: "unreadable"; reason: string };

// 別筆卡片的最小資料。只讀得到編號的先只帶編號，標題與狀態整座工廠讀完再補。
export interface TaskNeighbor {
  number: number;
  title?: string;
  state?: "open" | "closed";
}

// /api/tasks/:number/load 一行一個。進度四種同 LoadEvent，結尾是 task 或 not-found。
export type TaskLoadEvent =
  | Extract<LoadEvent, { type: "run" | "count" | "done" | "fail" }>
  | { type: "task"; task: Task; relations: TaskRelationsRead; neighbors: TaskNeighbor[] }
  | { type: "not-found" };

// 設定、規格、用量每週與在哪的 /load 一行一個。進度四種同 LoadEvent，結尾是 result 或 not-found。
export type PageLoadEvent<T> =
  | Extract<LoadEvent, { type: "run" | "count" | "done" | "fail" }>
  | { type: "result"; body: T }
  | { type: "not-found" };

// /api/poll 的回應。首頁每 10 秒重讀一次。
export interface GoneEntry {
  number: number;
  result: "closed" | "deleted" | "moved";
  task?: Task;
}

export interface PollResponse {
  now: string;
  // 開著的任務（過渡期沒帶 open 參數時是全部）。
  tasks: Task[];
  // 用戶端說算開著、這一輪從開著的清單消失的那幾筆。closed 帶瘦的任務；deleted、moved 不帶。
  // 沒有這個欄位（舊的回應）當成空的。
  gone?: GoneEntry[];
  // 這一次沒讀到的幾類。空的就是都讀到。
  gaps: { key: "specs" | "traces" | "queue" | "gone"; reason: string }[];
  // GitHub 最後一次回應給的額度。沒有就不帶這個欄位（seed 模式）。
  rate?: RateInfo;
}

export type EventResult =
  | { ok: true; url?: string; note?: string; queued?: boolean; position?: number }
  // in_queue：送出前發現 PR 已經在合併佇列裡，所以什麼都沒送。
  | { ok: false; status?: number; error: string; in_queue?: boolean };

export interface DispatchRun {
  running: boolean;
  jobs: { issue: number; label: string; skill: string }[];
  // 派工印出、但不是「派了誰」的那些行（不派工、已經派過、排程），原樣。
  others: string[];
  stdout: string;
  stderr: string;
}

// 容器那一塊。型別裡沒有容器 id、映像、Docker 原始狀態。
export interface LogLine {
  at: string | null;
  text: string;
}

export type ContainerLog =
  | { status: "ok"; lines: LogLine[]; total: number; total_exceeds: boolean }
  | { status: "unreadable"; reason: string };

export interface ContainerView {
  name: string;
  skill: string | null;
  station: Station | null;
  state: "running" | "failed";
  started_at: string | null;
  elapsed_s: number | null;
  log: ContainerLog;
}

export type ContainersResult =
  | { status: "ok"; containers: ContainerView[] }
  | { status: "unreadable"; reason: string };

// 設定：現在實際的關卡與工人數。server 讀 gates.json 與 factory.json 算出來，前端只拿這一份。
// 五格的 id、模式的 id 都是 gates.json 的值，這裡與 server 的 code 都不寫死。
export type GateValue = "stop" | "auto" | "stop-if-ui";
export type GateCell = GateValue | "unreadable";

export interface GateSettings {
  // 讀不到或讀不懂 gates.json 或 factory.json 時是 unreadable，error 寫原因原文。
  status: "ok" | "unreadable";
  error?: string;
  // 來自 gates.json，順序照檔。
  gates: { id: string; name: string }[];
  presets: { id: string; name: string; label: string; gates: Record<string, GateValue> }[];
  // 讀失敗時是空的，不填預設值。
  cells: Record<string, GateCell>;
  // 一筆任務沒有任何標籤時派工用的五格。跟 cells 只在舊的預設那一種不同：審查是 auto。讀失敗時是空的。
  task_default: Record<string, GateCell>;
  // gates.json 的 gate_label（逐關標籤的樣板）。沒有就是空字串：不認逐關標籤。
  gate_label: string;
  // 五格等於哪個模式。有讀不懂的格是 unreadable。
  preset: string | "custom" | "unreadable";
  // 沒有 dispatch.parallel，或不是 1 以上的整數時是 null。
  parallel: number | null;
  // 登記的輔機，照登記順序。沒有輔機或 dispatch.machines 寫錯是 []。不帶機器名稱。
  helpers: { label: string; slots: number }[];
  // 沒有 dispatch.gates 而有 dispatch.autopilot 時。
  legacy: null | { when: "all" | string[] };
  // 打開時 factory.json 的 sha。儲存時帶回比對。
  factory_sha: string;
  // gates.json 的 always_stop，原文。
  always_stop: string[];
  // gates.json 的 reviewed_label。讀失敗時是空字串。
  reviewed_label: string;
  // gates.json 的 rerun_label（重新派工貼的那一個）。沒有就是空字串，其他設定照樣算讀得懂。
  rerun_label: string;
  // status 是 ok 而且沒有讀不懂的格。
  saveable: boolean;
}

// 任務頁的關卡狀態（specs/task-decide-mode/design.md 6「狀態與儲存」）。
export type GateState = "open" | "waiting" | "passed" | "preapproved" | "round-passed" | "queued" | "no-spec";

export interface GateSpecFacts {
  // spec.json 的 approvals 原樣。缺的那一道當作沒產出、沒核准。
  approvals: Partial<Record<"requirements" | "design" | "tasks", { generated: boolean; approved: boolean }>>;
  preapproved: boolean;
  hold: boolean;
  has_ui: boolean;
}

export interface GateFacts {
  number: number;
  state: "open" | "closed";
  // 狀態標籤；待補充、待裁決時是上一個狀態。不是剛好一個就是 null。
  status: string | null;
  gate_labels: string[];
  major: boolean;
  running: false | { station: Station } | "unreadable";
  queue: "queued" | "no" | "unreadable";
  pull: "none" | "open" | "merged";
  spec: "none" | "unreadable" | GateSpecFacts;
  review_passed: boolean;
  nothing_to_see: boolean;
}

export type GateChild = GateFacts & { title: string };

export type GateStateResponse =
  | { ok: false; reason: string }
  | {
      ok: true;
      settings: GateSettings;
      task: GateFacts;
      parent: { number: number; gate_labels: string[] } | null | "unreadable";
      // 開著、PR 沒合併的子任務。
      children: GateChild[] | "unreadable";
    };

export interface AffectedChild {
  number: number;
  title: string;
  running: boolean;
  waiting: boolean;
}

export interface GateJudgement {
  dirty: boolean;
  canSave: boolean;
  tip: string | null;
  warn: boolean;
  confirm: null | { released: string[]; merge: boolean; proceed: boolean; children: AffectedChild[]; ack: string };
}

// 一筆任務實際生效的五格與來源。
export interface EffectiveGates {
  cells: Record<string, GateCell>;
  source: "own" | "parent" | "default";
  // 每一格的出處。
  from: Record<string, "own" | "parent" | "default">;
  // 關卡標籤讀不懂的原因；讀得懂是 null。讀不懂時五格全停。
  unread: string | null;
}

// 每週結論（specs/weekly-conclusion design 6.1）。
// pass：過關；over：超過標準或變差；watch：要注意；better：變好；
// worse：變差（顏色同 over）；unknown：沒有資料；plain：沒有判斷。
export type Verdict = "pass" | "over" | "watch" | "better" | "worse" | "unknown" | "plain";

// 一句話拆成片段：num 用等寬粗，verdict 上色。
export interface Seg {
  t: string;
  num?: true;
  verdict?: Verdict;
}

export type WeeklyTrace =
  | { kind: "tasks"; label: string; rows: { task: number; value: string }[] }
  | {
      kind: "spans";
      label: string;
      rows: { from: string; to: string; reason: "usage-limit" | "github-quota" | "cpu"; share_pct: number | null }[];
    }
  | {
      kind: "changes";
      label: string;
      log: { date: string; title: string }[];
      commits: { sha: string; at: string }[] | null;
    }
  | { kind: "where"; label: string }
  | { kind: "none"; label: string };

export interface WeeklyStep {
  key: string;
  seen: Seg[];
  standard: string;
  so: { verdict: Verdict; text: string };
  trace: WeeklyTrace;
}

export type WeeklyQuestion =
  | {
      ok: true;
      conclusion: Seg[];
      verdict: Verdict;
      steps: WeeklyStep[];
      stopped_at: string | null;
      skipped_why: string | null;
    }
  | { ok: false };

export interface WeeklyResponse {
  now: string;
  week: { from: string; to: string };
  prev: { from: string; to: string };
  upgrade: WeeklyQuestion;
  better: WeeklyQuestion;
  focus: WeeklyQuestion;
}
