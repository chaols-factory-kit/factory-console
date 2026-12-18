// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { RelationsResponse, SpecFeature, Task } from "../../shared/model.ts";
import { Home } from "../Home.tsx";
import { History } from "../history/History.tsx";
import { MobileDone } from "../mobile/MobileDone.tsx";
import { MobileLine } from "../mobile/MobileLine.tsx";
import { MobileSpec } from "../mobile/MobileSpec.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { TestShell } from "../testing.tsx";
import { RelationsRetryContext } from "./RelationsRetryContext.ts";
import { RetryBar } from "../retry/RetryBar.tsx";
import { useRelationsFollowPoll, type RelationsState } from "./useRelations.ts";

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
  vi.unstubAllGlobals();
});

const FAILED: RelationsState = { phase: "failed", reason: "502" };
const OK: RelationsState = { phase: "loaded", status: "ok", relations: {} };
const NO_CRED: RelationsState = { phase: "loaded", status: "no-credential", relations: {} };

// 把 useRelationsFollowPoll 接到 provider 上，和 App 一樣。
function Harness({ base, children }: { base: RelationsState; children: ReactNode }): ReactNode {
  const { retry } = useRelationsFollowPoll(base, null, { paused: false, baseMs: 10_000 });
  return <RelationsRetryContext.Provider value={retry}>{children}</RelationsRetryContext.Provider>;
}

// 回應由測試控制：每一次請求排一個，resolve 才回。
function stubRelations(answers: Array<"ok" | "fail">) {
  const pending: Array<() => void> = [];
  let calls = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string) => {
      if (url.startsWith("/api/relations")) {
        const answer = answers[calls] ?? "fail";
        calls++;
        return new Promise<Response>((resolve) => {
          pending.push(() => {
            const body: RelationsResponse = { status: "ok", relations: {} };
            resolve(answer === "ok" ? new Response(JSON.stringify(body)) : new Response("x", { status: 502 }));
          });
        });
      }
      return Promise.resolve(new Response("{}", { status: 404 }));
    }),
  );
  return {
    count: () => calls,
    release: async () => {
      await act(async () => {
        pending.shift()?.();
      });
    },
  };
}

async function mount(node: ReactNode): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(<TestShell>{node}</TestShell>);
  });
  return host;
}

const bars = (h: HTMLElement): NodeListOf<Element> => h.querySelectorAll(".retry-bar");
const button = (h: HTMLElement): HTMLButtonElement => h.querySelector<HTMLButtonElement>(".retry-bar button")!;
const click = async (el: HTMLElement): Promise<void> => {
  await act(async () => {
    el.click();
  });
};

describe("RetryBar", () => {
  it("failed：一顆按鈕寫「重試」", async () => {
    stubRelations([]);
    const h = await mount(
      <Harness base={FAILED}>
        <RetryBar />
      </Harness>,
    );
    expect(bars(h).length).toBe(1);
    expect(button(h).textContent).toBe("重試");
    expect(button(h).disabled).toBe(false);
  });

  it("主句與次要的字各在獨立元素，中級，有圖示，文字不變", async () => {
    stubRelations([]);
    const h = await mount(
      <Harness base={FAILED}>
        <RetryBar />
      </Harness>,
    );
    const bar = h.querySelector(".retry-bar")!;
    expect(bar.classList.contains("banner-medium")).toBe(true);
    expect(bar.querySelector(".banner-main")?.textContent).toBe("關聯讀取失敗。");
    expect(bar.querySelector(".banner-sub")?.textContent).toBe("卡片上的擋住者可能不完整");
    expect(bar.querySelector("svg.tabler-icon")).not.toBeNull();
    expect(bar.textContent).toBe("關聯讀取失敗。卡片上的擋住者可能不完整重試");
  });

  it("no-credential、ok：不畫", async () => {
    stubRelations([]);
    for (const base of [NO_CRED, OK, { phase: "loading" } as RelationsState]) {
      const h = await mount(
        <Harness base={base}>
          <RetryBar />
        </Harness>,
      );
      expect(bars(h).length).toBe(0);
    }
  });

  it("沒有 context：不畫、不丟錯", async () => {
    const h = await mount(<RetryBar />);
    expect(bars(h).length).toBe(0);
  });

  it("按下去多一次請求；進行中停用並寫「重讀中」；連按兩次只有一次請求", async () => {
    const s = stubRelations(["ok"]);
    const h = await mount(
      <Harness base={FAILED}>
        <RetryBar />
      </Harness>,
    );
    expect(s.count()).toBe(0);
    const b = button(h);
    await click(b);
    await click(b);
    expect(s.count()).toBe(1);
    expect(button(h).disabled).toBe(true);
    expect(button(h).textContent).toBe("重讀中");
    await s.release();
  });

  it("同一輪連呼叫兩次 retry()，只有一次請求", async () => {
    const s = stubRelations(["ok"]);
    let call: () => void = () => {};
    function Probe(): ReactNode {
      call = useRelationsFollowPoll(FAILED, null, { paused: false, baseMs: 10_000 }).retry.retry;
      return null;
    }
    await mount(<Probe />);
    await act(async () => {
      call();
      call();
    });
    expect(s.count()).toBe(1);
    await s.release();
  });

  it("成功之後提示列消失", async () => {
    const s = stubRelations(["ok"]);
    const h = await mount(
      <Harness base={FAILED}>
        <RetryBar />
      </Harness>,
    );
    await click(button(h));
    await s.release();
    expect(bars(h).length).toBe(0);
  });

  it("再失敗：提示列留著，按鈕回到「重試」，可以再按", async () => {
    const s = stubRelations(["fail", "ok"]);
    const h = await mount(
      <Harness base={FAILED}>
        <RetryBar />
      </Harness>,
    );
    await click(button(h));
    await s.release();
    expect(bars(h).length).toBe(1);
    expect(button(h).textContent).toBe("重試");
    expect(button(h).disabled).toBe(false);
    await click(button(h));
    expect(s.count()).toBe(2);
    await s.release();
    expect(bars(h).length).toBe(0);
  });

  it("畫面開著，沒按也會自己重讀（規格 relations-auto-reread：失敗自己重讀，20 秒起退避）", async () => {
    vi.useFakeTimers();
    try {
      const s = stubRelations([]);
      const h = await mount(
        <Harness base={FAILED}>
          <RetryBar />
        </Harness>,
      );
      await act(async () => {
        await vi.advanceTimersByTimeAsync(120_000);
      });
      expect(bars(h).length).toBe(1);
      expect(s.count()).toBeGreaterThanOrEqual(1);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("放進每一頁", () => {
  const closed = {
    number: 5,
    title: "做完的",
    body: "",
    state: "closed",
    status_labels: [],
    kind_labels: [],
    severity: { sev: "normal" },
    line: { stations: [], edges: [] },
    label_events: [],
    place: null,
    pulls: [],
    closed_at: "2026-12-01T00:00:00Z",
  } as unknown as Task;
  const open = { ...closed, number: 6, title: "進行中", state: "open", closed_at: undefined, place: { box: "implement" } } as unknown as Task;
  const feature: SpecFeature = {
    name: "console",
    issue: 7,
    spec_json: { content: JSON.stringify({ approvals: { requirements: { generated: true, approved: false } } }), sha: "S" },
    files: { "requirements.md": { content: "需求", sha: "R" } },
  };

  function pages(failed: RelationsState): Array<[string, ReactNode]> {
    return [
      ["Home", <Home key="h" tasks={[open]} relations={failed} />],
      ["History", <History key="d" tasks={[closed]} relations={failed} />],
      ["MobileLine", <MobileLine key="l" tasks={[open]} now="" repo="o/r" failure={null} relations={failed} />],
      ["MobileDone", <MobileDone key="m" tasks={[closed]} repo="o/r" failure={null} relations={failed} />],
      ["MobileSpec", <MobileSpec key="s" name="console" tasks={[open]} relations={failed} />],
    ];
  }

  function stubAll() {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => (url.startsWith("/api/specs/") ? new Response(JSON.stringify(feature)) : new Response("{}", { status: 404 }))),
    );
  }

  it("failed 且有憑證：每頁一顆，不在任何 a 底下", async () => {
    stubAll();
    for (const [name, page] of pages(FAILED)) {
      const h = await mount(<Harness base={FAILED}>{page}</Harness>);
      expect(bars(h).length, name).toBe(1);
      expect(h.querySelector("a .retry-bar"), name).toBeNull();
    }
  });

  it("ok：一顆都沒有", async () => {
    stubAll();
    for (const [name, page] of pages(OK)) {
      const h = await mount(<Harness base={OK}>{page}</Harness>);
      expect(bars(h).length, name).toBe(0);
    }
  });
});
