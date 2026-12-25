// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { PullRequest, Task } from "../../../shared/model.ts";
import { Providers } from "../../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../../testRoots.ts";
import { Review } from "./Review.tsx";
import { Verify } from "./Verify.tsx";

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
  globalThis.ResizeObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
});

afterEach(() => {
  cleanupTestRoots();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const NOTE = "還不知道你的 GitHub 帳號，證據先不顯示";

// 帳號問不到時伺服器給的 PR：證據、風險說明、輪次都是空的，證據無效。
const pull: PullRequest = {
  number: 9,
  branch: "task/7",
  state: "open",
  ci: "success",
  head_sha: "bbbbbbb1234567",
  risk_note: null,
  evidence: null,
  evidence_valid: false,
  rounds: [],
  impersonated_notes: [],
} as PullRequest;

const taskOf = (box: string, extra: Record<string, unknown> = {}): Task =>
  ({
    number: 7,
    title: "任務7",
    state: "open",
    pulls: [pull],
    decisions: [],
    severity: { level: "normal", labels: [] },
    place: { box, state: "queued", since: "2026-01-01T00:00:00Z" },
    line: { current: box, stations: [], edges: [], waiting: [], unknown_labels: [] },
    ...extra,
  }) as unknown as Task;

async function mount(node: React.ReactNode): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(<Providers>{node}</Providers>);
  });
  return host;
}

describe("帳號還問不到：中欄寫明原因", () => {
  it("驗證站：旗標成立，寫那一句，沒有合併鈕", async () => {
    const host = await mount(<Verify task={taskOf("驗證關卡", { account_unknown: true })} repo="o/r" />);
    expect(host.querySelector('[data-part="account-unknown"]')?.textContent).toBe(NOTE);
    expect(host.textContent).not.toContain("合併");
  });

  it("審查站：旗標成立，寫那一句", async () => {
    const host = await mount(<Review task={taskOf("審查關卡", { account_unknown: true })} repo="o/r" />);
    expect(host.querySelector('[data-part="account-unknown"]')?.textContent).toBe(NOTE);
  });

  it("驗證站：旗標沒有而沒有證據，不寫那一句", async () => {
    const host = await mount(<Verify task={taskOf("驗證關卡")} repo="o/r" />);
    expect(host.textContent).not.toContain(NOTE);
  });

  it("審查站：旗標沒有而沒有風險說明，不寫那一句", async () => {
    const host = await mount(<Review task={taskOf("審查關卡")} repo="o/r" />);
    expect(host.textContent).not.toContain(NOTE);
  });
});
