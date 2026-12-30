import type { PlansResponse, SubmitBody } from "../shared/annotate.ts";
import type { HistoryResponse } from "../shared/history.ts";
import type { ContainersResult, EventResult, SpecVersionsResponse, StandingRuns } from "../shared/model.ts";
import type { PullDetailResponse } from "../shared/pull-detail.ts";
import type { QueueTrail } from "../shared/queue.ts";
import type { RunLogResult, RunsResult } from "../shared/run-log.ts";
import type { RoundAtResult } from "../shared/run-position.ts";
import type { RunRecordResult } from "../shared/run-record.ts";
import { isRemoved } from "./showcase/Removed.tsx";

// 展示版的快照沒收這一條路徑：404，內容是 {removed}。不是讀 Docker 失敗。
export class ContainersRemovedError extends Error {
  constructor() {
    super("展示版不提供");
  }
}

// 取一筆任務的容器。只送任務編號，不送任何別的東西。
// 讀不到（網路、HTTP 錯誤、回應讀不懂）一律丟錯，由呼叫端決定畫面怎麼標。
export async function fetchContainers(number: number, opts: { fetch?: typeof fetch } = {}): Promise<ContainersResult> {
  const doFetch = opts.fetch ?? fetch;
  const res = await doFetch(`/api/tasks/${number}/containers`);
  if (res.status === 404) {
    const body: unknown = await res.json().catch(() => null);
    if (isRemoved(body)) throw new ContainersRemovedError();
  }
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const body = (await res.json()) as Partial<ContainersResult> | null;
  if (body?.status === "ok" && Array.isArray(body.containers)) return body as ContainersResult;
  if (body?.status === "unreadable" && typeof body.reason === "string") return body as ContainersResult;
  throw new Error("回應讀不懂");
}

// 存下來的輪。只送任務編號。讀不到（網路、HTTP 錯誤、回應讀不懂）丟錯，由呼叫端寫原因，不寫成沒有。
export async function fetchRuns(number: number, opts: { fetch?: typeof fetch } = {}): Promise<RunsResult> {
  const doFetch = opts.fetch ?? fetch;
  const res = await doFetch(`/api/tasks/${number}/runs`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const body = (await res.json()) as Partial<RunsResult> | null;
  if (body?.status === "ok" && Array.isArray(body.runs)) return body as RunsResult;
  if (body?.status === "unreadable" && typeof body.reason === "string") return body as RunsResult;
  throw new Error("回應讀不懂");
}

// 一輪的 log。只送任務編號與第幾輪。
export async function fetchRunLog(number: number, n: number, opts: { fetch?: typeof fetch } = {}): Promise<RunLogResult> {
  const doFetch = opts.fetch ?? fetch;
  const res = await doFetch(`/api/tasks/${number}/runs/${n}/log`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const body = (await res.json()) as Partial<RunLogResult> | null;
  if (body?.status === "ok" && Array.isArray(body.lines)) return body as RunLogResult;
  if (body?.status === "empty" || body?.status === "none") return body as RunLogResult;
  if (body?.status === "unreadable" && typeof body.reason === "string") return body as RunLogResult;
  throw new Error("回應讀不懂");
}

// 一輪的合成紀錄。只送任務編號與第幾輪兩個整數。讀不到（網路、HTTP 錯誤含 404、回應讀不懂）丟錯，不當成空的。
export async function fetchRunRecord(number: number, n: number, opts: { fetch?: typeof fetch } = {}): Promise<RunRecordResult> {
  const doFetch = opts.fetch ?? fetch;
  const res = await doFetch(`/api/tasks/${number}/runs/${n}/record`);
  if (res.status === 404) throw new Error("沒有這一輪");
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const body = (await res.json()) as Partial<RunRecordResult> | null;
  if (body?.status === "ok" && typeof (body as { record?: unknown }).record === "object" && (body as { record?: unknown }).record !== null) {
    return body as RunRecordResult;
  }
  if ((body?.status === "no-record" || body?.status === "unreadable") && typeof body.reason === "string") return body as RunRecordResult;
  throw new Error("回應讀不懂");
}

// 指定的一輪（帶位置的網址）。只送任務編號與輪的 key。讀不到（網路、HTTP 錯誤、回應讀不懂）丟錯。
export async function fetchRoundAt(number: number, key: string, opts: { fetch?: typeof fetch } = {}): Promise<RoundAtResult> {
  const doFetch = opts.fetch ?? fetch;
  const res = await doFetch(`/api/tasks/${number}/rounds/${encodeURIComponent(key)}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const body = (await res.json()) as { status?: unknown; record?: unknown; reason?: unknown } | null;
  if (body?.status === "ok" && typeof body.record === "object" && body.record !== null) return body as RoundAtResult;
  if (body?.status === "gone") return body as RoundAtResult;
  if (body?.status === "unreadable" && typeof body.reason === "string") return body as RoundAtResult;
  throw new Error("回應讀不懂");
}

// 合併佇列的經過。只送任務編號。讀不到（網路、HTTP 錯誤、回應讀不懂）丟錯，由呼叫端標成讀取失敗。
export async function fetchQueueTrail(number: number, opts: { fetch?: typeof fetch } = {}): Promise<QueueTrail> {
  const doFetch = opts.fetch ?? fetch;
  // 預覽情境：網址的 seed-fail 含 queue 才帶開關。server 只在 seed 模式才讀它。
  const failing = (new URLSearchParams(globalThis.location?.search ?? "").get("seed-fail") ?? "").split(",").includes("queue");
  const res = await doFetch(`/api/tasks/${number}/queue${failing ? "?seed-fail=queue" : ""}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const body = (await res.json()) as Partial<QueueTrail> | null;
  if (body?.status === "ok" && Array.isArray(body.events)) return body as QueueTrail;
  if (body?.status === "unreadable" && typeof body.reason === "string") return body as QueueTrail;
  throw new Error("回應讀不懂");
}

// 實作站的 PR 細節。只送任務編號。讀不到（網路、HTTP 錯誤、回應讀不懂）丟錯，由 hook 變成每個 PR 的讀不到。
export async function fetchPullDetail(number: number, opts: { fetch?: typeof fetch } = {}): Promise<PullDetailResponse> {
  const doFetch = opts.fetch ?? fetch;
  // 預覽情境：網址的 seed-fail 含 pull-detail 才帶開關。server 只在 seed 模式才讀它。
  const failing = (new URLSearchParams(globalThis.location?.search ?? "").get("seed-fail") ?? "").split(",").includes("pull-detail");
  const res = await doFetch(`/api/tasks/${number}/pull-detail${failing ? "?seed-fail=pull-detail" : ""}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const body = (await res.json()) as Partial<PullDetailResponse> | null;
  if (Array.isArray(body?.pulls)) return body as PullDetailResponse;
  throw new Error("回應讀不懂");
}

// 規格檔案的歷史版本。只讀。讀不到（網路、HTTP 錯誤、回應讀不懂）丟錯；server 讀不到歷史是 200 加空清單與原因。
export async function fetchSpecVersions(feature: string, file: string, opts: { fetch?: typeof fetch } = {}): Promise<SpecVersionsResponse> {
  const doFetch = opts.fetch ?? fetch;
  const res = await doFetch(`/api/specs/${encodeURIComponent(feature)}/versions/${encodeURIComponent(file)}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const body = (await res.json()) as Partial<SpecVersionsResponse> | null;
  if (Array.isArray(body?.versions)) return body as SpecVersionsResponse;
  throw new Error("回應讀不懂");
}

// 預覽情境：網址的 seed-fail 只把 queue、history 帶給歷史路由，seed-history-slow 只帶數字。server 只在 seed 模式才讀。
function historyQuery(): string {
  const params = new URLSearchParams(globalThis.location?.search ?? "");
  const fail = (params.get("seed-fail") ?? "").split(",").filter((v) => v === "queue" || v === "history");
  const slow = params.get("seed-history-slow") ?? "";
  const parts = [...(fail.length > 0 ? [`seed-fail=${fail.join(",")}`] : []), ...(/^\d+$/.test(slow) ? [`seed-history-slow=${slow}`] : [])];
  return parts.length === 0 ? "" : `?${parts.join("&")}`;
}

// 完整歷史。只送任務編號。讀不到（網路、HTTP 錯誤含 404、回應讀不懂）丟錯。
export async function fetchHistory(number: number, opts: { fetch?: typeof fetch } = {}): Promise<HistoryResponse> {
  const doFetch = opts.fetch ?? fetch;
  const res = await doFetch(`/api/tasks/${number}/history${historyQuery()}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const body = (await res.json()) as Partial<HistoryResponse> | null;
  if (Array.isArray(body?.entries) && Array.isArray(body?.failed)) return body as HistoryResponse;
  throw new Error("回應讀不懂");
}

// 失敗的 CI job 的那幾行 log。只在使用者展開一個失敗的 CI 時呼叫。id 必須是純數字，讀不到丟錯。
export async function fetchCiFailure(jobId: string, opts: { fetch?: typeof fetch } = {}): Promise<string[]> {
  if (!/^\d+$/.test(jobId)) throw new Error("job 編號不合法");
  const doFetch = opts.fetch ?? fetch;
  const res = await doFetch(`/api/ci/jobs/${jobId}/failure`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const body = (await res.json()) as { lines?: unknown } | null;
  if (Array.isArray(body?.lines)) return body.lines.filter((l): l is string => typeof l === "string");
  throw new Error("回應讀不懂");
}

// 站內時間：只讀的 GET，不帶任何東西。讀不到一律丟錯，由呼叫端放 null。
export async function fetchStandingRuns(opts: { fetch?: typeof fetch } = {}): Promise<StandingRuns> {
  const doFetch = opts.fetch ?? fetch;
  const res = await doFetch("/api/standing/runs");
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const body = (await res.json()) as Partial<StandingRuns> | null;
  if (typeof body?.ok === "boolean" && Array.isArray(body.runs) && typeof body.typical === "object" && body.typical !== null) {
    return body as StandingRuns;
  }
  throw new Error("回應讀不懂");
}

// 標註畫面的方案清單。讀不到（網路、HTTP 錯誤、回應讀不懂）一律丟錯，由呼叫端標成讀取失敗。
export async function getPlans(feature: string, opts: { fetch?: typeof fetch } = {}): Promise<PlansResponse> {
  const doFetch = opts.fetch ?? fetch;
  const res = await doFetch(`/api/specs/${encodeURIComponent(feature)}/plans`);
  if (!res.ok) throw new Error(`HTTP ${res.status}：${(await res.text().catch(() => "")).slice(0, 300)}`);
  const body = (await res.json()) as Partial<PlansResponse> | null;
  if (body && Array.isArray(body.plans) && typeof body.origin === "string") return body as PlansResponse;
  throw new Error("回應讀不懂");
}

// 送出標註：截圖、commit 圖、留言、退回 requirements 都在 server。失敗原樣交給畫面。
export function submitAnnotations(feature: string, body: SubmitBody, opts: SendOptions = {}): Promise<EventResult> {
  return sendAction(`/api/specs/${encodeURIComponent(feature)}/annotate`, body, opts);
}

export interface SendOptions {
  fetch?: typeof fetch;
  // 送出中的開關。送出前 true，結束後 false。
  onPending?: (pending: boolean) => void;
  // 頁面網址的 search。測試注入；沒給就讀 window.location.search。
  search?: string;
}

const SEED_ACTION_VALUES = ["ok", "fail", "slow", "queued", "enqueued"];

// 預覽造動作結果：頁面網址的 seed-action 只放行這幾個值，原樣帶給請求。server 只在 seed 模式才看。
function withSeedAction(path: string, search: string): string {
  const v = new URLSearchParams(search).get("seed-action");
  if (v === null || !SEED_ACTION_VALUES.includes(v)) return path;
  return `${path}${path.includes("?") ? "&" : "?"}seed-action=${v}`;
}

function isResult(x: unknown): x is EventResult {
  if (typeof x !== "object" || x === null) return false;
  const r = x as Record<string, unknown>;
  return r.ok === true || (r.ok === false && typeof r.error === "string");
}

// 一律同源、一律 JSON。失敗原樣交給畫面，畫面維持送出前的樣子。
// HTTP 錯誤、網路斷掉、回應讀不出來，一律當失敗。
export async function sendAction(path: string, body: unknown, opts: SendOptions = {}): Promise<EventResult> {
  if (!path.startsWith("/") || path.startsWith("//")) return { ok: false, error: "只能送給同一個來源" };
  const doFetch = opts.fetch ?? fetch;
  opts.onPending?.(true);
  try {
    const search = opts.search ?? (typeof window === "undefined" ? "" : window.location.search);
    const res = await doFetch(withSeedAction(path, search), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const text = await res.text();
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      return { ok: false, status: res.status, error: `回應不是 JSON：${text.slice(0, 500)}` };
    }
    if (isResult(parsed)) {
      // HTTP 不是 2xx 卻說成功，不信。
      if (parsed.ok && !res.ok) return { ok: false, status: res.status, error: text.slice(0, 500) };
      return parsed;
    }
    return { ok: false, status: res.status, error: `回應讀不懂：${text.slice(0, 500)}` };
  } catch (e) {
    return { ok: false, error: `送不出去：${e instanceof Error ? e.message : String(e)}` };
  } finally {
    opts.onPending?.(false);
  }
}
