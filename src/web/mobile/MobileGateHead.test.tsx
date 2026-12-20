// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import type { PullRequest, Task } from "../../shared/model.ts";
import { deriveSeverity } from "../../shared/severity.ts";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { MobileGateHead } from "./MobileGateHead.tsx";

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
  document.body.innerHTML = "";
});

const task = (labels: string[]): Task =>
  ({
    number: 7,
    title: "要做一個匯出",
    body: "",
    state: "open",
    status_labels: ["fac-evidence"],
    kind_labels: [],
    line: { stations: [], waiting: [], waiting_items: [], previous_state: null, anomaly: null },
    label_events: [],
    place: null,
    pulls: [],
    severity: deriveSeverity(labels),
  }) as unknown as Task;

const pull = { number: 42, ci: "success" } as unknown as PullRequest;

async function mount(t: Task): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(
      <Providers>
        <MobileGateHead task={t} pull={pull} repo="o/r" />
      </Providers>,
    );
  });
  return host;
}

const link = (host: HTMLElement): HTMLAnchorElement | null => host.querySelector('a[href$="/pull/42/files"]');

describe("MobileGateHead", () => {
  const cells: [string, string, string, string][] = [
    ["fac-sev-normal", "一般", "小範圍", "好撤銷"],
    ["fac-sev-notice", "留意", "大範圍", "好撤銷"],
    ["fac-sev-important", "重要", "小範圍", "難撤銷"],
    ["fac-sev-major", "重大", "大範圍", "難撤銷"],
  ];
  for (const [label, name, scope, rev] of cells) {
    it(`${label} 顯示格名稱與軸`, async () => {
      const host = await mount(task([label]));
      const text = host.textContent ?? "";
      expect(text).toContain("#7");
      expect(text).toContain("要做一個匯出");
      expect(text).toContain(name);
      expect(text).toContain(scope);
      expect(text).toContain(rev);
    });
  }

  it("沒分級顯示「還沒分級」", async () => {
    const host = await mount(task([]));
    expect(host.textContent).toContain("還沒分級");
  });

  it("major 與沒分級有逐行讀 diff 的說明與連結，其他格沒有", async () => {
    for (const labels of [["fac-sev-major"], []]) {
      const host = await mount(task(labels));
      expect(host.textContent).toContain("逐行讀");
      expect(host.textContent).toContain("讀完才能放行");
      expect(host.textContent).not.toContain("回電腦做");
      expect(link(host)!.href).toBe("https://github.com/o/r/pull/42/files");
      document.body.innerHTML = "";
    }
    for (const l of ["fac-sev-normal", "fac-sev-notice", "fac-sev-important"]) {
      const host = await mount(task([l]));
      expect(host.textContent).not.toContain("逐行讀");
      expect(link(host)).toBeNull();
      document.body.innerHTML = "";
    }
  });

  it("顯示 CI 文字", async () => {
    const host = await mount(task(["fac-sev-normal"]));
    expect(host.textContent).toContain("CI");
  });
});
