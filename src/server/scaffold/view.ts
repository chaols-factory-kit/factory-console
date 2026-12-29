// 現在是哪一種升級狀態。純函式，讀取路由與送出路由共用。
// 推導表與升級卡的條件見 specs/scaffold-diff/design.md 6.1。控制台不存狀態，每一次重算。
import {
  UPGRADE_CONFIRM_LABEL,
  UPGRADE_LABEL,
  UPGRADE_SKIP_LABEL,
  type ScaffoldCard,
  type ScaffoldVersion,
  type ScaffoldView,
} from "../../shared/scaffold-diff.ts";
import type { UpgradeDiff, UpgradeFile, UpgradeJob } from "../local/scaffold-upgrade.ts";
import type { UpgradeRequest } from "../source/types.ts";

export interface ViewInput {
  file: UpgradeFile;
  // 工廠裝的 commit。讀不到是 null。
  installed: string | null;
  requests: { ok: true; list: readonly UpgradeRequest[] } | { ok: false; reason: string };
}

// 一長一短時比字首。
const same = (a: string, b: string): boolean => a.startsWith(b) || b.startsWith(a);

// 版本從任務標題認：第一個 7 到 40 位的十六進位字串。
const versionOf = (title: string): string | null => /\b[0-9a-f]{7,40}\b/.exec(title)?.[0] ?? null;

interface Requests {
  all: readonly UpgradeRequest[];
  upgrades: UpgradeRequest[];
  skips: UpgradeRequest[];
}

// 兩個標籤都帶的算略過，跟派工一樣。
function split(all: readonly UpgradeRequest[]): Requests {
  const skips = all.filter((r) => r.labels.includes(UPGRADE_SKIP_LABEL));
  return { all, skips, upgrades: all.filter((r) => r.labels.includes(UPGRADE_LABEL) && !skips.includes(r)) };
}

const isVersion = (r: UpgradeRequest, target: string): boolean => {
  const v = versionOf(r.title);
  return v !== null && same(v, target);
};

// 這一版有沒有開著的升級或略過任務。兩個標籤都帶的算略過。
export function hasOpenRequest(
  all: readonly UpgradeRequest[],
  label: typeof UPGRADE_LABEL | typeof UPGRADE_SKIP_LABEL,
  target: string,
): boolean {
  const { upgrades, skips } = split(all);
  return (label === UPGRADE_LABEL ? upgrades : skips).some((r) => r.state === "open" && isVersion(r, target));
}

const openTask = (requests: Requests, number: number): UpgradeRequest | undefined =>
  requests.all.find((r) => r.number === number && r.state === "open");

// 停下來等確認、任務開著、還沒確認的那一筆。
function awaitingConfirm(job: UpgradeJob | null, requests: Requests): boolean {
  if (job?.state !== "waiting-owner") return false;
  const task = openTask(requests, job.issue);
  return task !== undefined && !task.labels.includes(UPGRADE_CONFIRM_LABEL);
}

function cardOf({ job, latest }: UpgradeFile, installed: string | null, requests: Requests): ScaffoldCard | null {
  if (!job?.target || installed === null) return null;
  const { issue, target, why } = job;
  if (job.state !== "stopped" && !awaitingConfirm(job, requests)) return null;
  if (requests.skips.some((r) => r.number > issue && isVersion(r, target))) return null;
  if (same(installed, target)) return null;
  if (latest !== null && !same(target, latest)) return null;
  if (job.state === "stopped" && requests.upgrades.some((r) => r.number > issue)) return null;
  return { issue, state: job.state === "stopped" ? "stopped" : "waiting-owner", why };
}

// 略過任務的內文：每一項改動一行 `- <標題>`。
const skippedTitles = (body: string): Set<string> =>
  new Set(body.split("\n").flatMap((line) => (line.startsWith("- ") ? [line.slice(2).trim()] : [])));

type OpenState = Extract<ScaffoldView, { changes: unknown }>["state"];

// 推導表第 5 到 12 列。job 只在它的目標是最新版時算數。
function stateOf(diff: UpgradeDiff, job: UpgradeJob | null, requests: Requests): OpenState {
  const latest = diff.latest.commit;
  const task = job ? openTask(requests, job.issue) : undefined;

  if (job?.state === "waiting-owner" && task?.labels.includes(UPGRADE_CONFIRM_LABEL)) return "upgrading";

  const newest = (list: UpgradeRequest[]) => Math.max(0, ...list.filter((r) => isVersion(r, latest)).map((r) => r.number));
  if (newest(requests.skips) > Math.max(newest(requests.upgrades), job?.issue ?? 0)) return "skipped";

  // 派工還沒接的升級任務。
  if (requests.upgrades.some((r) => r.state === "open" && r.number !== job?.issue && isVersion(r, latest))) return "upgrading";
  if (job?.state === "merging") return "upgrading";
  if (task && (job?.state === "upgrading" || job?.state === "waiting-ci")) return "upgrading";
  if (task && job?.state === "waiting-owner") return "waiting-owner";
  if (job?.state === "stopped") return "stopped";

  // 出了更新的版本但沒有新的改動，不重新提醒。
  const [last] = [...requests.skips].sort((a, b) => b.number - a.number);
  if (last && !requests.upgrades.some((r) => r.number > last.number)) {
    const seen = skippedTitles(last.body);
    if (diff.changes.every((c) => seen.has(c.title.trim()))) return "skipped";
  }
  return "available";
}

export function buildScaffoldView({ file, installed, requests }: ViewInput): ScaffoldView {
  // 升級任務讀不到，卡片的條件就判不出來。
  const found = requests.ok ? split(requests.list) : null;
  const card = found ? cardOf(file, installed, found) : null;
  const failed = (reason: string, checkedAt: string | null): ScaffoldView => ({ ok: false, reason, checkedAt, card });

  if (!file.diff.ok) return failed(file.diff.reason, file.diff.checkedAt);
  const diff = file.diff.value;
  const { checkedAt, current, latest } = diff;
  if (!requests.ok) return failed(`讀不到 GitHub：${requests.reason}`, checkedAt);
  if (installed === null) return failed("讀不到這座工廠裝的版本", checkedAt);

  const job = file.job?.target && same(file.job.target, latest.commit) ? file.job : null;
  const upToDate = (at: ScaffoldVersion, newerExists: boolean): ScaffoldView => ({
    ok: true,
    state: "latest",
    checkedAt,
    installed: at,
    newerExists,
    card,
  });
  if (same(installed, latest.commit) || job?.state === "merged") return upToDate(latest, false);
  if (!same(installed, current.commit)) return failed("工廠換過版本，派工還沒重查", checkedAt);
  if (diff.upToDate || diff.changes.length === 0) return upToDate(current, true);

  const mine = split(requests.list);
  const state = stateOf(diff, job, mine);
  const stopped = state === "waiting-owner" || state === "stopped";
  return {
    ok: true,
    state,
    checkedAt,
    current,
    latest,
    changes: diff.changes,
    checks: diff.checks,
    why: stopped ? (job?.why ?? null) : null,
    confirmIssue: job && awaitingConfirm(job, mine) ? job.issue : null,
    card,
  };
}
