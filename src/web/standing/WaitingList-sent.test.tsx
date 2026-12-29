// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { GateSettings, SpecFeature, Task } from "../../shared/model.ts";
import { PARKED_LINE } from "../../shared/handling.ts";
import { deriveSeverity } from "../../shared/severity.ts";
import {
  beginDecision,
  clearSentDecisions,
  lockButton,
  reconcile,
  settleButton,
  settleDecision,
  signatureOf,
} from "../actions/sentDecision.ts";
import { WontDoActions } from "../actions/WontDo.tsx";
import { WithFeed } from "../feedback/WithFeed.tsx";
import { Providers } from "../Providers.tsx";
import { GateSettingsContext } from "../settings/GateSettingsContext.tsx";
import { Spec } from "../task/stations/Spec.tsx";
import { TriageButtons } from "../task/stations/TriageButtons.tsx";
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

function owner(n: number, since: string, labels: string[] = [], over: Record<string, unknown> = {}): Task {
  return {
    number: n,
    title: `任務 ${n}`,
    body: "",
    state: "open",
    status_labels: labels,
    gate_labels: [],
    kind_labels: [],
    line: { stations: [], waiting: ["核准"], waiting_items: [{ kind: "spec-gate", text: "核准", gate: "requirements", cell: "requirements" }] },
    label_events: [],
    place: { box: "規格關卡", state: "waiting", since },
    pulls: [],
    severity: deriveSeverity(["fac-sev-normal"]),
    ...over,
  } as unknown as Task;
}

const day = (n: number): string => `2026-01-0${n}T00:00:00Z`;

// 1 最舊所以排最前；按下的是 1。
const five = [1, 2, 3, 4, 5].map((n) => owner(n, day(n)));

// 三個分頁各三筆。1 親自決定，11 待開工，21 自動決定都是該分頁最舊的。
const parked = [11, 12, 13].map((n, i) =>
  owner(n, day(i + 1), ["fac-needs-decision"], { body: PARKED_LINE, place: { box: "待裁決", state: "waiting", since: day(i + 1) } }),
);
const auto = [21, 22, 23].map((n, i) =>
  owner(n, day(i + 1), [], { line: { stations: [], waiting: ["核准"], waiting_items: [{ kind: "spec-gate", text: "核准", gate: "design", cell: "design" }] } }),
);
const three = [...five.slice(0, 3), ...parked, ...auto];

// 按下決定鈕做的兩件事（actions/common.tsx）：「下一筆」的紀錄與按鈕鎖。
const press = (t: Task): void => {
  beginDecision(t.number, signatureOf(t));
  lockButton(`${t.number}:x`, t.number, signatureOf(t));
};
const finish = (t: Task, ok: boolean): void => {
  settleDecision(t.number, ok);
  settleButton(`${t.number}:x`, ok);
};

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
    <WithFeed>
      <GateSettingsContext.Provider value={settings}>{node}</GateSettingsContext.Provider>
    </WithFeed>
  </Providers>
);

async function mount(
  tasks: Task[],
  withStatus = false,
  extra: ReactNode = null,
  get: (url: string) => Response = () => new Response("{}", { status: 404 }),
): Promise<{ host: HTMLElement; set: (t: Task[]) => Promise<void> }> {
  vi.stubGlobal("fetch", vi.fn(async (url: string) => get(String(url))));
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  const set = async (t: Task[]): Promise<void> => {
    await act(async () => {
      root.render(
        wrap(
          <>
            {extra}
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
const count = (host: HTMLElement, tab = "owner"): string => host.querySelector(`.handling-tab-${tab} .handling-tab-count`)!.textContent ?? "";
const open = async (host: HTMLElement, tab: string): Promise<void> => {
  await act(async () => {
    host.querySelector<HTMLElement>(`.handling-tab-${tab}`)!.click();
  });
};
const card = (host: HTMLElement, n: number): HTMLElement =>
  [...host.querySelectorAll<HTMLElement>(".waiting-card")].find((c) => c.querySelector(".task-no")?.textContent === `#${n}`)!;

describe("首頁灰卡", () => {
  it("已送出：灰卡不可點、排最後、筆數 5 變 4", async () => {
    const { host } = await mount(five);
    expect(count(host)).toBe("5");
    await act(async () => press(five[0]!));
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
    await act(async () => press(five[0]!));
    await act(async () => finish(five[0]!, true));
    expect(nos(host)).toEqual([2, 3, 4, 5]);
    expect(host.querySelector(".waiting-card-sent")).toBeNull();
    expect(count(host)).toBe("4");
    expect(host.textContent).toContain("4 筆");
    // 讀回來的還是舊資料：照樣不出現。
    await act(async () => reconcile([...five]));
    await set([...five]);
    expect(nos(host)).toEqual([2, 3, 4, 5]);
    const rest = five.slice(1);
    await act(async () => reconcile(rest));
    await set(rest);
    expect(nos(host)).toEqual([2, 3, 4, 5]);
    // 晚到的舊資料：「下一筆」那份紀錄已經放手，卡片照樣不閃回。
    await set([...five]);
    expect(nos(host)).toEqual([2, 3, 4, 5]);
    expect(host.querySelector(".waiting-card-sent")).toBeNull();
  });

  it("失敗：恢復原位、可以點、筆數加回來", async () => {
    const { host } = await mount(five);
    await act(async () => press(five[0]!));
    await act(async () => finish(five[0]!, false));
    expect(nos(host)).toEqual([1, 2, 3, 4, 5]);
    expect(count(host)).toBe("5");
    expect(host.querySelector(".waiting-card-sent")).toBeNull();
    expect(host.querySelectorAll("a.waiting-card").length).toBe(5);
  });

  it("上方狀態卡的筆數跟列表一起少；失敗後兩處都加回來", async () => {
    const { host } = await mount(five, true);
    const cell = (attr: string): string => host.querySelector(`[data-cell="waiting"] [${attr}]`)!.textContent ?? "";
    expect([cell("data-count"), cell("data-owner"), count(host)]).toEqual(["5", "5", "5"]);
    await act(async () => press(five[0]!));
    expect([cell("data-count"), cell("data-owner"), count(host)]).toEqual(["4", "4", "4"]);
    expect(host.querySelector('[data-cell="waiting"]')!.textContent).not.toContain("#1任務 1");
    await act(async () => finish(five[0]!, false));
    expect([cell("data-count"), cell("data-owner"), count(host)]).toEqual(["5", "5", "5"]);
    await act(async () => {
      press(five[0]!);
      finish(five[0]!, true);
    });
    expect([cell("data-count"), cell("data-owner"), count(host)]).toEqual(["4", "4", "4"]);
  });

  it("清掉之後同一筆又有東西要決定：照常出現", async () => {
    const { host, set } = await mount(five);
    await act(async () => {
      press(five[0]!);
      finish(five[0]!, true);
    });
    const rest = five.slice(1);
    await act(async () => reconcile(rest));
    const again = owner(1, "2026-01-10T00:00:00Z");
    await set([...rest, again]);
    expect(host.querySelector(".waiting-card-sent")).toBeNull();
    expect(host.querySelectorAll("a.waiting-card").length).toBe(5);
    expect(count(host)).toBe("5");
  });
});

describe.each([
  { tab: "owner", list: five.slice(0, 3) },
  { tab: "parked", list: parked },
  { tab: "auto", list: auto },
])("三個分頁的灰卡：$tab", ({ tab, list }) => {
  const [first, second, third] = list.map((t) => t.number) as [number, number, number];
  const target = list[0]!;

  it("送出中：灰卡排最後、不是連結、鍵盤選不到、筆數少 1", async () => {
    const { host } = await mount(three);
    await open(host, tab);
    expect([nos(host), count(host, tab)]).toEqual([[first, second, third], "3"]);
    await act(async () => press(target));
    expect([nos(host), count(host, tab)]).toEqual([[second, third, first], "2"]);
    const gray = card(host, first);
    expect(gray.tagName).toBe("DIV");
    expect(gray.matches(".waiting-card-sent[data-sent][aria-disabled='true']")).toBe(true);
    expect(gray.matches("[tabindex]")).toBe(false);
    expect(gray.querySelector("a, button, input, [tabindex]")).toBeNull();
    // 只畫框、編號、已送出、標題。
    expect(gray.querySelector(".waiting-box")!.textContent).toBe(target.place!.box);
    expect(gray.textContent).toBe(`${target.place!.box}#${first}已送出任務 ${first}`);
    // 標題的筆數也不算。
    expect(host.textContent).toContain("8 筆");
  });

  it("失敗：原位、可以點、筆數加回", async () => {
    const { host } = await mount(three);
    await open(host, tab);
    await act(async () => press(target));
    await act(async () => finish(target, false));
    expect([nos(host), count(host, tab)]).toEqual([[first, second, third], "3"]);
    expect(card(host, first).tagName).toBe("A");
  });

  it("成功：清掉，讀到舊資料也不閃回", async () => {
    const { host, set } = await mount(three);
    await open(host, tab);
    await act(async () => press(target));
    await act(async () => finish(target, true));
    expect([nos(host), count(host, tab)]).toEqual([[second, third], "2"]);
    await act(async () => reconcile(three.filter((t) => t !== target)));
    await set([...three]);
    expect([nos(host), count(host, tab)]).toEqual([[second, third], "2"]);
  });

  it("現況列「待決定」那一格不列、也不算已送出的", async () => {
    const { host } = await mount(three, true);
    const cell = (attr: string): string => host.querySelector(`[data-cell="waiting"] [${attr}]`)!.textContent ?? "";
    expect([cell("data-count"), cell(`data-${tab}`)]).toEqual(["9", "3"]);
    await act(async () => press(target));
    expect([cell("data-count"), cell(`data-${tab}`)]).toEqual(["8", "2"]);
    expect(host.querySelector('[data-cell="waiting"]')!.textContent).not.toContain(`#${first}任務 ${first}`);
  });
});

// 送出停在半路，測試自己放行。回傳放行函式。
function deferred(result: { ok: boolean; error?: string } = { ok: true }): () => Promise<void> {
  let release: () => void = () => {};
  vi.stubGlobal("fetch", () => new Promise<Response>((r) => (release = () => r(new Response(JSON.stringify(result))))));
  return async () => {
    await act(async () => release());
    await act(async () => {});
  };
}

const click = async (host: HTMLElement, label: string): Promise<void> => {
  await act(async () => {
    [...host.querySelectorAll("button")].find((b) => b.textContent === label)!.click();
  });
};

describe("真的按鈕送出", () => {
  const wont = owner(1, day(1), ["fac-wont-do"], { place: { box: "不處理", state: "waiting", since: day(1) } });

  it.each(["關掉", "送回分辨"])("「不處理」的任務按「%s」：同一套行為", async (label) => {
    const { host } = await mount([wont, ...five.slice(1)], false, <WontDoActions task={wont} onDone={() => {}} />);
    const release = deferred();
    await click(host, label);
    expect(nos(host)).toEqual([2, 3, 4, 5, 1]);
    expect(count(host)).toBe("4");
    expect(card(host, 1).matches(".waiting-card-sent")).toBe(true);
    await release();
    expect(nos(host)).toEqual([2, 3, 4, 5]);
  });

  it("「判定不做」成功而讀到新資料：親自決定畫「確認不做，關掉任務」那張卡", async () => {
    const before = owner(1, day(1), ["fac-needs-decision"], { place: { box: "待裁決", state: "waiting", since: day(1) } });
    const { host, set } = await mount([before, ...five.slice(1)], false, <TriageButtons task={before} scene="deciding" onDone={() => {}} />);
    const release = deferred();
    await click(host, "判定不做");
    expect(card(host, 1).matches(".waiting-card-sent")).toBe(true);
    await release();
    expect(nos(host)).toEqual([2, 3, 4, 5]);
    await set([owner(1, day(9), ["fac-wont-do"], { place: { box: "不處理", state: "waiting", since: day(9) } }), ...five.slice(1)]);
    expect(host.querySelector(".waiting-card-sent")).toBeNull();
    expect(card(host, 1).textContent).toContain("確認不做，關掉任務");
    expect(count(host)).toBe("5");
  });

  // 側邊抽屜裡的任務頁掛在待決定清單的 provider 外面：這裡一樣不掛 provider。
  it.each(["核准", "退回"])("抽屜裡的規格「%s」：列表的卡變灰，成功後清掉，筆數少 1", async (action) => {
    const gated = five[0]!;
    const feature: SpecFeature = {
      name: "drawer-gate",
      issue: gated.number,
      spec_json: {
        content: JSON.stringify({ approvals: { requirements: { generated: true, approved: false }, design: { generated: false, approved: false }, tasks: { generated: false, approved: false } } }),
        sha: `S-${action}`,
      },
      files: { "requirements.md": { content: "需求全文", sha: "R1" } },
    };
    const { host } = await mount(
      five,
      false,
      <Spec task={gated} tasks={[]} spec={{ phase: "loaded", feature }} relation={undefined} waiting onSpecDone={() => {}} />,
    );
    // 規格的歷史讀完（這裡是讀不到）才排得出核准列。
    await act(async () => {});
    const release = deferred();
    if (action === "核准") await click(host, "核准");
    else {
      await click(host, "退回");
      const field = host.querySelector("textarea")!;
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(field, "不清楚");
        field.dispatchEvent(new Event("input", { bubbles: true }));
      });
      await click(host, "送出退回");
    }
    expect(card(host, 1).matches(".waiting-card-sent")).toBe(true);
    expect(nos(host)).toEqual([2, 3, 4, 5, 1]);
    expect(count(host)).toBe("4");
    await release();
    expect(nos(host)).toEqual([2, 3, 4, 5]);
    expect(count(host)).toBe("4");
  });

  it.each([
    { outcome: "成功後清掉", result: { ok: true }, after: [2, 3, 4, 5], left: "4" },
    { outcome: "失敗後恢復", result: { ok: false, error: "壞了" }, after: [1, 2, 3, 4, 5], left: "5" },
  ])("「標註並退回 requirements」：列表的卡變灰，$outcome", async ({ result, after, left }) => {
    const gated = five[0]!;
    const feature: SpecFeature = {
      name: "annotate-gate",
      issue: gated.number,
      spec_json: {
        content: JSON.stringify({ approvals: { requirements: { generated: true, approved: false }, design: { generated: false, approved: false }, tasks: { generated: false, approved: false } } }),
        sha: `A-${left}`,
      },
      files: { "requirements.md": { content: "需求全文", sha: "R1" }, "ui/A.html": { content: "<p>a</p>", sha: "U1" } },
    };
    const plans = { origin: "http://127.0.0.1:4871", plans: [{ name: "A.html", ok: true }] };
    const { host } = await mount(
      five,
      false,
      <Spec task={gated} tasks={[]} spec={{ phase: "loaded", feature }} relation={undefined} waiting onSpecDone={() => {}} doc="screen" />,
      (url) => (url.endsWith("/plans") ? new Response(JSON.stringify(plans)) : new Response("{}", { status: 404 })),
    );
    // 規格的歷史與方案清單讀完才排得出標註入口。
    await act(async () => {});
    await click(host, "標註畫面方案");
    await click(host, "選這個方案");
    const release = deferred(result);
    await click(host, "送出並退回 requirements");
    expect(card(host, 1).matches(".waiting-card-sent")).toBe(true);
    expect(nos(host)).toEqual([2, 3, 4, 5, 1]);
    expect(count(host)).toBe("4");
    await release();
    expect(nos(host)).toEqual(after);
    expect(count(host)).toBe(left);
    expect(host.querySelector(".waiting-card-sent")).toBeNull();
  });

  it("停下來那一列按「重新派工」：列表的卡變灰", async () => {
    const stopped = owner(1, day(1), [], { dispatch_stopped: { reason: "工人失敗" } });
    const { host } = await mount([stopped, ...five.slice(1)], false, <TriageButtons task={stopped} scene="failed" onDone={() => {}} />);
    const release = deferred();
    await click(host, "重新派工");
    expect(nos(host)).toEqual([2, 3, 4, 5, 1]);
    expect(card(host, 1).matches(".waiting-card-sent")).toBe(true);
    await release();
    expect(nos(host)).toEqual([2, 3, 4, 5]);
  });
});
