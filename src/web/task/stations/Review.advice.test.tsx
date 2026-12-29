// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { PullRequest, Task } from "../../../shared/model.ts";
import { deriveSeverity } from "../../../shared/severity.ts";
import { clearSentDecisions } from "../../actions/sentDecision.ts";
import { riskCell } from "../../actions/Review.tsx";
import { WithFeed } from "../../feedback/WithFeed.tsx";
import { MobileReview } from "../../mobile/MobileReview.tsx";
import { MobileTask } from "../../mobile/MobileTask.tsx";
import { Providers } from "../../Providers.tsx";
import { relationOf, type RelationsState } from "../../relations/useRelations.ts";
import { GateSettingsContext } from "../../settings/GateSettingsContext.tsx";
import { settings, stubMatchMedia } from "../../settings/gateTestKit.tsx";
import { cleanupTestRoots, createTestRoot } from "../../testRoots.ts";
import { Review } from "./Review.tsx";

beforeAll(stubMatchMedia);
afterEach(() => {
  clearSentDecisions();
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  window.sessionStorage.clear();
  vi.unstubAllGlobals();
});

const noteBody = (advice: string | null): string =>
  [
    "<!-- fac-station: fac-review -->",
    "## 程式檢查結果 — abc1234",
    "",
    "等級：留意（好撤銷，影響很多人）",
    "",
    ...(advice === null ? [] : [advice, ""]),
    "### 1. 改了登入頁",
    "",
    "- 理由：範例",
  ].join("\n");

function pull(advice: string | null, over: Partial<PullRequest> = {}): PullRequest {
  return {
    number: 90,
    branch: "task/7",
    state: "open",
    ci: "success",
    head_sha: "abc1234",
    risk_note: { body: noteBody(advice), at: "2026-12-17T01:00:00Z", commit: "abc1234" },
    evidence: null,
    evidence_valid: false,
    impersonated_notes: [],
    ...over,
  } as PullRequest;
}

function task(pulls: PullRequest[], box = "審查關卡"): Task {
  return {
    number: 7,
    title: "改登入頁",
    body: "",
    state: "open",
    status_labels: ["fac-review-flagged"],
    kind_labels: [],
    gate_labels: [],
    line: { stations: [], waiting: [], waiting_items: [], previous_state: "fac-in-pr", anomaly: null },
    label_events: [],
    place: { box, state: "waiting" },
    pulls,
    severity: deriveSeverity(["fac-sev-notice"]),
  } as unknown as Task;
}

async function mount(node: React.ReactNode): Promise<HTMLElement> {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}")));
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(
      <Providers>
        <WithFeed>{node}</WithFeed>
      </Providers>,
    );
  });
  return host;
}

const desktop = (t: Task) =>
  mount(
    <GateSettingsContext.Provider value={settings()}>
      <Review task={t} repo="o/r" />
    </GateSettingsContext.Provider>,
  );
const mobile = (t: Task) => mount(<MobileReview task={t} repo="o/r" settings={settings()} parent={null} />);
const advice = (host: HTMLElement): (string | null)[] => [...host.querySelectorAll("[data-part='advice']")].map((e) => e.textContent);
const button = (host: HTMLElement, text: string): HTMLButtonElement | undefined =>
  [...host.querySelectorAll("button")].find((b) => (b.textContent ?? "").includes(text));

const LINE = "建議：退回。1 點裡有 1 點要改";

describe.each([
  ["任務頁審查站", desktop],
  ["手機審查關卡頁", mobile],
])("%s 的建議那一行", (_name, render) => {
  it("停在審查關卡且有那一行：畫原文，排在按鈕與全文前面", async () => {
    const host = await render(task([pull(LINE)]));
    expect(advice(host)).toEqual([LINE]);
    const line = host.querySelector("[data-part='advice']")!;
    const seen = button(host, "看過了")!;
    expect(line.compareDocumentPosition(seen) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const full = host.querySelector("[data-pull], .m-review-pull")!;
    expect(line.compareDocumentPosition(full) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("沒有那一行：什麼都不畫", async () => {
    const host = await render(task([pull(null)]));
    expect(advice(host)).toEqual([]);
    expect(host.textContent).not.toContain("建議：");
  });

  it("多個開著的 PR：各一行，前面加 PR 編號；關掉的不算", async () => {
    const host = await render(task([pull(LINE), pull("建議：通過", { number: 91 }), pull("建議：親自決定", { number: 92, state: "closed" })]));
    expect(advice(host)).toEqual([`PR #90　${LINE}`, "PR #91　建議：通過"]);
  });

  it("建議是什麼都不影響兩顆按鈕", async () => {
    const seen: string[] = [];
    for (const line of ["建議：退回", "建議：通過", "建議：親自決定", null]) {
      const host = await render(task([pull(line)]));
      seen.push(JSON.stringify([button(host, "看過了")?.disabled, button(host, "退回")?.disabled]));
      document.body.innerHTML = "";
    }
    expect(new Set(seen)).toEqual(new Set([JSON.stringify([false, false])]));
  });
});

// 手機任務頁的站內容排在整串站的下面，一進頁面看不到，所以那一行放在頁首。
describe("手機任務頁", () => {
  const page = async (t: Task): Promise<HTMLElement> => {
    const relations: RelationsState = {
      phase: "loaded",
      status: "ok",
      relations: { 7: { status: "ok", parent: null, children: [], blocked_by: [], blocked_by_unlisted: [], blocks: [], mentioned_by: [] } },
    };
    return mount(
      <MobileTask tasks={[t]} number={7} raw="7" failure={null} relations={relations} relation={relationOf(relations, 7)} repo="o/r" specs={[]} now="2026-12-17T02:00:00Z" onRetry={() => {}} />,
    );
  };
  const full = (advised: string | null, box = "審查關卡"): Task => ({
    ...task([pull(advised)], box),
    line: { stations: [], edges: [], current: null, waiting: [], waiting_items: [], previous_state: "fac-in-pr", anomaly: false, anomaly_reasons: [], unknown_labels: [] } as unknown as Task["line"],
  });

  it("那一行在頁首、「去決定」上面，整頁只有一行", async () => {
    const host = await page(full(LINE));
    expect(host.querySelector("[data-part='step'][aria-current='true']")?.textContent).toContain("審查");
    expect(advice(host)).toEqual([LINE]);
    const line = host.querySelector("[data-part='task-head'] [data-part='advice']")!;
    const go = host.querySelector("[data-part='go-decide']")!;
    expect(line.compareDocumentPosition(go) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("沒有那一行：什麼都不畫", async () => {
    expect(advice(await page(full(null)))).toEqual([]);
  });

  it("不在審查關卡：不畫", async () => {
    expect(advice(await page(full(LINE, "驗證")))).toEqual([]);
  });
});

describe("不在審查關卡", () => {
  it("任務頁審查站不畫建議", async () => {
    const host = await desktop(task([pull(LINE)], "驗證"));
    expect(advice(host)).toEqual([]);
  });
});

describe("站名註記的新寫法", () => {
  it("格那一行是「等級：…」原文", () => {
    expect(riskCell(pull(LINE))).toBe("等級：留意（好撤銷，影響很多人）");
  });

  it("手機審查關卡頁：格那一行是等級，內文從它下面開始，沒有標題與註記", async () => {
    const host = await mobile(task([pull(LINE)]));
    const section = host.querySelector(".m-review-pull")!;
    expect(section.querySelector(".risk-cell")?.textContent).toBe("等級：留意（好撤銷，影響很多人）");
    expect(section.textContent).not.toContain("程式檢查結果 —");
    expect(section.textContent).not.toContain("fac-station");
    expect(section.textContent).toContain(LINE);
  });
});
