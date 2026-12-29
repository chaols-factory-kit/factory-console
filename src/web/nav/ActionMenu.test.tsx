// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { useDispatch } from "../dispatch/DispatchButton.tsx";
import { WithFeed } from "../feedback/WithFeed.tsx";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { ActionMenu } from "./ActionMenu.tsx";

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
  vi.useRealTimers();
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

interface Job {
  issue: number;
  label: string;
  skill: string;
}
interface Fx {
  running: boolean;
  jobs: Job[];
  runOk: boolean;
  runError: string;
  taskOk: boolean;
  taskError: string;
}

// fetch 的樣子：讀狀態回 fx 現在的樣子；/api/dispatch/run 回成功或失敗；/api/tasks 同理。
function stubFetch(fx: Partial<Fx> = {}): { f: ReturnType<typeof vi.fn>; state: Fx } {
  const state: Fx = { running: false, jobs: [], runOk: true, runError: "預覽不跑派工", taskOk: true, taskError: "開不了", ...fx };
  const f = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === "/api/dispatch" && init === undefined)
      return new Response(JSON.stringify({ running: state.running, jobs: state.jobs, others: [], stderr: "" }));
    if (url === "/api/dispatch/run")
      return state.runOk
        ? new Response(JSON.stringify({ ok: true }))
        : new Response(JSON.stringify({ ok: false, error: state.runError }), { status: 500 });
    if (url === "/api/tasks")
      return state.taskOk
        ? new Response(JSON.stringify({ ok: true }))
        : new Response(JSON.stringify({ ok: false, error: state.taskError }), { status: 500 });
    return new Response("nope", { status: 500 });
  });
  vi.stubGlobal("fetch", f);
  return { f, state };
}

function Harness(): ReactNode {
  const dispatch = useDispatch();
  return <ActionMenu dispatch={dispatch} />;
}

async function mount(): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(
      <Providers forceColorScheme="light">
        <WithFeed>
          <Harness />
        </WithFeed>
      </Providers>,
    );
  });
  return host;
}

const trigger = (): HTMLButtonElement => document.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')!;
const items = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')];
const dialog = (): HTMLElement | null => document.querySelector<HTMLElement>('[role="dialog"]');
const click = async (el: Element): Promise<void> => {
  await act(async () => {
    (el as HTMLElement).click();
  });
};
const key = async (el: Element, k: string): Promise<void> => {
  await act(async () => {
    el.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
  });
};
const type = async (el: HTMLInputElement | HTMLTextAreaElement, v: string): Promise<void> => {
  const proto = el instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
};
const runCalls = (f: ReturnType<typeof vi.fn>): number => f.mock.calls.filter((c) => c[0] === "/api/dispatch/run").length;

async function pick(label: string): Promise<void> {
  await click(trigger());
  await click(items().find((i) => i.textContent === label)!);
}

describe("7 動作按鈕與選單", () => {
  it("按鈕有 icon 與文字、aria-haspopup=menu、aria-expanded；點了展開四項依序跑派工、新任務、啟動外迴圈、工廠外迴圈", async () => {
    stubFetch();
    await mount();
    const t = trigger();
    expect(t.querySelector("svg")).not.toBeNull();
    expect(t.textContent).toBe("動作");
    expect(t.getAttribute("aria-expanded")).toBe("false");
    expect(items()).toHaveLength(0);
    await click(t);
    expect(t.getAttribute("aria-expanded")).toBe("true");
    expect(items().map((i) => i.querySelector("[data-name]")?.textContent)).toEqual(["跑派工", "新任務", "啟動外迴圈", "工廠外迴圈"]);
    for (const i of items()) expect(i.querySelector("svg"), i.textContent ?? "").not.toBeNull();
  });

  it("Escape 收起，焦點回按鈕；點外面收起", async () => {
    stubFetch();
    await mount();
    await click(trigger());
    await key(items()[0]!, "Escape");
    expect(items()).toHaveLength(0);
    expect(document.activeElement).toBe(trigger());
    await click(trigger());
    await act(async () => {
      document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    });
    expect(items()).toHaveLength(0);
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
  });

  it("鍵盤：Enter 開、焦點落第一項、ArrowDown／ArrowUp 繞著四項移動、Enter 選", async () => {
    stubFetch();
    await mount();
    await key(trigger(), "Enter");
    expect(items()).toHaveLength(4);
    expect(document.activeElement).toBe(items()[0]);
    await key(items()[0]!, "ArrowDown");
    expect(document.activeElement).toBe(items()[1]);
    await key(items()[1]!, "ArrowUp");
    expect(document.activeElement).toBe(items()[0]);
    await key(items()[0]!, "ArrowUp");
    expect(document.activeElement).toBe(items()[3]);
    await key(items()[3]!, "ArrowDown");
    expect(document.activeElement).toBe(items()[0]);
    await key(items()[0]!, "ArrowDown");
    await key(items()[1]!, "Enter");
    expect(items()).toHaveLength(0);
    expect(dialog()!.textContent).toContain("標題");
  });

  it("選了之後選單收起，開對應的視窗", async () => {
    stubFetch();
    await mount();
    await pick("新任務");
    expect(items()).toHaveLength(0);
    expect(dialog()!.querySelector("form")).not.toBeNull();
  });
});

describe("8 跑派工視窗", () => {
  it("選跑派工：開視窗，送一次 /api/dispatch/run，body 是 {}；回應回來顯示清單", async () => {
    const { f, state } = stubFetch();
    await mount();
    state.jobs = [{ issue: 5, label: "fac-ready", skill: "fac-implement" }];
    f.mockClear();
    await pick("跑派工");
    expect(runCalls(f)).toBe(1);
    const call = f.mock.calls.find((c) => c[0] === "/api/dispatch/run")!;
    expect((call[1] as RequestInit).method).toBe("POST");
    expect(JSON.parse((call[1] as RequestInit).body as string)).toEqual({});
    const d = dialog()!;
    expect(d.getAttribute("aria-modal")).toBe("true");
    expect(d.textContent!.replace(/\s+/g, " ")).toContain("#5 fac-ready fac-implement");
  });

  it("沒派任何任務：寫「沒有派任何任務」", async () => {
    stubFetch();
    await mount();
    await pick("跑派工");
    expect(dialog()!.textContent).toContain("沒有派任何任務");
  });

  it("進行中：視窗寫進行中，按鈕與選單項目仍是「動作」「跑派工」；沒有回應清單", async () => {
    stubFetch({ running: true });
    await mount();
    await pick("跑派工");
    expect(dialog()!.textContent).toContain("進行中");
    expect(dialog()!.textContent).not.toContain("這一輪派了");
    await click(trigger());
    expect(items()[0]!.textContent).toBe("跑派工");
    expect(trigger().textContent).not.toContain("進行中");
  });

  it("失敗：顯示原因，沒有成功字樣", async () => {
    stubFetch({ runOk: false, runError: "預覽不跑派工" });
    await mount();
    await pick("跑派工");
    const t = dialog()!.textContent!;
    expect(t).toContain("預覽不跑派工");
    expect(t).not.toContain("成功");
  });

  it("進行中再選跑派工：只開視窗，不再送第二次 /api/dispatch/run", async () => {
    const { f } = stubFetch({ running: true });
    await mount();
    f.mockClear();
    await pick("跑派工");
    expect(runCalls(f)).toBe(0);
    expect(dialog()).not.toBeNull();
  });

  it("關閉鈕、Escape、點外面都關，關掉後焦點是動作按鈕", async () => {
    stubFetch({ running: true });
    await mount();
    await pick("跑派工");
    await click(dialog()!.querySelector('button[aria-label="關閉"]')!);
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(trigger());

    await pick("跑派工");
    await key(dialog()!, "Escape");
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(trigger());

    await pick("跑派工");
    await click(document.querySelector(".mantine-Modal-overlay")!);
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(trigger());
  });

  it("關掉視窗派工繼續：useDispatch 仍每 3 秒重讀", async () => {
    vi.useFakeTimers();
    const { f } = stubFetch({ running: true });
    await mount();
    await pick("跑派工");
    await click(dialog()!.querySelector('button[aria-label="關閉"]')!);
    f.mockClear();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3100);
    });
    expect(f.mock.calls.filter((c) => c[0] === "/api/dispatch").length).toBeGreaterThanOrEqual(1);
  });
});

describe("9 新任務視窗", () => {
  const fields = (): { title: HTMLInputElement; body: HTMLTextAreaElement } => ({
    title: dialog()!.querySelector<HTMLInputElement>("input")!,
    body: dialog()!.querySelector<HTMLTextAreaElement>("textarea")!,
  });
  const submit = async (): Promise<void> => {
    await act(async () => {
      dialog()!.querySelector<HTMLFormElement>("form")!.requestSubmit();
    });
  };

  it("role=dialog、aria-modal=true；請求是 POST /api/tasks，{title, body}，沒有標籤欄位", async () => {
    const { f } = stubFetch();
    await mount();
    await pick("新任務");
    expect(dialog()!.getAttribute("aria-modal")).toBe("true");
    await type(fields().title, "標題一");
    await type(fields().body, "內文一");
    f.mockClear();
    await submit();
    const call = f.mock.calls.find((c) => c[0] === "/api/tasks")!;
    expect((call[1] as RequestInit).method).toBe("POST");
    const sent = JSON.parse((call[1] as RequestInit).body as string) as Record<string, unknown>;
    expect(sent).toEqual({ title: "標題一", body: "內文一" });
    expect(Object.keys(sent)).not.toContain("labels");
  });

  it("成功：視窗關掉，焦點回動作按鈕", async () => {
    stubFetch();
    await mount();
    await pick("新任務");
    await type(fields().title, "標題一");
    await submit();
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(trigger());
  });

  it("失敗：視窗仍開、欄位值還在、顯示原因", async () => {
    stubFetch({ taskOk: false, taskError: "開不了" });
    await mount();
    await pick("新任務");
    await type(fields().title, "標題一");
    await type(fields().body, "內文一");
    await submit();
    expect(dialog()).not.toBeNull();
    expect(fields().title.value).toBe("標題一");
    expect(fields().body.value).toBe("內文一");
    // 失敗原因在右上角的卡裡（測試用 WithFeed 攤開），不在視窗裡
    expect(document.body.textContent).toContain("開不了");
  });

  it("有填內容：點外面不關；Escape 與關閉鈕照關", async () => {
    stubFetch();
    await mount();
    await pick("新任務");
    await type(fields().title, "打到一半");
    await click(document.querySelector(".mantine-Modal-overlay")!);
    expect(dialog()).not.toBeNull();
    expect(fields().title.value).toBe("打到一半");
    await click(dialog()!.querySelector('button[aria-label="關閉"]')!);
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(trigger());
    await pick("新任務");
    expect(fields().title.value).toBe("");
    await type(fields().body, "x");
    await key(dialog()!, "Escape");
    expect(dialog()).toBeNull();
  });

  it("沒填內容：點外面就關；清空之後也算沒填", async () => {
    stubFetch();
    await mount();
    await pick("新任務");
    await click(document.querySelector(".mantine-Modal-overlay")!);
    expect(dialog()).toBeNull();
    await pick("新任務");
    await type(fields().title, "a");
    await type(fields().title, "");
    await click(document.querySelector(".mantine-Modal-overlay")!);
    expect(dialog()).toBeNull();
  });
});

describe("10 請求預算", () => {
  // 選單每打開一次讀一次外迴圈（specs/outer-loop-page/design.md 的成本表），除此之外沒有請求。
  it("打開與關閉選單與兩個視窗而不派工、不送出：只有每打開一次讀一次外迴圈", async () => {
    const { f } = stubFetch();
    await mount();
    f.mockClear();
    await click(trigger());
    await key(items()[0]!, "Escape");
    await pick("新任務");
    await click(dialog()!.querySelector('button[aria-label="關閉"]')!);
    await click(trigger());
    await act(async () => {
      document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    });
    // 打開了三次：選單、為了選「新任務」、最後一次。
    expect(f.mock.calls.map((c) => c[0])).toEqual(["/api/outer-loop", "/api/outer-loop", "/api/outer-loop"]);
  });

  it("派工一次只送一次 /api/dispatch/run；總請求不超過上限 3（一次送出、兩次重讀），另加打開選單那一次外迴圈", async () => {
    const { f } = stubFetch();
    await mount();
    f.mockClear();
    await pick("跑派工");
    expect(runCalls(f)).toBe(1);
    expect(f.mock.calls.filter((c) => c[0] === "/api/outer-loop")).toHaveLength(1);
    expect(f.mock.calls.filter((c) => c[0] !== "/api/outer-loop").length).toBeLessThanOrEqual(3);
  });
});
