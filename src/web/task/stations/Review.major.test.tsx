// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { PullRequest, Task } from "../../../shared/model.ts";
import { Providers } from "../../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../../testRoots.ts";
import { Review } from "./Review.tsx";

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
  cleanupTestRoots();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const pull = (number: number): PullRequest => ({
  number,
  branch: `task/${number}`,
  state: "open",
  ci: "success",
  head_sha: "bbbbbbb",
  risk_note: null,
  evidence: null,
  evidence_valid: false,
  impersonated_notes: [],
});

const taskOf = (level: string | null, pulls: PullRequest[], conflict = false): Task =>
  ({ number: 1, pulls, decisions: [], severity: { level, labels: [], conflict } }) as unknown as Task;

async function mount(task: Task): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(
      <Providers>
        <Review task={task} repo="o/r" />
      </Providers>,
    );
  });
  return host;
}

const notice = (host: HTMLElement) => host.querySelector('[data-block="read-diff"]');

describe("審查站的逐行讀 diff 提醒", () => {
  it("major：有提醒，連到編號最大的 PR 的 /files，新分頁", async () => {
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    const host = await mount(taskOf("major", [pull(3), pull(9), pull(5)]));
    expect(notice(host)?.textContent).toContain("這一筆要逐行讀 diff");
    const a = notice(host)?.querySelector("a");
    expect(a?.getAttribute("href")).toBe("https://github.com/o/r/pull/9/files");
    expect(a?.getAttribute("target")).toBe("_blank");
    expect(a?.getAttribute("rel")).toContain("noopener");
    expect(f).not.toHaveBeenCalled();
  });

  it("major 而沒有 PR：只有字，沒有連結", async () => {
    const host = await mount(taskOf("major", []));
    expect(notice(host)?.textContent).toContain("這一筆要逐行讀 diff");
    expect(notice(host)?.querySelector("a")).toBeNull();
    expect(host.querySelector('[data-part="station-empty"]')).toBeNull();
  });

  it("沒有 PR 也不是 major：寫還沒有東西可看", async () => {
    const host = await mount(taskOf("normal", []));
    expect(host.querySelector('[data-part="station-empty"]')?.textContent).toBe("還沒有東西可看");
  });

  it.each(["normal", "notice", "important", null])("%s：沒有提醒", async (level) => {
    const host = await mount(taskOf(level, [pull(9)]));
    expect(notice(host)).toBeNull();
    expect(host.textContent).not.toContain("逐行讀 diff");
  });

  it("標籤矛盾（level null）：沒有提醒", async () => {
    const host = await mount(taskOf(null, [pull(9)], true));
    expect(notice(host)).toBeNull();
  });
});
