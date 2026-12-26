// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { GateSettings, Task } from "../../shared/model.ts";
import { deriveSeverity } from "../../shared/severity.ts";
import { beginDecision, clearSentDecisions, reconcile, settleDecision, signatureOf } from "../actions/sentDecision.ts";
import { Providers } from "../Providers.tsx";
import { GateSettingsContext } from "../settings/GateSettingsContext.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { StatusRow } from "./StatusRow.tsx";
import { WaitingList } from "./WaitingList.tsx";

const NOW = "2026-01-10T12:00:00Z";
const settings = {
  status: "ok",
  gates: [],
  presets: [],
  cells: { requirements: "stop", design: "auto", tasks: "stop", review: "stop", verify: "auto" },
  reviewed_label: "fac-gate-reviewed",
} as unknown as GateSettings;

function owner(n: number, since: string, labels: string[] = []): Task {
  return {
    number: n,
    title: `任務 ${n}`,
    body: "",
    state: "open",
    status_labels: labels,
    gate_labels: [],
    kind_labels: [],
    line: { waiting: ["核准"], waiting_items: [{ kind: "spec-gate", text: "核准", gate: "requirements", cell: "requirements" }] },
    label_events: [],
    place: { box: "規格關卡", state: "waiting", since },
    pulls: [],
    severity: deriveSeverity(["fac-sev-normal"]),
  } as unknown as Task;
}

// 1 最舊所以排最前；按下的是 1。
const five = [1, 2, 3, 4, 5].map((n) => owner(n, `2026-01-0${n}T00:00:00Z`));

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
  clearSentDecisions();
  vi.unstubAllGlobals();
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  document.head.innerHTML = "";
});

const wrap = (node: ReactNode): ReactNode => (
  <Providers>
    <GateSettingsContext.Provider value={settings}>{node}</GateSettingsContext.Provider>
  </Providers>
);

async function mount(tasks: Task[], withStatus = false): Promise<{ host: HTMLElement; set: (t: Task[]) => Promise<void> }> {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  const set = async (t: Task[]): Promise<void> => {
    await act(async () => {
      root.render(
        wrap(
          <>
            {withStatus ? <StatusRow tasks={t} now={NOW} gaps={[]} /> : null}
            <WaitingList tasks={t} now={NOW} />
          </>,
        ),
      );
    });
  };
  await set(tasks);
  return { host, set };
}

const nos = (host: HTMLElement): number[] =>
  [...host.querySelectorAll(".waiting-card .task-no")].map((e) => Number(e.textContent?.replace("#", "")));
const count = (host: HTMLElement): string => host.querySelector(".handling-tab-owner .handling-tab-count")!.textContent ?? "";

describe("首頁灰卡", () => {
  it("已送出：灰卡不可點、排最後、筆數 5 變 4", async () => {
    const { host } = await mount(five);
    expect(count(host)).toBe("5");
    await act(async () => {
      beginDecision(1, signatureOf(five[0]));
    });
    expect(nos(host)).toEqual([2, 3, 4, 5, 1]);
    expect(count(host)).toBe("4");
    const gray = host.querySelector<HTMLElement>(".waiting-card-sent")!;
    expect(gray.tagName).not.toBe("A");
    expect(gray.getAttribute("href")).toBeNull();
    expect(gray.getAttribute("aria-disabled")).toBe("true");
    expect(gray.textContent).toContain("已送出");
    expect(host.querySelectorAll("a.waiting-card").length).toBe(4);
  });

  it("成功那一刻灰卡就消失，讀回新資料前後都不閃回", async () => {
    const { host, set } = await mount(five);
    await act(async () => {
      beginDecision(1, signatureOf(five[0]));
    });
    await act(async () => {
      settleDecision(1, true);
    });
    expect(nos(host)).toEqual([2, 3, 4, 5]);
    expect(host.querySelector(".waiting-card-sent")).toBeNull();
    expect(count(host)).toBe("4");
    expect(host.textContent).toContain("4 筆");
    // 讀回來的還是舊資料：照樣不出現。
    await act(async () => {
      reconcile([...five]);
    });
    await set([...five]);
    expect(nos(host)).toEqual([2, 3, 4, 5]);
    const rest = five.slice(1);
    await act(async () => {
      reconcile(rest);
    });
    await set(rest);
    expect(nos(host)).toEqual([2, 3, 4, 5]);
    expect(host.querySelector(".waiting-card-sent")).toBeNull();
  });

  it("失敗：恢復原位、可以點、筆數加回來", async () => {
    const { host } = await mount(five);
    await act(async () => {
      beginDecision(1, signatureOf(five[0]));
    });
    await act(async () => {
      settleDecision(1, false);
    });
    expect(nos(host)).toEqual([1, 2, 3, 4, 5]);
    expect(count(host)).toBe("5");
    expect(host.querySelector(".waiting-card-sent")).toBeNull();
    expect(host.querySelectorAll("a.waiting-card").length).toBe(5);
  });

  it("上方狀態卡的筆數跟列表一起少；失敗後兩處都加回來", async () => {
    const { host } = await mount(five, true);
    const card = (attr: string): string => host.querySelector(`[data-cell="waiting"] [${attr}]`)!.textContent ?? "";
    expect([card("data-count"), card("data-owner"), count(host)]).toEqual(["5", "5", "5"]);
    await act(async () => {
      beginDecision(1, signatureOf(five[0]));
    });
    expect([card("data-count"), card("data-owner"), count(host)]).toEqual(["4", "4", "4"]);
    expect(host.querySelector('[data-cell="waiting"]')!.textContent).not.toContain("#1任務 1");
    await act(async () => {
      settleDecision(1, false);
    });
    expect([card("data-count"), card("data-owner"), count(host)]).toEqual(["5", "5", "5"]);
    await act(async () => {
      beginDecision(1, signatureOf(five[0]));
      settleDecision(1, true);
    });
    expect([card("data-count"), card("data-owner"), count(host)]).toEqual(["4", "4", "4"]);
  });

  it("判定不做成功：帶 fac-wont-do 的換成「確認不做，關掉任務」那張卡，不灰", async () => {
    const wont = owner(1, "2026-01-01T00:00:00Z", ["fac-wont-do"]);
    const { host } = await mount([wont, ...five.slice(1)]);
    await act(async () => {
      beginDecision(1, signatureOf(wont));
      settleDecision(1, true);
    });
    expect(host.querySelector(".waiting-card-sent")).toBeNull();
    expect(host.textContent).toContain("確認不做，關掉任務");
    expect(count(host)).toBe("5");
  });

  it("清掉之後同一筆又有東西要決定：照常出現", async () => {
    const { host, set } = await mount(five);
    await act(async () => {
      beginDecision(1, signatureOf(five[0]));
      settleDecision(1, true);
    });
    const rest = five.slice(1);
    await act(async () => {
      reconcile(rest);
    });
    const again = owner(1, "2026-01-10T00:00:00Z");
    await set([...rest, again]);
    expect(host.querySelector(".waiting-card-sent")).toBeNull();
    expect(host.querySelectorAll("a.waiting-card").length).toBe(5);
    expect(count(host)).toBe("5");
  });
});
