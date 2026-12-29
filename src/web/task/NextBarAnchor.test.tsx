// @vitest-environment jsdom
// 那一條畫在哪（specs/next-decision-all-sends/design.md 的 A）：一次只在按的那一排畫，那一排卸掉由同一區接手。
import { readFileSync } from "node:fs";
import { act, type ReactNode } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { useSend } from "../actions/common.tsx";
import { beginDecision, clearSentDecisions, settleDecision } from "../actions/sentDecision.ts";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { GO_GUARD_MS, NextBar, NextBarOrphan } from "./NextBar.tsx";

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
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  clearSentDecisions();
  document.body.innerHTML = "";
});

const SIG = { box: "審查關卡", since: "2026-01-01T00:00:00Z" };
const TASK = { number: 7 };

let root: Root;
async function mount(node: ReactNode): Promise<{ host: HTMLElement; render: (next: ReactNode) => Promise<void> }> {
  const host = document.createElement("div");
  document.body.append(host);
  root = createTestRoot(host);
  const render = async (next: ReactNode): Promise<void> => {
    await act(async () => root.render(<Providers>{next}</Providers>));
  };
  await render(node);
  return { host, render };
}

const press = async (anchor?: string): Promise<void> => {
  await act(async () => beginDecision(7, SIG, undefined, anchor));
};

const bars = (host: Element): HTMLElement[] => [...host.querySelectorAll<HTMLElement>('[data-block="next-bar"]')];
const zone = (host: Element, name: string): HTMLElement => host.querySelector<HTMLElement>(`[data-zone="${name}"]`)!;
const hidden = (host: Element, name: string): boolean =>
  zone(host, name).querySelector("button[data-row]")!.closest("[hidden]") !== null;

interface Rows {
  main?: boolean;
  wontdo?: boolean;
  stepback?: boolean;
  flow?: boolean;
}

// 任務頁的形狀：中欄一排加中欄的接手，右欄的接手加兩排。
function Page({ main = true, wontdo = true, stepback = true, flow = false }: Rows): ReactNode {
  return (
    <>
      <div data-zone="mid">
        <div data-zone="main">
          {main ? (
            <NextBar task={TASK} flow={flow}>
              <button type="button" data-row>中欄的按鈕</button>
            </NextBar>
          ) : null}
        </div>
        <NextBarOrphan task={TASK} />
      </div>
      <div data-zone="right">
        <NextBarOrphan task={TASK} zone="rail" />
        <div data-zone="wontdo">
          {wontdo ? (
            <NextBar task={TASK} anchor="rail:wontdo">
              <button type="button" data-row>關掉</button>
            </NextBar>
          ) : null}
        </div>
        <div data-zone="stepback">
          {stepback ? (
            <NextBar task={TASK} anchor="rail:stepback">
              <button type="button" data-row>退回上一個標籤</button>
            </NextBar>
          ) : null}
        </div>
      </div>
    </>
  );
}

describe("兩個位置同時掛著只有一條", () => {
  it("沒給位置是 main：只有中欄那一排換掉，右欄照原樣", async () => {
    const { host } = await mount(<Page />);
    await press();
    expect(bars(host)).toHaveLength(1);
    expect(zone(host, "main").querySelector('[data-block="next-bar"]')).not.toBeNull();
    expect(hidden(host, "main")).toBe(true);
    expect(hidden(host, "wontdo")).toBe(false);
    expect(hidden(host, "stepback")).toBe(false);
  });

  it("右欄那一排按的：只有那一排畫條，中欄與右欄另一排照原樣", async () => {
    const { host } = await mount(<Page />);
    await press("rail:wontdo");
    expect(bars(host)).toHaveLength(1);
    expect(zone(host, "wontdo").querySelector('[data-block="next-bar"]')).not.toBeNull();
    expect(hidden(host, "wontdo")).toBe(true);
    expect(hidden(host, "main")).toBe(false);
    expect(hidden(host, "stepback")).toBe(false);
  });

  it("送出時給的位置記進紀錄：useSend 的 anchor", async () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => {})));
    function Sender(): ReactNode {
      const { send } = useSend(undefined, {
        task: 7,
        actionKey: "7:close",
        label: "關掉",
        decision: true,
        anchor: "rail:wontdo",
      });
      return (
        <button type="button" id="send" onClick={() => void send("/api/tasks/7/close", {})}>
          送
        </button>
      );
    }
    const { host } = await mount(
      <>
        <Sender />
        <Page />
      </>,
    );
    await act(async () => host.querySelector<HTMLButtonElement>("#send")!.click());
    expect(bars(host)).toHaveLength(1);
    expect(zone(host, "wontdo").querySelector('[data-block="next-bar"]')).not.toBeNull();
  });
});

describe("位置卸掉由同一區接手", () => {
  it("中欄那一排卸掉：中欄的接手畫，右欄的接手不畫", async () => {
    const { host, render } = await mount(<Page />);
    await press();
    await render(<Page main={false} />);
    expect(bars(host)).toHaveLength(1);
    expect(zone(host, "mid").querySelector('[data-block="next-bar"]')).not.toBeNull();
  });

  it("右欄那一排卸掉：右欄的接手畫，同一區另一排還掛著也一樣", async () => {
    const { host, render } = await mount(<Page />);
    await press("rail:stepback");
    await render(<Page stepback={false} />);
    expect(bars(host)).toHaveLength(1);
    expect(zone(host, "right").querySelector('[data-block="next-bar"]')).not.toBeNull();
    expect(hidden(host, "main")).toBe(false);
    expect(hidden(host, "wontdo")).toBe(false);
  });

  it("那一排掛回來：接手的收掉，還是只有一條", async () => {
    const { host, render } = await mount(<Page />);
    await press();
    await render(<Page main={false} />);
    await render(<Page />);
    expect(bars(host)).toHaveLength(1);
    expect(zone(host, "main").querySelector('[data-block="next-bar"]')).not.toBeNull();
  });
});

describe("接手的那一條照最後一次畫它的那一排貼不貼底", () => {
  it("原本貼底的，接手後貼底", async () => {
    const { host, render } = await mount(<Page />);
    await press();
    await render(<Page main={false} />);
    expect(bars(host)[0]!.dataset.flow).toBeUndefined();
  });

  it("原本跟在題目後面的，接手後不貼底；結果回來之後也一樣", async () => {
    const { host, render } = await mount(<Page flow />);
    await press();
    await render(<Page main={false} flow />);
    expect(bars(host)[0]!.dataset.flow).toBe("true");
    await act(async () => settleDecision(7, true));
    expect(bars(host)[0]!.dataset.flow).toBe("true");
  });

  it("沒有哪一排畫過它（不知道）：貼底", async () => {
    const { host } = await mount(<Page main={false} />);
    await press();
    expect(bars(host)[0]!.dataset.flow).toBeUndefined();
  });

  it("又按一次：上一次記的不帶過來", async () => {
    const { host, render } = await mount(<Page flow />);
    await press();
    await render(<Page main={false} flow />);
    await press();
    expect(bars(host)[0]!.dataset.flow).toBeUndefined();
  });

  it("呼叫的一側自己給了 flow：照它給的", async () => {
    const { host, render } = await mount(<NextBarOrphan task={TASK} flow />);
    await press();
    expect(bars(host)[0]!.dataset.flow).toBe("true");
    await render(<NextBarOrphan task={TASK} flow={false} />);
    expect(bars(host)[0]!.dataset.flow).toBeUndefined();
  });
});

describe("貼底的那一條不被還沒收掉的按鈕列蓋住", () => {
  // 兩條都貼在底部同一個位置。那一排沒包 NextBar 時（或在別處），接手的那一條要在上面。
  it("疊放順序高過 ReturnBar", () => {
    const layer = (file: string, selector: RegExp): number =>
      Number(selector.exec(readFileSync(file, "utf8"))![1]!.match(/z-index:\s*(\d+)/)![1]);
    expect(layer("src/web/styles.css", /\n\.next-bar\s*\{([^}]*)\}/)).toBeGreaterThan(
      layer("src/web/task/ReturnBar.module.css", /\n\.bar\s*\{([^}]*)\}/),
    );
  });
});

describe("連按兩下不跳頁", () => {
  it(`接手的那一條剛掛上 ${GO_GUARD_MS} 毫秒內「決定下一筆」不吃點擊`, async () => {
    const { DecisionQueueProvider } = await import("./DecisionQueueContext.tsx");
    const next = {
      number: 101,
      title: "下一筆",
      state: "open",
      status_labels: [],
      gate_labels: [],
      place: { box: "規格關卡", state: "waiting", since: SIG.since },
      severity: { level: null, labels: [], conflict: false },
      line: { waiting: [], waiting_items: [{ cell: "requirements" }] },
    } as never;
    const ctx = {
      settings: { status: "ok", gates: [], presets: [], cells: { requirements: "stop" }, reviewed_label: "" } as never,
      parent: () => null,
    };
    const page = (main: boolean): ReactNode => (
      <DecisionQueueProvider value={{ queue: [next], ctx, status: "ready" }}>
        <Page main={main} />
      </DecisionQueueProvider>
    );
    let now = 1_000_000;
    vi.spyOn(Date, "now").mockImplementation(() => now);
    const { host, render } = await mount(page(true));
    await press();
    now += GO_GUARD_MS * 2;
    // 那一排在第一下之後立刻卸掉，第二下落在接手的那一條上
    await render(page(false));
    const click = new MouseEvent("click", { bubbles: true, cancelable: true });
    await act(async () => void bars(host)[0]!.querySelector("a")!.dispatchEvent(click));
    expect(click.defaultPrevented).toBe(true);
  });
});
