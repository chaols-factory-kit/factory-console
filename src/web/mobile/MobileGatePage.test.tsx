// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import type { Task } from "../../shared/model.ts";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { MobileGatePage } from "./MobileGatePage.tsx";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
});

function task(number: number, labels: string[], state: "open" | "closed" = "open"): Task {
  return {
    number,
    title: `任務 ${number} 的標題`,
    body: "",
    state,
    status_labels: labels,
    kind_labels: [],
    line: { waiting: [], waiting_items: [] },
    label_events: [],
    place: null,
    pulls: [],
    severity: { level: null, labels: [], conflict: false },
  } as unknown as Task;
}

async function mount(props: Partial<Parameters<typeof MobileGatePage>[0]> & { kind: "review" | "verify" }): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(
      <Providers forceColorScheme="light">
        <MobileGatePage tasks={[]} failure={null} number={5} {...props} />
      </Providers>,
    );
  });
  return host;
}

describe("手機關卡外殼", () => {
  it("任務還沒讀完：畫占位，不寫讀取中", async () => {
    const host = await mount({ kind: "review", tasks: null });
    expect(host.textContent).not.toContain("讀取中");
    expect(host.querySelector('[role="status"] .skel')).not.toBeNull();
    expect(host.querySelector('[role="status"]')?.getAttribute("aria-label")).toBe("讀取中");
  });

  it("讀失敗：寫原因，不畫成找不到", async () => {
    const host = await mount({ kind: "review", failure: "壞了" });
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("壞了");
    expect(host.textContent).not.toContain("找不到任務");
  });

  it("找不到：寫「找不到任務 #N」，編號不合法另寫", async () => {
    expect((await mount({ kind: "verify", tasks: [task(1, [])], number: 5 })).textContent).toContain("找不到任務 #5");
    document.body.innerHTML = "";
    expect((await mount({ kind: "verify", number: null })).textContent).toContain("任務編號不合法");
  });

  it("已關掉：寫已關掉", async () => {
    const host = await mount({ kind: "review", tasks: [task(5, ["fac-review-clean"], "closed")] });
    expect(host.textContent).toContain("已關掉");
  });

  it("不在這一關：審查與驗證各寫自己的字並連回首頁", async () => {
    const r = await mount({ kind: "review", tasks: [task(5, ["fac-evidence"])] });
    expect(r.textContent).toContain("這筆現在不在審查關卡");
    expect(r.querySelector('a[href="#/m"]')).not.toBeNull();
    document.body.innerHTML = "";
    const v = await mount({ kind: "verify", tasks: [task(5, ["fac-review-clean"])] });
    expect(v.textContent).toContain("這筆現在不在驗證關卡");
  });

  it("在這一關：有返回連結與任務標題；驗證還是空殼，沒有按鈕", async () => {
    for (const [kind, label] of [
      ["review", "fac-review-flagged"],
      ["verify", "fac-evidence"],
    ] as const) {
      document.body.innerHTML = "";
      const host = await mount({ kind, tasks: [task(5, [label])] });
      expect(host.querySelector("a.m-back")?.getAttribute("href")).toBe("#/m");
      expect(host.textContent).toContain("待決定");
      expect(host.textContent).toContain("#5");
      expect(host.textContent).toContain("任務 5 的標題");
      // 審查與驗證畫面都有按鈕，由 MobileReview.test 與 MobileVerify.test 測。
    }
  });

  it("審查：換成審查畫面（有退回區，沒分級時回電腦做）", async () => {
    const host = await mount({ kind: "review", tasks: [task(5, ["fac-review-flagged"])] });
    expect(host.querySelector(".m-review")).not.toBeNull();
    expect(host.textContent).toContain("還沒分級");
  });
});
