// @vitest-environment jsdom
// 手機的驗證關卡、審查關卡、回答三頁的目錄按鈕（specs/toc-more-articles 的 B2）。規格核准頁在 MobileSpec.test.tsx。
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { PullRequest, Station, Task } from "../../shared/model.ts";
import { deriveSeverity } from "../../shared/severity.ts";
import { clearSentDecisions } from "../actions/sentDecision.ts";
import { WithFeed } from "../feedback/WithFeed.tsx";
import { Providers } from "../Providers.tsx";
import { settings, stubMatchMedia } from "../settings/gateTestKit.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { MobileAnswer } from "./MobileAnswer.tsx";
import { MobileReview } from "./MobileReview.tsx";
import { MobileVerify } from "./MobileVerify.tsx";

beforeAll(stubMatchMedia);

afterEach(() => {
  clearSentDecisions();
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  window.sessionStorage.clear();
  vi.unstubAllGlobals();
});

const flush = (): Promise<void> => act(async () => new Promise((r) => setTimeout(r, 40)));

async function mount(node: ReactNode): Promise<{ host: HTMLElement; draw: (n: ReactNode) => Promise<void> }> {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify({ files: [] }))),
  );
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  const draw = async (n: ReactNode): Promise<void> => {
    await act(async () => {
      root.render(
        <Providers>
          <WithFeed>{n}</WithFeed>
        </Providers>,
      );
    });
    await flush();
  };
  await draw(node);
  return { host, draw };
}

const button = (): HTMLElement | null => document.querySelector<HTMLElement>("[data-toc-button]");

// 點開目錄，回傳選單上每一項的字。
async function menu(): Promise<string[]> {
  await act(async () => button()!.click());
  return [...document.querySelectorAll(".reading-toc-item")].map((e) => e.textContent ?? "");
}

const sections = (...names: string[]): string => names.map((n) => `### ${n}\n\n內文`).join("\n\n");

function pull(n: number, over: Partial<PullRequest> = {}): PullRequest {
  return {
    number: n,
    state: "open",
    ci: "success",
    head_sha: `sha${n}`,
    risk_note: { body: "## 風險說明 — abc\n第一點" },
    evidence: { body: `## 證據 — ${n}\n\n${sections("甲", "乙", "丙")}` },
    evidence_valid: true,
    impersonated_notes: [],
    ...over,
  } as unknown as PullRequest;
}

function gateTask(pulls: PullRequest[], label: string): Task {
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
    place: null,
    pulls,
    severity: deriveSeverity(["fac-sev-normal"]),
  } as unknown as Task;
}

const verify = (pulls: PullRequest[]): ReactNode => <MobileVerify task={gateTask(pulls, "fac-evidence")} repo="o/r" />;
const review = (pulls: PullRequest[]): ReactNode => (
  <MobileReview task={gateTask(pulls, "fac-review-flagged")} repo="o/r" settings={settings()} parent={null} parentGate="known" />
);

const note = (body: string): PullRequest["risk_note"] => ({ body: `## 風險說明 — abc1234\n等級：一般\n\n${body}`, at: "2026-12-17T01:00:00Z", commit: "abc1234" }) as PullRequest["risk_note"];

function answerTask(body: string, question: string, label = "fac-needs-info"): Task {
  const station = {
    station: "分辨" as Station,
    visited: true,
    current: false,
    skill: "",
    label_events: [],
    comments: [{ body: question, at: "2026-01-10T09:30:00Z" }],
    dispatch: null,
    trace: null,
  };
  return {
    number: 7,
    title: "要做一個匯出",
    body,
    state: "open",
    status_labels: [label],
    kind_labels: [],
    line: { stations: [station], waiting: [], waiting_items: [] },
    label_events: [],
    place: null,
    pulls: [],
    severity: { level: null, labels: [], conflict: false },
  } as unknown as Task;
}

const answer = (task: Task | null): ReactNode => <MobileAnswer task={task} failure={null} number={7} />;

describe("手機驗證關卡頁的目錄", () => {
  it("證據的標題 3 個以上時有目錄按鈕，選單不列「PR #」", async () => {
    await mount(verify([pull(11), pull(12)]));
    expect(button()).not.toBeNull();
    const items = await menu();
    for (const t of ["甲", "乙", "丙"]) expect(items.filter((i) => i === t)).toHaveLength(2);
    expect(items.join("\n")).not.toContain("PR #");
  });

  it("不到 3 個沒有按鈕", async () => {
    const { host } = await mount(verify([pull(11, { evidence: { body: `## 證據 — 11\n\n只有一句` } as PullRequest["evidence"] })]));
    expect(host.textContent).toContain("只有一句");
    expect(button()).toBeNull();
  });

  it("收合的「程式檢查結果」裡的標題不列，打開後列出", async () => {
    const { host } = await mount(verify([pull(11, { risk_note: note(sections("藏起來的節")) })]));
    expect(await menu()).not.toContain("藏起來的節");
    const details = host.querySelector<HTMLDetailsElement>("details.m-verify-risk")!;
    await act(async () => {
      details.open = true;
    });
    await flush();
    const items = [...document.querySelectorAll(".reading-toc-item")].map((e) => e.textContent);
    expect(items).toContain("藏起來的節");
  });

  it("頁首與退回那一區在目錄範圍外面", async () => {
    const { host } = await mount(verify([pull(11)]));
    const scope = host.querySelector(".m-toc-scope")!;
    expect(scope.querySelector(".m-verify-pull")).not.toBeNull();
    expect(scope.querySelector(".m-back, .m-step-back")).toBeNull();
  });
});

describe("手機審查關卡頁的目錄", () => {
  it("程式檢查結果的標題 3 個以上時有目錄按鈕，選單不列「PR #」", async () => {
    await mount(review([pull(90, { risk_note: note(sections("甲", "乙", "丙")) })]));
    expect(button()).not.toBeNull();
    const items = await menu();
    expect(items).toEqual(["甲", "乙", "丙"]);
  });

  it("不到 3 個沒有按鈕", async () => {
    const { host } = await mount(review([pull(90, { risk_note: note(sections("甲", "乙")) })]));
    expect(host.textContent).toContain("甲");
    expect(button()).toBeNull();
  });
});

describe("手機回答頁的目錄", () => {
  const BODY = "## 內文甲\n\n字\n\n## 內文乙\n\n字";

  it("列任務內文與提問的標題，不列介面的字", async () => {
    await mount(answer(answerTask(BODY, "## 提問丙\n\n要匯出哪幾欄？")));
    expect(await menu()).toEqual(["內文甲", "內文乙", "提問丙"]);
  });

  it("待裁決也一樣，不列「工人問的題目」「廠主原本寫的話」", async () => {
    const { host } = await mount(answer(answerTask(`${BODY}\n\n## 內文丙\n\n字`, "沒有題目", "fac-needs-decision")));
    expect(host.textContent).toContain("工人問的題目");
    const items = await menu();
    expect(items).toContain("內文丙");
    expect(items).not.toContain("工人問的題目");
    expect(items).not.toContain("廠主原本寫的話");
  });

  it("不到 3 個沒有按鈕", async () => {
    const { host } = await mount(answer(answerTask("只有一句", "要匯出哪幾欄？")));
    expect(host.textContent).toContain("只有一句");
    expect(button()).toBeNull();
  });

  it("讀取完成後按鈕照樣出現", async () => {
    const { draw } = await mount(answer(null));
    expect(button()).toBeNull();
    await draw(answer(answerTask(BODY, "## 提問丙\n\n問")));
    expect(button()).not.toBeNull();
  });
});

describe("mobile.css 的目錄範圍", () => {
  const css = readFileSync(resolve(process.cwd(), "src/web/mobile/mobile.css"), "utf8");

  it("目錄按鈕後面的每一段右邊讓開 44px", () => {
    const rule = /\.m-toc-scope > \.reading-toc-float ~ \*\s*\{([^}]*)\}/.exec(css);
    expect(rule, "mobile.css 沒有 .m-toc-scope > .reading-toc-float ~ *").not.toBeNull();
    expect(rule![1]).toMatch(/padding-right:\s*44px/);
  });

  it("目錄按鈕與選單項目跟任務頁一樣高 44px，不被各頁的按鈕高度拉成 48px", () => {
    const rule = /\.m-toc-scope \.reading-toc-button,\s*\.m-toc-scope \.reading-toc-item\s*\{([^}]*)\}/.exec(css);
    expect(rule, "mobile.css 沒有目錄按鈕的高度").not.toBeNull();
    expect(rule![1]).toMatch(/min-height:\s*44px/);
  });

  it("好幾個 PR 那幾段之間照舊空 12px", () => {
    const rule = /\.m-toc-scope > \.m-verify-pull \+ \.m-verify-pull,\s*\.m-toc-scope > \.m-review-pull \+ \.m-review-pull\s*\{([^}]*)\}/.exec(css);
    expect(rule, "mobile.css 沒有 PR 段落之間的間距").not.toBeNull();
    expect(rule![1]).toMatch(/margin-top:\s*12px/);
  });
});
