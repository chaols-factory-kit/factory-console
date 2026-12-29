// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { PullRequest, Task } from "../../shared/model.ts";
import { deriveSeverity } from "../../shared/severity.ts";
import { WithFeed } from "../feedback/WithFeed.tsx";
import { Providers } from "../Providers.tsx";
import { settings, stubMatchMedia } from "../settings/gateTestKit.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { MobileReview } from "./MobileReview.tsx";
import { MobileVerify } from "./MobileVerify.tsx";

beforeAll(stubMatchMedia);
afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  window.sessionStorage.clear();
  vi.unstubAllGlobals();
});

const NOTE = "還不知道你的 GitHub 帳號，證據先不顯示";

// 帳號問不到時伺服器給的 PR：證據與風險說明都是空的。
const pull = {
  number: 90,
  branch: "task/7",
  state: "open",
  ci: "success",
  head_sha: "sha-1",
  risk_note: null,
  evidence: null,
  evidence_valid: false,
  impersonated_notes: [],
} as unknown as PullRequest;

const taskOf = (extra: Record<string, unknown> = {}): Task =>
  ({
    number: 7,
    title: "t",
    body: "",
    state: "open",
    status_labels: ["fac-evidence"],
    kind_labels: [],
    gate_labels: [],
    line: { stations: [], waiting: [], waiting_items: [], previous_state: "fac-in-pr", anomaly: null },
    label_events: [],
    place: null,
    pulls: [pull],
    severity: deriveSeverity(["fac-sev-normal"]),
    ...extra,
  }) as unknown as Task;

async function mount(node: React.ReactNode): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(
      <Providers>
        <WithFeed>{node}</WithFeed>
      </Providers>,
    );
  });
  return host;
}

const verify = (t: Task): Promise<HTMLElement> => mount(<MobileVerify task={t} repo="o/r" />);
const review = (t: Task): Promise<HTMLElement> => mount(<MobileReview task={t} repo="o/r" settings={settings()} parent={null} />);

describe("帳號還問不到：手機版寫明原因", () => {
  it("驗證頁：旗標成立，寫那一句，不寫沒有證據，沒有合併鈕", async () => {
    const host = await verify(taskOf({ account_unknown: true }));
    expect(host.querySelector('[data-part="account-unknown"]')?.textContent).toBe(NOTE);
    expect(host.textContent).not.toContain("沒有證據");
    expect([...host.querySelectorAll("button")].some((b) => (b.textContent ?? "").includes("合併"))).toBe(false);
  });

  it("驗證頁：旗標沒有而沒有證據，仍是原本的字", async () => {
    const host = await verify(taskOf());
    expect(host.textContent).toContain("沒有證據");
    expect(host.textContent).not.toContain(NOTE);
  });

  it("審查頁：旗標成立，寫那一句，不寫讀不到風險說明", async () => {
    const host = await review(taskOf({ account_unknown: true, status_labels: ["fac-review-flagged"] }));
    expect(host.querySelector('[data-part="account-unknown"]')?.textContent).toBe(NOTE);
    expect(host.textContent).not.toContain("讀不到程式檢查結果");
  });

  it("審查頁：旗標沒有而沒有風險說明，仍是原本的字", async () => {
    const host = await review(taskOf({ status_labels: ["fac-review-flagged"] }));
    expect(host.textContent).toContain("讀不到程式檢查結果，不能當成沒有風險。");
    expect(host.textContent).not.toContain(NOTE);
  });
});
