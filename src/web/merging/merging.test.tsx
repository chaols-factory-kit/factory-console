// @vitest-environment jsdom
// 合併中那一行放在哪裡、按鈕怎麼換掉與回來（specs/merging-line/design.md 第 6 節）。
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { PullRequest, Task } from "../../shared/model.ts";
import { deriveSeverity } from "../../shared/severity.ts";
import { OK_HOLD_MS } from "../actions/common.tsx";
import { Merge } from "../actions/Merge.tsx";
import { applyQueuedLocal, clearQueuedLocal, LOCAL_MARK_MS, releaseSeenQueued, useQueuedLocal } from "../actions/queuedLocal.ts";
import { returnTargetOf, stepBackOf, StepBack } from "../actions/StepBack.tsx";
import { clearSentDecisions } from "../actions/sentDecision.ts";
import { RefreshTaskContext, type RefreshTask } from "../feedback/RefreshTask.tsx";
import { GateSettingsContext } from "../settings/GateSettingsContext.tsx";
import { all, settings } from "../settings/gateTestKit.tsx";
import { MobileReview } from "../mobile/MobileReview.tsx";
import { MobileVerify } from "../mobile/MobileVerify.tsx";
import { LiveAgeProvider, type LiveAgeValue } from "../nav/LiveAgeContext.tsx";
import { ReviewGateActions, VerifyGateActions } from "../task/ActionDock.tsx";
import { Verify } from "../task/stations/Verify.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { TestShell } from "../testing.tsx";
import { clearBlocked, markBlocked, settleBlocked } from "./blocked.ts";

beforeAll(() => {
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  clearSentDecisions();
  clearBlocked();
  clearQueuedLocal();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

const NOW = "2026-12-04T12:00:00Z";
const QUEUE = { position: 1, state: "QUEUED", enqueued_at: "2026-12-04T11:55:00Z", typical: { min: 6, max: 9 } };
const FULL = "合併中，第 1 位，已經 5 分鐘，平常 6 到 9 分鐘";

function pull(n: number, over: Partial<PullRequest> = {}): PullRequest {
  return {
    number: n,
    state: "open",
    ci: "success",
    head_sha: `sha${n}`,
    risk_note: { body: "## 程式檢查結果 — abc\n第一點", at: "2026-12-04T09:00:00Z", commit: `sha${n}` },
    evidence: { body: `## 證據 — ${n}\n證據內文`, at: "2026-12-04T10:00:00Z", commit: `sha${n}` },
    evidence_valid: true,
    reviews: [],
    ...over,
  } as unknown as PullRequest;
}

const queued = (n: number, over: Partial<PullRequest> = {}): PullRequest => pull(n, { queue: QUEUE, ...over });

function task(pulls: PullRequest[], label = "fac-evidence"): Task {
  return {
    number: 7,
    title: "t",
    body: "",
    state: "open",
    status_labels: [label],
    kind_labels: [],
    gate_labels: [],
    line: { stations: [], waiting: [], waiting_items: [], previous_state: "fac-in-pr", anomaly: null },
    label_events: [],
    place: { box: label === "fac-evidence" ? "驗證關卡" : "審查關卡", state: "waiting", since: "2026-12-04T10:00:00Z" },
    pulls,
    severity: deriveSeverity(["fac-sev-normal"]),
  } as unknown as Task;
}

const live = (serverNow: string): LiveAgeValue => ({ show: false, now: serverNow, serverNow, lastOk: null, reading: false, stale: null });

async function mount(node: ReactNode, opts: { now?: string; refresh?: RefreshTask } = {}) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  const render = async (n: ReactNode, now = opts.now ?? NOW): Promise<void> => {
    await act(async () => {
      root.render(
        <TestShell>
          <LiveAgeProvider value={live(now)}>
            <RefreshTaskContext.Provider value={opts.refresh ?? (() => Promise.resolve())}>{n}</RefreshTaskContext.Provider>
          </LiveAgeProvider>
        </TestShell>,
      );
    });
  };
  await render(node);
  return { host, render };
}

const lines = (host: Element): string[] => [...host.querySelectorAll('[data-merging] [role="status"]')].map((e) => e.textContent ?? "");
const buttons = (host: Element): string[] => [...host.querySelectorAll("button")].map((b) => (b.textContent ?? "").trim());
const mergeButtons = (host: Element): string[] => buttons(host).filter((t) => t.startsWith("合併 PR"));
const backButtons = (host: Element): string[] => buttons(host).filter((t) => t.includes("退回"));
const button = (host: Element, text: string): HTMLButtonElement | undefined =>
  [...host.querySelectorAll("button")].find((b) => (b.textContent ?? "").trim() === text);

function stubFetch(reply: unknown = { ok: true }): ReturnType<typeof vi.fn> {
  const f = vi.fn(async (url: string) =>
    String(url).includes("evidence-index") ? new Response(JSON.stringify({ files: [] })) : new Response(JSON.stringify(reply)),
  );
  vi.stubGlobal("fetch", f);
  return f;
}

describe("退回的去向", () => {
  it("有 PR 在佇列裡：stepBackOf 與 returnTargetOf 回 null；沒有 queue 照舊", () => {
    expect(returnTargetOf(task([queued(11)]))).toBeNull();
    expect(stepBackOf(task([queued(11)]))).toBeNull();
    expect(returnTargetOf(task([pull(11)]))).not.toBeNull();
    expect(stepBackOf(task([pull(11)]))).not.toBeNull();
  });
});

describe("驗證關卡的按鈕列", () => {
  it("在佇列裡：沒有合併鈕、沒有「退回」、沒有「一次只作用在」，寫完整那一行", async () => {
    stubFetch();
    const m = await mount(<VerifyGateActions task={task([queued(11)])} />);
    expect(mergeButtons(m.host)).toEqual([]);
    expect(backButtons(m.host)).toEqual([]);
    expect(m.host.textContent).not.toContain("一次只作用在");
    expect(lines(m.host)).toEqual([FULL]);
  });

  it("沒有證據而在佇列裡的 PR 也寫那一行", async () => {
    stubFetch();
    const m = await mount(<VerifyGateActions task={task([queued(11, { evidence: null, evidence_valid: false })])} />);
    expect(lines(m.host)).toEqual([FULL]);
    expect(m.host.textContent).not.toContain("沒有證據，不能合併");
  });

  it("兩個開著的 PR 只換排隊那一個，行首寫 PR 編號；「退回」整筆拿掉", async () => {
    stubFetch();
    const m = await mount(<VerifyGateActions task={task([queued(11), pull(12)])} />);
    expect(mergeButtons(m.host)).toEqual(["合併 PR #12"]);
    expect(backButtons(m.host)).toEqual([]);
    expect(lines(m.host)).toEqual([`PR #11 ${FULL}`]);
    expect(m.host.textContent).toContain("一次只作用在 PR #11");
  });

  it("沒有 queue：跟現在一樣，有合併與退回，沒有那一行", async () => {
    stubFetch();
    const m = await mount(<VerifyGateActions task={task([pull(11)])} />);
    expect(mergeButtons(m.host)).toEqual(["合併 PR #11"]);
    expect(backButtons(m.host)).toEqual(["退回"]);
    expect(lines(m.host)).toEqual([]);
  });

  it("現在往後走，分鐘數跟著變大", async () => {
    stubFetch();
    const t = task([queued(11)]);
    const m = await mount(<Merge task={t} pull={t.pulls[0]!} />);
    expect(lines(m.host)[0]).toContain("已經 5 分鐘");
    await m.render(<Merge task={t} pull={t.pulls[0]!} />, "2026-12-04T12:03:00Z");
    expect(lines(m.host)[0]).toContain("已經 8 分鐘");
  });
});

describe("審查關卡的按鈕列", () => {
  it("在佇列裡：「退回」換成那一行", async () => {
    stubFetch();
    const m = await mount(<ReviewGateActions task={task([queued(11)], "fac-review-flagged")} />);
    expect(backButtons(m.host)).toEqual([]);
    expect(lines(m.host)).toEqual([FULL]);
  });

  it("不在佇列：照舊有「退回」", async () => {
    stubFetch();
    const m = await mount(<ReviewGateActions task={task([pull(11)], "fac-review-flagged")} />);
    expect(backButtons(m.host)).toEqual(["退回"]);
    expect(lines(m.host)).toEqual([]);
  });
});

describe("驗證站，驗證關卡是自動決定", () => {
  // 驗證那一格是自動：證據後面接「決定」那一步，證據那一步預設收著。
  const auto = (t: Task): ReactNode => (
    <GateSettingsContext.Provider value={settings({ cells: all("auto") })}>
      <Verify task={t} repo="o/r" />
    </GateSettingsContext.Provider>
  );

  it("在佇列裡：最新一輪證據那一步展開，底部寫那一行", async () => {
    stubFetch();
    const m = await mount(auto(task([queued(11)])));
    expect(lines(m.host)).toEqual([FULL]);
    expect(mergeButtons(m.host)).toEqual([]);
  });

  it("不在佇列：沒有那一行，證據那一步照舊收著", async () => {
    stubFetch();
    const m = await mount(auto(task([pull(11)])));
    expect(lines(m.host)).toEqual([]);
    expect(m.host.textContent).not.toContain("證據內文");
  });
});

describe("手機", () => {
  it("驗證頁：在佇列裡的 PR 合併鈕換成那一行，退回不畫", async () => {
    stubFetch();
    const m = await mount(<MobileVerify task={task([queued(11)])} repo="o/r" />);
    expect(lines(m.host)).toEqual([FULL]);
    expect(button(m.host, "合併 PR")).toBeUndefined();
    expect(m.host.querySelector(".m-step-back")).toBeNull();
  });

  it("驗證頁：兩個 PR 只換排隊那一個", async () => {
    stubFetch();
    const m = await mount(<MobileVerify task={task([queued(11), pull(12)])} repo="o/r" />);
    const [a, b] = [...m.host.querySelectorAll("article")];
    expect(lines(a!)).toEqual([`PR #11 ${FULL}`]);
    expect(button(a!, "合併 PR")).toBeUndefined();
    expect(button(b!, "合併 PR")).toBeDefined();
    expect(m.host.querySelector(".m-step-back")).toBeNull();
  });

  it("驗證頁：不在佇列照舊", async () => {
    stubFetch();
    const m = await mount(<MobileVerify task={task([pull(11)])} repo="o/r" />);
    expect(button(m.host, "合併 PR")).toBeDefined();
    expect(m.host.querySelector(".m-step-back")).not.toBeNull();
    expect(lines(m.host)).toEqual([]);
  });

  it("審查頁：退回換成那一行；不在佇列照舊", async () => {
    stubFetch();
    const m = await mount(<MobileReview task={task([queued(11)], "fac-review-flagged")} repo="o/r" settings={null} parent={null} />);
    expect(m.host.querySelector(".m-step-back")).toBeNull();
    expect(lines(m.host)).toEqual([FULL]);
    await m.render(<MobileReview task={task([pull(11)], "fac-review-flagged")} repo="o/r" settings={null} parent={null} />);
    expect(m.host.querySelector(".m-step-back")).not.toBeNull();
    expect(lines(m.host)).toEqual([]);
  });

  it("產線頁的 StepBack 在佇列裡不畫", async () => {
    const m = await mount(<StepBack task={task([queued(11)])} />);
    expect(m.host.querySelector(".step-back")).toBeNull();
  });
});

// App 的那一份：畫面拿到的 task 過 useQueuedLocal，server 的資料一進來就判要不要放掉記號。
function Desk({ server }: { server: Task }): ReactNode {
  const [shown] = useQueuedLocal([server]);
  return <VerifyGateActions task={shown!} />;
}

function Phone({ server }: { server: Task }): ReactNode {
  const [shown] = useQueuedLocal([server]);
  return <MobileVerify task={shown!} repo="o/r" />;
}

async function seenBy(t: Task): Promise<void> {
  await act(async () => releaseSeenQueued([t]));
}

describe("按鈕回來", () => {
  const sendDesk = async (host: Element): Promise<void> => {
    await act(async () => button(host, "合併 PR #11")!.click());
  };
  const sendPhone = async (host: Element): Promise<void> => {
    await act(async () => button(host, "合併 PR")!.click());
    await act(async () => button(host, "確定合併")!.click());
  };

  it("按合併成功：畫面出現「合併中」，還讀不到的時間不寫，接著重讀這一筆", async () => {
    stubFetch({ ok: true, queued: true, position: 1 });
    const refresh = vi.fn(() => Promise.resolve());
    const m = await mount(<Desk server={task([pull(11)])} />, { refresh });
    await sendDesk(m.host);
    expect(lines(m.host)).toEqual(["合併中，第 1 位"]);
    expect(mergeButtons(m.host)).toEqual([]);
    expect(refresh).toHaveBeenCalledWith(7);
  });

  it("自己送進去的那個分頁：server 讀到在佇列裡、又移出之後，按鈕回來而且按得下去", async () => {
    const f = stubFetch({ ok: true, queued: true, position: 1 });
    const m = await mount(<Desk server={task([pull(11)])} />);
    await sendDesk(m.host);
    const inQueue = task([queued(11)]);
    await m.render(<Desk server={inQueue} />);
    await seenBy(inQueue);
    expect(lines(m.host)).toEqual([FULL]);
    await m.render(<Desk server={task([pull(11)])} />);
    expect(lines(m.host)).toEqual([]);
    expect(button(m.host, "合併 PR #11")!.disabled).toBe(false);
    expect(backButtons(m.host)).toEqual(["退回"]);
    await sendDesk(m.host);
    expect(f.mock.calls.filter((c) => String(c[0]).includes("/merge"))).toHaveLength(2);
  });

  it("server 一直沒讀到在佇列裡：超過 30 秒放掉記號與按鈕鎖", async () => {
    vi.useFakeTimers();
    stubFetch({ ok: true, queued: true, position: 1 });
    const m = await mount(<Desk server={task([pull(11)])} />);
    await sendDesk(m.host);
    await act(async () => vi.advanceTimersByTimeAsync(LOCAL_MARK_MS - 1000));
    expect(lines(m.host)).toHaveLength(1);
    await act(async () => vi.advanceTimersByTimeAsync(2000));
    expect(lines(m.host)).toEqual([]);
    expect(button(m.host, "合併 PR #11")!.disabled).toBe(false);
    expect(applyQueuedLocal([task([pull(11)])])[0]!.pulls[0]!.queue ?? null).toBeNull();
  });

  it("手機驗證頁：送成功後重讀、寫「合併中」；移出後按鈕回來，確認框不自己跳回來", async () => {
    vi.useFakeTimers();
    stubFetch({ ok: true, queued: true, position: 1 });
    const refresh = vi.fn(() => Promise.resolve());
    const m = await mount(<Phone server={task([pull(11)])} />, { refresh });
    await sendPhone(m.host);
    expect(lines(m.host)).toEqual(["合併中，第 1 位"]);
    expect(m.host.textContent).not.toContain("已合併");
    expect(refresh).toHaveBeenCalledWith(7);
    const inQueue = task([queued(11)]);
    await m.render(<Phone server={inQueue} />);
    await seenBy(inQueue);
    await m.render(<Phone server={task([pull(11)])} />);
    // 結果字停 2 秒（common.tsx 的 OK_HOLD_MS）過了之後
    await act(async () => vi.advanceTimersByTimeAsync(OK_HOLD_MS + 1));
    expect(button(m.host, "合併 PR")!.disabled).toBe(false);
    expect(button(m.host, "確定合併")).toBeUndefined();
    expect(button(m.host, "退回到 fac-ready")!.disabled).toBe(false);
  });
});

describe("按下去被擋下", () => {
  const blocked = { ok: false, error: "這個 PR 已經在合併佇列裡", in_queue: true };
  const alerts = (host: Element): string[] => [...host.querySelectorAll('[data-merging] [role="alert"]')].map((e) => e.textContent ?? "");

  it("馬上要求重讀並立刻蓋上；讀回來寫「合併中」與原因", async () => {
    stubFetch(blocked);
    const refresh = vi.fn(() => Promise.resolve());
    const m = await mount(<Desk server={task([pull(11)])} />, { refresh });
    await act(async () => button(m.host, "合併 PR #11")!.click());
    expect(refresh).toHaveBeenCalledWith(7, { now: true });
    await m.render(<Desk server={task([queued(11)])} />);
    expect(lines(m.host)).toEqual([FULL]);
    expect(alerts(m.host)).toEqual(["沒有送出：這個 PR 已經在合併佇列裡"]);
  });

  it("兩個在佇列的 PR：原因只寫一次", async () => {
    stubFetch();
    markBlocked(7);
    const m = await mount(<VerifyGateActions task={task([queued(11), queued(12)])} />);
    expect(lines(m.host)).toHaveLength(2);
    expect(alerts(m.host)).toHaveLength(1);
  });

  it("離開佇列就清掉；之後再排進去不再寫原因", async () => {
    stubFetch();
    markBlocked(7);
    // 重讀還沒回來：不清
    settleBlocked([task([pull(11)])]);
    const m = await mount(<VerifyGateActions task={task([queued(11)])} />);
    expect(alerts(m.host)).toHaveLength(1);
    await act(async () => settleBlocked([task([queued(11)])]));
    await act(async () => settleBlocked([task([pull(11)])]));
    expect(alerts(m.host)).toEqual([]);
  });

  it("一直沒看到在佇列裡，超過 30 秒就丟掉", async () => {
    stubFetch();
    markBlocked(7, 0);
    settleBlocked([task([queued(11)])], 31_000);
    const m = await mount(<VerifyGateActions task={task([queued(11)])} />);
    expect(alerts(m.host)).toEqual([]);
  });
});
