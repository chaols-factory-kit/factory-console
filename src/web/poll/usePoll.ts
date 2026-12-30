import { useEffect, useRef, useState } from "react";
import type { Console, PollResponse, Task } from "../../shared/model.ts";
import { parseSeedPollMs, parseSeedPollScript, POLL_INTERVAL_MS } from "../../shared/poll.ts";
import type { RateInfo } from "../../shared/rate.ts";
import { SHOWCASE } from "../showcase/flag.ts";
import { mergePoll, openNumbers } from "./mergePoll.ts";
import { asPollStamp, type PollStamp } from "./stamps.ts";
import { usePageVisible } from "./visibility.ts";

export type PollStatus = "fresh" | "reading" | "stale" | "off";

export interface Stale {
  at: string; // 最後一次成功的 now
  reason: string;
}

export interface PollView {
  status: PollStatus;
  // 還沒有任何一次重讀成功：null，呼叫端用打開那一次的。
  tasks: Task[] | null;
  gaps: PollResponse["gaps"] | null;
  stale: Stale | null;
  lastOk: PollStamp | null; // 最後一次成功讀到的 now（沒有重讀過就是打開那一次的）
  intervalMs: number;
  // 這個 hook 的生命期內有過至少一次成功的重讀。
  polled: boolean;
  // 最後一次成功回應帶的額度；失敗時是 X-GitHub-Reset 的重置時間（remaining 0）。沒有就是 null。
  rate: RateInfo | null;
  // 上一次成功那次請求的 seed 參數（`step=…&seed-script=…`）。GitHub 模式與還沒成功過是空字串。
  seedQuery: string;
}

// 壞的額度丟掉，不丟整個回應。
function parseRate(raw: unknown): RateInfo | null {
  const r = raw as Partial<RateInfo> | null;
  if (r === null || typeof r !== "object") return null;
  if (typeof r.remaining !== "number" || !Number.isFinite(r.remaining)) return null;
  if (typeof r.reset !== "string" || Number.isNaN(Date.parse(r.reset))) return null;
  return { remaining: r.remaining, reset: r.reset };
}

const errorText = (e: unknown): string => (e instanceof Error ? e.message : String(e));

// 「讀到哪」往後推到這次收到的最晚 closed_at，最多推到回應的 now。不往回退。
// 關閉時間在 now 之後的（預覽的初始資料、比 GitHub 慢的筆電時鐘）照它推的話，中間關掉的就要不到了。
function readUpTo(since: string, now: string, gone: PollResponse["gone"]): string {
  let out = since;
  for (const g of gone ?? []) {
    const closed = g.result === "closed" ? g.task?.closed_at : undefined;
    if (closed === undefined) continue;
    const at = Date.parse(closed) > Date.parse(now) ? now : closed;
    if (Date.parse(at) > Date.parse(out)) out = at;
  }
  return out;
}

function parseBody(raw: unknown): PollResponse {
  const b = raw as Partial<PollResponse> | null;
  const gapsOk =
    Array.isArray(b?.gaps) &&
    b.gaps.every(
      (g) => g !== null && typeof g === "object" && (g.key === "specs" || g.key === "traces" || g.key === "queue" || g.key === "gone") && typeof g.reason === "string",
    );
  if (b === null || typeof b !== "object" || typeof b.now !== "string" || !Array.isArray(b.tasks) || !gapsOk) {
    throw new Error("回應讀不懂");
  }
  const { rate: rawRate, ...rest } = b as PollResponse;
  const rate = parseRate(rawRate);
  return { ...rest, gone: Array.isArray(rest.gone) ? rest.gone : [], ...(rate ? { rate } : {}) };
}

// 預覽造失敗：網址的 seed-fail 只把 specs、traces、queue 帶給重讀，其餘丟掉。重讀不帶它，橫幅與「讀不到」會在第一次重讀被換掉。
function seedFailQuery(search: string): string {
  const keep = (new URLSearchParams(search).get("seed-fail") ?? "").split(",").filter((v) => v === "specs" || v === "traces" || v === "queue");
  return keep.length === 0 ? "" : `&seed-fail=${keep.join(",")}`;
}

// 預覽情境 seed-decision：只放行 last、only-wont-do，帶給重讀。重讀不帶它，被拿掉的任務會在第一次重讀回來。
export function seedDecisionQuery(search: string): string {
  const v = new URLSearchParams(search).get("seed-decision");
  return v === "last" || v === "only-wont-do" ? `&seed-decision=${v}` : "";
}

// 首頁每 10 秒重讀一次 /api/poll。只在首頁（active）而且已經 ready（info 不是 null）時跑。
// 請求結束才排下一次；同時只有一個請求；離開首頁中止並取消排程；回首頁立刻發一次。
// 失敗不動 tasks，只記 stale。seed 模式才讀網址的 seed-poll-ms 與 seed-poll-script，GitHub 模式連看都不看。
// readAtOnce 只在 effect 起頭用：為真就馬上讀，不等一個間隔。它不是 effect 的依賴，改它不會取消也不會重排排程。
// waitFirst 為真：停掉再開始時也等一個間隔，不馬上讀（手機任務頁剛知道那一筆在佇列裡，手上的資料是新的）。
// tasks 是 /api/load 的全部任務，合併的起點（mergePoll）。請求帶 open= 手上算開著的編號。
// closedSince 為真（已完成頁）：多帶 closed_since=，拿回「讀到哪」之後關掉的任務。起始是打開時的 now；
// 回應有 gone 缺口就不推，下一次再要。它從假變真而且 readAtOnce 為真：馬上讀一次。
export function usePoll(input: {
  active: boolean;
  info: Console | null;
  search?: string;
  readAtOnce?: boolean;
  waitFirst?: boolean;
  tasks?: Task[] | null;
  closedSince?: boolean;
}): PollView {
  const { active, info } = input;
  const initialRef = useRef<Task[] | null>(null);
  initialRef.current = input.tasks ?? null;
  const known = useRef<Map<number, Task> | null>(null);
  const readAtOnce = useRef(false);
  readAtOnce.current = input.readAtOnce ?? false;
  const waitFirst = useRef(false);
  waitFirst.current = input.waitFirst ?? false;
  const wantClosed = useRef(false);
  wantClosed.current = input.closedSince ?? false;
  const closedMark = useRef<string | null>(null);
  // 正在讀的那一次沒帶 closed_since，卻被要求「馬上讀」：它回來就接著讀。
  const readNext = useRef(false);
  const sentClosed = useRef(false);
  const search = input.search ?? globalThis.location?.search ?? "";
  const seed = info?.source === "seed";
  const intervalMs = seed ? parseSeedPollMs(search) : POLL_INTERVAL_MS;
  const script = seed ? parseSeedPollScript(search) : null;
  const ready = info !== null;
  const openedNow = info === null ? null : asPollStamp(info.now);

  const [data, setData] = useState<{ tasks: Task[]; gaps: PollResponse["gaps"]; now: PollStamp; seedQuery: string } | null>(null);
  const [rate, setRate] = useState<RateInfo | null>(null);
  const [stale, setStale] = useState<Stale | null>(null);
  const [reading, setReading] = useState(false);
  const lastOk = useRef<PollStamp | null>(null);
  const leftHome = useRef(false);
  const step = useRef(0);
  const visible = usePageVisible();
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  const controls = useRef<{ pause: () => void; resume: () => void; readNow: () => void } | null>(null);

  useEffect(() => {
    // 展示版：快照 15 分鐘才變，不輪詢，頁面載入時讀一次就夠。
    if (SHOWCASE || !active || !ready) return;
    let stopped = false;
    let timer: number | undefined;
    let ctl: AbortController | null = null;

    const schedule = (): void => {
      if (!visibleRef.current) return;
      timer = window.setTimeout(() => void run(), intervalMs);
    };
    const run = async (): Promise<void> => {
      if (ctl !== null || stopped) return;
      const mine = new AbortController();
      ctl = mine;
      step.current += 1;
      readNext.current = false;
      setReading(true);
      try {
        known.current ??= new Map((initialRef.current ?? []).map((t) => [t.number, t]));
        const seedQ = seed ? `&step=${step.current}${script === null ? "" : `&seed-script=${encodeURIComponent(script)}`}` : "";
        const failQ = seed ? seedFailQuery(search) + seedDecisionQuery(search) : "";
        const since = wantClosed.current ? (closedMark.current ?? openedNow) : null;
        sentClosed.current = since !== null;
        const sinceQ = since === null ? "" : `&closed_since=${encodeURIComponent(since)}`;
        const url = `/api/poll?open=${openNumbers(known.current).join(",")}${sinceQ}${seedQ}${failQ}`;
        const query = seedQ.slice(1);
        const res = await fetch(url, { signal: mine.signal });
        if (!res.ok) {
          const reset = res.headers.get("X-GitHub-Reset");
          if (reset !== null && !stopped) {
            const limited = parseRate({ remaining: 0, reset });
            if (limited) setRate(limited);
          }
          const text = await res.text().catch(() => "");
          throw new Error(text === "" ? `HTTP ${res.status}` : text);
        }
        let body: PollResponse;
        try {
          body = parseBody(await res.json());
        } catch (e) {
          throw e instanceof SyntaxError ? new Error("回應讀不懂") : e;
        }
        if (stopped) return;
        const stamp = asPollStamp(body.now);
        lastOk.current = stamp;
        // 沒帶 closed_since 的那幾次不推：別頁收到的關掉任務，不代表更早開了又關的都拿到了。
        if (since !== null && !body.gaps.some((g) => g.key === "gone")) closedMark.current = readUpTo(since, body.now, body.gone);
        setData({ tasks: mergePoll(body, known.current), gaps: body.gaps, now: stamp, seedQuery: query });
        setRate(body.rate ?? null);
        setStale(null);
      } catch (e) {
        if (stopped || mine.signal.aborted) return;
        setStale({ at: lastOk.current ?? openedNow ?? "", reason: errorText(e) });
      } finally {
        if (ctl === mine) ctl = null;
        if (!stopped) {
          setReading(false);
          if (readNext.current && visibleRef.current) void run();
          else schedule();
        }
      }
    };

    // 分頁看不見：不暫停到的東西只有計時器，進行中的請求照讀完（不中止）。
    controls.current = {
      pause: () => window.clearTimeout(timer),
      resume: () => {
        if (stopped || ctl !== null) return;
        window.clearTimeout(timer);
        void run();
      },
      readNow: () => {
        if (stopped || !visibleRef.current) return;
        if (ctl !== null) {
          readNext.current = !sentClosed.current;
          return;
        }
        window.clearTimeout(timer);
        void run();
      },
    };

    if (!visibleRef.current) {
      leftHome.current = false; // 看得見的時候 resume 會馬上讀
    } else if ((leftHome.current && !waitFirst.current) || readAtOnce.current) {
      leftHome.current = false;
      void run();
    } else {
      schedule();
    }
    return () => {
      controls.current = null;
      stopped = true;
      leftHome.current = true;
      window.clearTimeout(timer);
      ctl?.abort();
      setReading(false);
    };
  }, [active, ready, seed, script, intervalMs, openedNow]);

  // 在接重讀的頁之間走進已完成頁，上面的 effect 不重跑：這裡補那一次「馬上讀」。
  // 寫在上面的 effect 後面：它剛重跑而且已經在讀（帶了 closed_since）的話，readNow 什麼都不做。
  const wasClosed = useRef(input.closedSince ?? false);
  useEffect(() => {
    const was = wasClosed.current;
    wasClosed.current = input.closedSince ?? false;
    if (!was && wantClosed.current && readAtOnce.current) controls.current?.readNow();
  }, [input.closedSince]);

  // 切換只動計時器，不重建上面的 effect（重建會中止進行中的請求）。
  const wasVisible = useRef(visible);
  useEffect(() => {
    if (wasVisible.current === visible) return;
    wasVisible.current = visible;
    if (visible) controls.current?.resume();
    else controls.current?.pause();
  }, [visible]);

  const status: PollStatus = !active ? "off" : reading ? "reading" : stale !== null ? "stale" : "fresh";
  return {
    status,
    tasks: data?.tasks ?? null,
    gaps: data?.gaps ?? null,
    stale,
    lastOk: data?.now ?? openedNow,
    intervalMs,
    polled: data !== null,
    rate,
    seedQuery: data?.seedQuery ?? "",
  };
}
