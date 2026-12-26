// 一次 /api/poll 打 GitHub 的預算。數字只定義在這裡，測試與文件引用這裡。
// 規格：specs/github-budget/design.md 6.3。

// 每一輪讀一次合併佇列：GraphQL 清單 1、預設分支的 ruleset 1（getMergeQueue，specs/merge-queue-visible 1.1）。
// 經過（getQueueTrail）只在詳細頁與「停在驗證關卡、PR 開著、沒排在佇列」的任務讀，固定資料裡沒有那種任務。
export const QUEUE_READS = 2;

// 暖的一次（memo 已暖、資料不放開著的 PR）：repo、tree、spec 分支查詢、issues 一頁、pulls 一頁，加佇列。
export const WARM_POLL_BUDGET = 6 + QUEUE_READS;

// 一頁最多 100 筆（github.ts 的 PER_PAGE）。沒有資料也要讀一頁。
const PER_PAGE = 100;
const pages = (n: number): number => Math.max(1, Math.ceil(n / PER_PAGE));

export interface PollFixtureSize {
  issues: number;
  pulls: number;
  specBlobs: number;
}

// 冷的一次（新的 createMemo()）。照 github.ts 現況：
//   規格：repo 1 + tree 1 + 每個檔案內容 1 + spec 分支查詢 1（overlaySpecBranches 的 GraphQL，每 100 條一次）
//         + 每個沒確認過的 spec 分支 head 一次 compare（這裡的固定資料沒有 spec 分支，是 0）
//   任務：issues 頁數 + 每筆任務時間線 1 頁
//   PR：pulls 頁數 + 每個 PR 4 次（reviews、comments、check-runs、status）
export function coldPollBudget(fixture: PollFixtureSize): number {
  const specs = 1 + 1 + fixture.specBlobs + 1;
  const tasks = pages(fixture.issues) + fixture.issues;
  const pulls = pages(fixture.pulls) + 4 * fixture.pulls;
  return specs + tasks + pulls + QUEUE_READS;
}

// 暖的一次，資料裡有開著的 PR：開著的 PR 的細節不進 memo，每次重讀那 4 次。
// 底數用實測校正：暖的平常次數是 5（repo、tree、spec 分支查詢、issues、pulls），不是設計寫的 4。
const WARM_BASE = 5 + QUEUE_READS;
export function warmPollBudgetWithOpen(openPulls: number): number {
  return WARM_BASE + 4 * openPulls;
}

// 暖的一次，上限隨 issues 筆數：WARM_POLL_BUDGET 是照 issues 一頁算的，超過 100 筆的第 2 頁起每頁多一次。
// 356 筆是 4 頁，5 + 3 = 8。沒有開著的 PR 的情況。
export function warmPollBudgetForIssues(issues: number): number {
  return WARM_BASE + pages(issues) - 1;
}

// 開著的版本（poll-open-only 6.3）。暖的一輪：
//   兩份開著的清單（任務、PR 各一頁）
//   規格 3 次（repo、tree、spec 分支查詢）
//   開著的 PR 的細節每個 4 次
//   消失的每筆任務：單筆 1、時間線 1，它的每個 PR 5 次（單筆 1 加細節 4）
// 開著的與消失的都不超過一頁（100 筆）。已關的筆數不在公式裡，這就是「不隨歷史長」。
export const OPEN_LISTS = 2;
export const OPEN_SPEC_READS = 3;
export const GONE_TASK_READS = 2;
export const GONE_PULL_READS = 5;

export interface OpenPollSize {
  openPulls: number;
  vanished?: number;
  vanishedPulls?: number;
}

// 只算清單與消失的任務的讀取（需求 3.1 的「4 個」那一種算法）。
export function openListBudget(size: Pick<OpenPollSize, "vanished" | "vanishedPulls">): number {
  return OPEN_LISTS + (size.vanished ?? 0) * GONE_TASK_READS + (size.vanishedPulls ?? 0) * GONE_PULL_READS;
}

// 整輪：清單、消失的，加上規格與開著的 PR 細節（沿用既有的數字）。
export function warmOpenPollBudget(size: OpenPollSize): number {
  return openListBudget(size) + OPEN_SPEC_READS + QUEUE_READS + 4 * size.openPulls;
}

export interface OverBudget {
  count: number;
  budget: number;
  paths: string[];
}

// calls 是每次 request(route) 記下的 route。沒超標回 null；超標回打了幾次、預算幾次、每條 route 各幾次。
export function overPollBudget(calls: string[], budget: number): OverBudget | null {
  if (calls.length <= budget) return null;
  const counts = new Map<string, number>();
  for (const c of calls) counts.set(c, (counts.get(c) ?? 0) + 1);
  const paths = [...counts].map(([route, n]) => `${route} × ${n}`);
  return { count: calls.length, budget, paths };
}
