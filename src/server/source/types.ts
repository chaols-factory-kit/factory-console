// 讀取來源的介面。github.ts 與 seed.ts 各實作一份，回一樣的形狀。
import type { DesignDirEntry, SpecVersion } from "../../shared/model.ts";
import type { QueueState, QueueTrail } from "../../shared/queue.ts";

// 合併組的一次執行。branch 含 /pr-<編號>-，at 是建立時間，url 是執行頁。
export interface MergeGroupRun {
  branch: string;
  at: string;
  url: string;
}
import type { PullDetailResult } from "../../shared/pull-detail.ts";
import type { RateInfo } from "../../shared/rate.ts";

export interface IssueRef {
  number: number;
  title: string;
  body: string;
  state: "open" | "closed";
  labels: string[];
  created_at: string;
  closed_at?: string;
  // GitHub 給的關閉原因，例如 completed、not_planned、duplicate。沒有就不帶。
  state_reason?: string;
  // 同一個 repo 的父任務編號。沒有父任務、或父任務在別的 repo 就不帶。
  parent?: number;
  // 輪詢的暫存用它當鍵。沒有就不暫存。
  updated_at?: string;
}

export type TimelineEvent =
  | { type: "labeled" | "unlabeled"; label: string; at: string; actor: string; id?: number }
  | { type: "commented"; body: string; at: string; actor: string; id?: number }
  | { type: "cross-referenced"; pull_number: number; at: string }
  | { type: "closed" | "reopened"; at: string; actor: string };

export interface Review {
  state: string;
  body: string;
  at: string;
  actor: string;
}

export interface PullComment {
  body: string;
  at: string;
  actor: string;
}

export type CiState = "success" | "failure" | "pending" | "none";

export interface PullInfo {
  number: number;
  title: string;
  body: string;
  branch: string;
  state: "open" | "closed" | "merged";
  head_sha: string;
  ci: CiState;
  // ci 是 failure 而派工還會接手（紅成 code 的問題，或還有東西在跑）才寫。沒有就當派工不接手：舊的快取沒有這個欄位。
  ci_followup?: true;
  reviews: Review[];
  comments: PullComment[];
  // mergeable_state 是 behind 才是 true。unknown 當作不落後。github.ts 一律填；沒有的來源（舊的快取、測試）當 false。
  behind?: boolean;
  updated_at?: string;
  // GitHub 的 merged_at。只有 state 是 merged 才有；舊快取與測試沒有，當作未合併。
  merged_at?: string;
}

// 輪詢讀 PR 時問暫存：這一個 PR 的細節有沒有存過。沒有就呼叫 read，由暫存決定存不存。
export interface PullMemo {
  pull(
    number: number,
    updatedAt: string | undefined,
    state: PullInfo["state"],
    read: () => Promise<PullInfo>,
  ): Promise<PullInfo>;
}

// CI 的一個 job。failed_step 只有紅的 job 才有：紅在哪一步的名字。
export interface CiJob {
  id: number;
  name: string;
  status: string;
  conclusion: string | null;
  started_at?: string;
  completed_at?: string;
  url: string;
  failed_step?: string;
}

// CI 的一次執行（workflow run）。jobs 由 listCiJobs 另外讀，不在 listCiRuns 裡。
export interface CiRun {
  id: number;
  workflow: string;
  status: "queued" | "in_progress" | "completed";
  conclusion: string | null;
  at: string;
  url: string;
  head_sha: string;
}

// PR 的一個 commit。
export interface PullCommit {
  sha: string;
  message: string;
  at: string;
  url: string;
}

export interface SpecFile {
  path: string; // 例：specs/console/design.md
  content: string;
  sha: string;
  ref?: string; // 來自未合併的 spec/<n> 分支時的分支名。沒有＝預設分支
}

export interface EvidenceFile {
  name: string; // 相對於 .factory/evidence/pr-<編號>/
  size: number;
  // 檔案修改時間（毫秒）。本機來源才有；挑證據在 head commit 對不上時用它找最新的那一版。
  mtime?: number;
}

export interface EvidenceBlob {
  name: string;
  data: Uint8Array;
}

// 一筆任務的原始關係，只有編號。標題與狀態 /api/tasks 已經有。
export interface RawRelations {
  parent?: number;
  sub_issues: number[];
  blocked_by: number[];
  mentioned_by: number[];
}

// 拿到清單後先呼叫 (0, total)，每讀完一筆再呼叫一次。
export type OnProgress = (done: number, total: number) => void;

// 磁碟上的快取檔內容。只有 GitHub 回應資料，沒有權杖、標頭、ETag。
export interface DiskSnapshot {
  version: 1;
  repo: string;
  tasks: Record<string, { at: number; timeline: TimelineEvent[]; relations: RawRelations }>;
  pulls: Record<string, { updated_at: string; at: number; value: PullInfo }>;
  blobs: Record<string, string>;
}

export interface DiskStore {
  // 檔案屬於哪個 repo（owner/name）。快取層組快照時用。
  readonly repo: string;
  // 檔案不存在、讀不了、格式不對、版本不認得、repo 不符、at 是未來：一律回 undefined，不丟例外，不刪檔。
  load(): Promise<DiskSnapshot | undefined>;
  // 寫失敗丟例外，由呼叫端吞掉。
  save(snapshot: DiskSnapshot): Promise<void>;
}

// 「已合併的分支 head」的存放。併進預設分支就不會變回沒併，所以只記分支 head（spec-branch-fast）。
export interface MergedStore {
  // 讀不到、壞掉、版本不認得：回 []。
  load(): Promise<string[]>;
  // 寫整份清單。寫不了就 reject，由呼叫端吞掉。
  save(heads: string[]): Promise<void>;
}

// 設定只讀預設分支上這兩個檔。路徑是固定的兩個值，沒有任何參數能換成別的檔。
export type SettingsPath = ".factory/gates.json" | ".factory/factory.json";

// 預設分支 docs/design/ 底下的一個檔。只有 404（與資料夾）是 missing，其他錯誤一律丟例外。
export type DesignFileResult = { kind: "found"; data: Uint8Array } | { kind: "missing" };

// 預設分支 docs/design/ 底下一個資料夾的一層。只有 404、回的是檔案、沒有項目是 missing，其他錯誤一律丟例外。
export type DesignDirResult = { kind: "found"; entries: DesignDirEntry[] } | { kind: "missing" };

export interface DefaultBranchFile {
  content: string;
  sha: string;
}

// 一筆升級或略過的請求（帶 fac-upgrade 或 fac-upgrade-skip 的 issue）。它不是產品產線的任務。
export interface UpgradeRequest {
  number: number;
  state: "open" | "closed";
  labels: string[];
  title: string;
  body: string;
}

// 讀單筆任務的結果。404 與編號其實是 PR 是 deleted；轉址是 moved；其他錯誤丟例外。
export type GetTaskResult = { kind: "found"; issue: IssueRef } | { kind: "deleted" } | { kind: "moved" };

// 單筆讀取的選項。只有快取層認得；inner（github、seed）用單參數的實作照樣滿足 ReadSource。
export interface ReadOpts {
  // 一定問 GitHub。成功就換掉快取；失敗而有快取就回快取並呼叫 onStale。
  fresh?: boolean;
  // 讀線上失敗、改回快取時呼叫，參數是快取當初讀 GitHub 的時間（ISO）。
  onStale?: (iso: string) => void;
}

export interface ReadSource {
  // 預設分支上的 gates.json 或 factory.json。讀不到丟例外。
  // variant 只有 seed 來源看：預覽選哪一種 factory.json（seed/factory/factory-<variant>.json）。真實來源忽略它。
  readDefaultBranchFile?(path: SettingsPath, variant?: string): Promise<DefaultBranchFile>;
  // 設計稿。路徑要過 isDesignPath，不過丟例外。超過 1 MB 丟例外。不進快取。
  readDesignFile?(path: string): Promise<DesignFileResult>;
  // 設計稿資料夾的一層，預設分支。路徑要過 isDesignPath 而且以 / 結尾，不然丟例外。資料夾在前，不截斷。不進快取。
  listDesignDir?(path: string): Promise<DesignDirResult>;
  // 三種任務清單與 getTask 都不回升級與略過的請求（帶 fac-upgrade 或 fac-upgrade-skip 的 issue）。
  listTasks(): Promise<IssueRef[]>;
  // 升級與略過的請求，開的關的都回，依編號。只讀。
  listUpgradeRequests(): Promise<UpgradeRequest[]>;
  // 輪詢用。state=open 的任務，排掉 PR。形狀同 listTasks。
  listOpenTasks(): Promise<IssueRef[]>;
  // 增量清單用。state=closed 且 updated_at 不早於 since（ISO 8601）的任務，排掉 PR。沒有的來源，快取層每次讀完整清單。
  listTasksSince?(since: string): Promise<IssueRef[]>;
  // 輪詢用。讀單筆。
  getTask(number: number): Promise<GetTaskResult>;
  // 預覽用。seed 來源讀的時候略過的那幾筆（hidden_until）。變化檔的 reveal 從這裡把它加回來。真實來源沒有。
  listHiddenTasks?(): Promise<IssueRef[]>;
  // 其中一次讀取失敗就丟例外，不回一半。沒有關係是空陣列，父任務沒有就不帶 parent。
  getRelations(number: number, opts?: ReadOpts): Promise<RawRelations>;
  getTimeline(number: number, opts?: ReadOpts): Promise<TimelineEvent[]>;
  listPulls(onProgress?: OnProgress): Promise<PullInfo[]>;
  getPull(number: number): Promise<PullInfo | undefined>;
  // 單筆讀取用。這一筆任務的 PR：分支是 task/<編號> 的；沒有才回內文寫了關掉這一筆的。結果同 matchPulls(number, 全部 PR)，但不讀全部 PR。
  listPullsForTask(number: number): Promise<PullInfo[]>;
  // 單筆讀取用。這一筆在等誰（它擋住的那幾筆）的編號，由小到大。沒有就是空陣列，讀失敗丟例外。
  getBlocking(number: number): Promise<number[]>;
  getDiff(number: number): Promise<string | undefined>;
  // 預設分支上 specs/ 底下的檔案，疊上未合併的 spec 分支
  listSpecFiles(onProgress?: OnProgress): Promise<SpecFile[]>;
  // 輪詢用。sha 在 known（sha 到內容）裡的不再讀內容。回的 path 與 sha 與 listSpecFiles 一致。
  listSpecFilesLight?(known: ReadonlyMap<string, string>): Promise<SpecFile[]>;
  // 控制台剛寫完規格：手上的規格清單快取作廢，下一次讀到的是新的。沒有快取的來源不實作。
  forgetSpecFiles?(): void;
  // 一份規格檔案的歷史版本，由舊到新，最多 SPEC_VERSION_MAX 版。ref 是 spec/<n> 分支名，沒有就讀預設分支。
  // 只讀。讀不到丟例外，由 server/specs/versions.ts 變成空清單與原因。不進快取。
  readSpecVersions?(path: string, ref?: string): Promise<SpecVersion[]>;
  // 輪詢用。PR 清單照打，細節交給 memo 決定要不要重讀。
  listPullsLight?(memo: PullMemo): Promise<PullInfo[]>;
  // 輪詢用。同 listPullsLight，只讀 state=open。
  listOpenPullsLight?(memo: PullMemo): Promise<PullInfo[]>;
  // 增量讀。最近更新由新到舊往回讀，讀到最後一筆嚴格比 stopBefore 舊的那一頁就停。沒給 stopBefore 就從頭讀完。
  listPullsUpdated?(memo: PullMemo, stopBefore?: string): Promise<PullInfo[]>;
  // PR head commit 上 .factory/evidence/pr-<編號>/ 底下的檔案
  // 給了 commit 只列那一輪的資料夾。
  listEvidence(number: number, commit?: string): Promise<EvidenceFile[]>;
  readEvidence(number: number, path: string): Promise<EvidenceBlob | undefined>;
  // 預設分支的合併佇列。讀不到回 unreadable，不回 off。不進快取。
  getMergeQueue(): Promise<QueueState>;
  // 一個 PR 在合併佇列的經過。讀不到回 unreadable。不進快取。
  // runs：呼叫端已經起好的合併組執行清單，傳了就不再自己讀。沒傳就讀一次。
  getQueueTrail(pull: number, runs?: Promise<MergeGroupRun[]>): Promise<QueueTrail>;
  // 合併組的執行清單，一頁。讀不到回空清單，不丟例外。不進快取。沒有這個方法的來源當作沒有執行清單。
  getMergeGroupRuns?(): Promise<MergeGroupRun[]>;
  // 合併佇列裡通過的檢查各跑了多久，毫秒，新的在前。讀不到丟例外。沒有這個方法的來源當作讀不到。
  getMergeCheckDurations?(): Promise<number[]>;
  // 一個分支的 CI 執行清單，一次請求，新到舊。不含 job。不進快取（快取在 server/history/cache.ts）。只讀。
  listCiRuns?(branch: string): Promise<CiRun[]>;
  // 一次執行的 job。只讀。
  listCiJobs?(runId: number): Promise<CiJob[]>;
  // 一個 PR 的 commit 清單，一次請求，由舊到新。只讀。
  listPullCommits?(pull: number): Promise<PullCommit[]>;
  // 一個 job 的 log 全文。只有使用者展開失敗的 CI 才呼叫。只讀。
  getJobLog?(jobId: number): Promise<string>;
  // 一個 PR 的說明、檔案清單、最新一則要求修改。三讀有一個失敗整個回 unreadable。不進快取。
  getPullDetail(pull: number): Promise<PullDetailResult>;
  // GitHub 最後一次回應（含失敗）給的額度。還沒有、或標頭缺或壞就是 undefined。seed 沒有。
  rateLimit?(): RateInfo | undefined;
}
