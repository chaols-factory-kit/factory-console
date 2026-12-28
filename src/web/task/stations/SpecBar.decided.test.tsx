// @vitest-environment jsdom
// 決定過的那一版，按鈕不回到可以按（specs/stay-after-decision B2）。
import { act } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { DOC_STALE, type SpecFeature } from "../../../shared/model.ts";
import { clearSentDecisions, closeBar } from "../../actions/sentDecision.ts";
import { cleanupTestRoots, createTestRoot } from "../../testRoots.ts";
import { TestShell } from "../../testing.tsx";
import { SpecBar } from "./SpecBar.tsx";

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

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanupTestRoots();
  clearSentDecisions();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
  window.sessionStorage.clear();
});

type Gate = "requirements" | "design" | "tasks";
const GATES: Gate[] = ["requirements", "design", "tasks"];
const SHOWN: Record<Gate, string> = { requirements: "需求與畫面", design: "設計", tasks: "拆單" };

// 每一條測試用自己的功能名稱：決定紀錄是整個分頁共用的。
let serial = 0;
const nextName = (): string => `decided-${++serial}`;

function feature(name: string, gate: Gate, sha = "S1"): SpecFeature {
  const at = GATES.indexOf(gate);
  const approvals = Object.fromEntries(GATES.map((g, i) => [g, { generated: i <= at, approved: i < at }]));
  return {
    name,
    issue: 7,
    spec_json: { content: JSON.stringify({ approvals }), sha },
    files: {
      "requirements.md": { content: "需求全文", sha: "R1" },
      "design.md": { content: "設計全文", sha: "D1" },
      "tasks.md": { content: "拆單全文", sha: "T1" },
    },
  };
}

// 每一個 POST 停著，測試自己決定什麼時候回、回什麼。
function stubPost(): (ok: boolean, error?: string) => Promise<void> {
  let resolve: (r: Response) => void = () => {};
  vi.stubGlobal(
    "fetch",
    vi.fn((_url: string, init?: RequestInit) =>
      init?.method === "POST"
        ? new Promise<Response>((r) => {
            resolve = r;
          })
        : new Promise<Response>(() => {}),
    ),
  );
  return async (ok, error = "壞了") => {
    await act(async () => {
      resolve(new Response(JSON.stringify(ok ? { ok: true } : { ok: false, error })));
      await vi.advanceTimersByTimeAsync(0);
    });
  };
}

interface Mounted {
  host: HTMLElement;
  render: (f: SpecFeature) => Promise<void>;
  // 卸掉再掛一個新的：元件自己的狀態全部丟掉。
  remount: (f: SpecFeature) => Promise<void>;
  stale: ReturnType<typeof vi.fn>;
  done: ReturnType<typeof vi.fn>;
}

async function mount(f: SpecFeature, onStale = false): Promise<Mounted> {
  const host = document.createElement("div");
  document.body.append(host);
  let root: Root = createTestRoot(host);
  const done = vi.fn();
  const stale = vi.fn();
  let key = 0;
  const render = async (next: SpecFeature): Promise<void> => {
    await act(async () => {
      root.render(
        <TestShell>
          <SpecBar key={key} feature={next} onDone={done} {...(onStale ? { onStale: stale } : {})} />
        </TestShell>,
      );
    });
  };
  await render(f);
  return {
    host,
    render,
    remount: async (next) => {
      key += 1;
      await render(next);
    },
    stale,
    done,
  };
}

const buttons = (host: Element): HTMLButtonElement[] => [...host.querySelectorAll<HTMLButtonElement>('[data-block="return-bar"] button')];
const look = (host: Element): [string, boolean][] => buttons(host).map((b) => [(b.textContent ?? "").trim(), b.disabled]);
const press = async (host: Element, text: string): Promise<void> => {
  const b = [...host.querySelectorAll("button")].find((x) => (x.textContent ?? "").trim() === text);
  expect(b, `找不到「${text}」`).toBeDefined();
  await act(async () => b!.click());
};
const type = async (host: Element, v: string): Promise<void> => {
  const el = host.querySelector("textarea")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
};
// 「留在這裡」：下一筆那一條收掉，原本的按鈕列露出來。
const stay = async (): Promise<void> => {
  await act(async () => closeBar(7));
};
const later = async (ms: number): Promise<void> => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};
const approve = async (m: Mounted): Promise<void> => press(m.host, "核准");
const sendBack = async (m: Mounted, reason: string): Promise<void> => {
  await press(m.host, "退回");
  await type(m.host, reason);
  await press(m.host, "送出退回");
};

const IDLE: [string, boolean][] = [
  ["核准", false],
  ["退回", false],
];

describe.each(GATES)("%s 那一道", (gate) => {
  it("按核准而還沒有結果：不能按的已送出與淡掉的退回", async () => {
    const settle = stubPost();
    const m = await mount(feature(nextName(), gate));
    await approve(m);
    await stay();
    expect(look(m.host)).toEqual([
      ["已送出", true],
      ["退回", true],
    ]);
    expect(buttons(m.host)[1]!.dataset.state).toBe("locked");
    await settle(true);
  });

  it("按送出退回而還沒有結果：原因欄收不掉，送出鈕寫已送出", async () => {
    const settle = stubPost();
    const f = feature(nextName(), gate);
    const m = await mount(f);
    await sendBack(m, "不清楚");
    await stay();
    expect(look(m.host)[0]).toEqual(["已送出", true]);
    // 元件重掛：原因欄沒了，兩顆照紀錄畫
    await m.remount(f);
    expect(look(m.host)).toEqual([
      ["核准", true],
      ["已送出", true],
    ]);
    expect(buttons(m.host)[0]!.dataset.state).toBe("locked");
    await settle(true);
  });

  it("核准成功：過了 2 秒仍不能按，元件重掛後樣子一樣", async () => {
    const settle = stubPost();
    const f = feature(nextName(), gate);
    const m = await mount(f);
    await approve(m);
    await settle(true);
    await stay();
    await later(3000);
    const want: [string, boolean][] = [
      [`已核准 ${SHOWN[gate]}`, true],
      ["退回", true],
    ];
    expect(look(m.host)).toEqual(want);
    await m.remount(f);
    expect(look(m.host)).toEqual(want);
  });

  it("退回成功：過了 2 秒仍不能按，元件重掛後樣子一樣", async () => {
    const settle = stubPost();
    const f = feature(nextName(), gate);
    const m = await mount(f);
    await sendBack(m, "不清楚");
    await settle(true);
    await stay();
    await later(3000);
    const want: [string, boolean][] = [
      ["核准", true],
      [`已退回 ${SHOWN[gate]}`, true],
    ];
    expect(look(m.host)).toEqual(want);
    await m.remount(f);
    expect(look(m.host)).toEqual(want);
  });

  it("spec.json 的版本換了：兩顆回到可以按，上一版的退回原因清空", async () => {
    const settle = stubPost();
    const name = nextName();
    const m = await mount(feature(name, gate));
    await sendBack(m, "上一版的原因");
    await settle(true);
    await stay();
    await m.render(feature(name, gate, "S2"));
    expect(look(m.host)).toEqual(IDLE);
    await press(m.host, "退回");
    expect(m.host.querySelector("textarea")!.value).toBe("");
  });

  it("結果回來之前版本就換了：新版照樣可以按", async () => {
    const settle = stubPost();
    const name = nextName();
    const m = await mount(feature(name, gate));
    await sendBack(m, "上一版的原因");
    await m.render(feature(name, gate, "S2"));
    await settle(true);
    await stay();
    await later(3000);
    expect(look(m.host)).toEqual(IDLE);
    await press(m.host, "退回");
    expect(m.host.querySelector("textarea")!.value).toBe("");
  });

  it("退回送出失敗：原因還在，兩顆回來，不寫已退回", async () => {
    const settle = stubPost();
    const m = await mount(feature(nextName(), gate));
    await sendBack(m, "寫過的原因");
    await settle(false);
    expect(m.host.querySelector("textarea")!.value).toBe("寫過的原因");
    expect(m.host.textContent).not.toContain("已退回");
    await press(m.host, "取消");
    expect(look(m.host)).toEqual(IDLE);
  });

  it("核准送出失敗：兩顆回來，不寫已核准", async () => {
    const settle = stubPost();
    const f = feature(nextName(), gate);
    const m = await mount(f);
    await approve(m);
    await settle(false);
    await later(3000);
    expect(look(m.host)).toEqual(IDLE);
    expect(m.host.textContent).not.toContain("已核准");
    await m.remount(f);
    expect(look(m.host)).toEqual(IDLE);
  });
});

describe("文件被改過", () => {
  it("有給 onStale：只叫它，不叫 onDone；兩顆回來", async () => {
    const settle = stubPost();
    const m = await mount(feature(nextName(), "design"), true);
    await approve(m);
    await settle(false, DOC_STALE);
    expect(m.stale).toHaveBeenCalledTimes(1);
    expect(m.done).not.toHaveBeenCalled();
    expect(look(m.host)).toEqual(IDLE);
  });

  it("沒給 onStale：照舊叫 onDone", async () => {
    const settle = stubPost();
    const m = await mount(feature(nextName(), "design"));
    await approve(m);
    await settle(false, DOC_STALE);
    expect(m.done).toHaveBeenCalledTimes(1);
  });
});
