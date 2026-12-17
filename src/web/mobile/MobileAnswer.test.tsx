// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Station, Task } from "../../shared/model.ts";
import { RETRIAGE_LABELS } from "../../shared/triage-labels.ts";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { MobileAnswer } from "./MobileAnswer.tsx";

beforeAll(() => {
  // jsdom 沒有 matchMedia（Mantine 要用）。補一個不做事的。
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

function stationOf(station: Station, comments: { body: string; at: string }[]) {
  return { station, visited: true, current: false, skill: "", label_events: [], comments, dispatch: null, trace: null };
}

function task(over: Partial<Task> & { comments?: { body: string; at: string }[]; noTriage?: boolean } = {}): Task {
  const { comments, noTriage, ...rest } = over;
  return {
    number: 7,
    title: "要做一個匯出",
    body: "廠主原本寫的話：我要匯出 CSV",
    state: "open",
    status_labels: ["fac-needs-info"],
    kind_labels: [],
    line: {
      stations: noTriage
        ? []
        : [
            stationOf("分辨", comments ?? [
              { body: "舊的問題", at: "2026-01-09T08:00:00Z" },
              { body: "要匯出哪幾欄？", at: "2026-01-10T09:30:00Z" },
            ]),
          ],
      waiting: [],
      waiting_items: [],
    },
    label_events: [],
    place: null,
    pulls: [],
    severity: { level: null, labels: [], conflict: false },
    ...rest,
  } as unknown as Task;
}

async function mount(t: Task | null, failure: string | null = null): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(
      <Providers>
        <MobileAnswer task={t} failure={failure} number={7} />
      </Providers>,
    );
  });
  return host;
}

const button = (host: HTMLElement, text: string): HTMLButtonElement | undefined =>
  [...host.querySelectorAll("button")].find((b) => b.textContent === text);

async function type(host: HTMLElement, value: string): Promise<void> {
  const ta = host.querySelector("textarea")!;
  await act(async () => {
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    set.call(ta, value);
    ta.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function click(el: HTMLElement): Promise<void> {
  await act(async () => {
    el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  });
}

function stubFetch(result: { status?: number; body: unknown }): ReturnType<typeof vi.fn> {
  const f = vi.fn(async () => new Response(JSON.stringify(result.body), { status: result.status ?? 200 }));
  vi.stubGlobal("fetch", f);
  return f;
}

describe("MobileAnswer 畫面", () => {
  it("有編號、標題、廠主原本寫的話、問題與時間", async () => {
    const host = await mount(task());
    const text = host.textContent ?? "";
    expect(text).toContain("#7");
    expect(text).toContain("要做一個匯出");
    expect(text).toContain("廠主原本寫的話：我要匯出 CSV");
    expect(text).toContain("要匯出哪幾欄？");
    expect(text).not.toContain("舊的問題");
    expect(host.querySelector(".m-ask-at")!.textContent).not.toBe("");
    const h3 = [...host.querySelectorAll("h3")].find((h) => h.textContent === "分辨站的提問")!;
    expect(h3.querySelector(".station-name")!.firstElementChild!.tagName.toLowerCase()).toBe("svg");
  });

  it("第一個內容元素是連到 #/m 的「‹ 待決定」，讀取失敗與找不到時也是", async () => {
    for (const host of [await mount(task()), await mount(null, "HTTP 500"), await mount(null)]) {
      const first = host.querySelector("section")!.firstElementChild as HTMLAnchorElement;
      expect(first.tagName).toBe("A");
      expect(first.getAttribute("href")).toBe("#/m");
      expect(first.textContent).toBe("‹ 待決定");
    }
  });

  it("沒有歷史與關係，有「在電腦版看」的提示", async () => {
    const host = await mount(task());
    expect(host.textContent).toContain("在電腦版看");
    expect(host.textContent).not.toContain("關聯");
  });

  it("任務不是 fac-needs-info：寫「這筆現在不在等回答」，沒有送出按鈕", async () => {
    const host = await mount(task({ status_labels: ["fac-ready"] }));
    expect(host.textContent).toContain("這筆現在不在等回答");
    expect(host.querySelector("textarea")).toBeNull();
    expect(button(host, "送出回答")).toBeUndefined();
    expect(host.querySelector("select")).toBeNull();
    expect(button(host, "改判")).toBeUndefined();
    expect(host.textContent).not.toContain("改判狀態");
  });

  it("等回答的任務：有回答欄、送出與改判", async () => {
    const host = await mount(task());
    expect(host.querySelector("textarea")).not.toBeNull();
    expect(button(host, "送出回答")).toBeDefined();
    expect(host.querySelector("select")).not.toBeNull();
    expect(button(host, "改判")).toBeDefined();
  });

  it("讀不到提問：寫「讀不到提問」，仍可改判", async () => {
    const host = await mount(task({ noTriage: true }));
    expect(host.textContent).toContain("讀不到提問");
    expect(host.querySelector("select")).not.toBeNull();
    expect(button(host, "改判")).toBeDefined();
  });

  it("讀取失敗與找不到任務都有字，不畫送出按鈕", async () => {
    const failed = await mount(null, "HTTP 500");
    expect(failed.textContent).toContain("HTTP 500");
    document.body.innerHTML = "";
    const missing = await mount(null);
    expect(missing.textContent).toContain("找不到");
    expect(button(missing, "送出回答")).toBeUndefined();
  });

  it("改判選項是 RETRIAGE_LABELS 去掉現在的那一個", async () => {
    const host = await mount(task());
    const opts = [...host.querySelectorAll("option")].map((o) => o.getAttribute("value"));
    expect(opts).toEqual(RETRIAGE_LABELS.filter((l) => l !== "fac-needs-info"));
    expect(opts).not.toContain("fac-needs-info");
  });
});

describe("MobileAnswer 送出", () => {
  it("空回答不送，提示要填回答", async () => {
    const f = stubFetch({ body: { ok: true } });
    const host = await mount(task());
    await type(host, "   ");
    await click(button(host, "送出回答")!);
    expect(f).not.toHaveBeenCalled();
    expect(host.textContent).toContain("要填回答");
  });

  it("送出回答：打 /answer，body 與 seen 正確；成功有成功字樣與回首頁連結", async () => {
    const f = stubFetch({ body: { ok: true } });
    const host = await mount(task());
    await type(host, "A 與 B 兩欄");
    await click(button(host, "送出回答")!);
    expect(f).toHaveBeenCalledTimes(1);
    const [path, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(path).toBe("/api/tasks/7/answer");
    expect(JSON.parse(init.body as string)).toEqual({ body: "A 與 B 兩欄", seen: ["fac-needs-info"] });
    expect(host.textContent).toContain("成功");
    expect(host.querySelector('a[href="#/m"]:not(.m-back)')).not.toBeNull();
  });

  it("失敗：畫面有原文，沒有成功字樣", async () => {
    stubFetch({ body: { ok: false, error: "GitHub 說：422 Unprocessable" } });
    const host = await mount(task());
    await type(host, "答");
    await click(button(host, "送出回答")!);
    expect(host.textContent).toContain("GitHub 說：422 Unprocessable");
    expect(host.textContent).not.toContain("成功");
    expect(host.querySelector('a[href="#/m"]:not(.m-back)')).toBeNull();
  });

  it("改判：打 /status，to 是選的那個、seen 是 status_labels", async () => {
    const f = stubFetch({ body: { ok: true } });
    const host = await mount(task());
    const select = host.querySelector("select")!;
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!;
      set.call(select, "fac-wont-do");
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await click(button(host, "改判")!);
    const [path, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(path).toBe("/api/tasks/7/status");
    expect(JSON.parse(init.body as string)).toEqual({ to: "fac-wont-do", seen: ["fac-needs-info"] });
    expect(host.textContent).toContain("成功");
  });
});

describe("手機答覆頁跟著重讀", () => {
  async function mountRe(t: Task): Promise<{ host: HTMLElement; rerender: (t: Task, stale?: boolean) => Promise<void> }> {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createTestRoot(host);
    const view = (x: Task, stale: boolean) => (
      <Providers>
        <MobileAnswer
          task={x}
          failure={null}
          number={7}
          banners={stale ? { stale: { at: "2026-01-01T00:00:00Z", reason: "壞" } } : {}}
        />
      </Providers>
    );
    await act(async () => {
      root.render(view(t, false));
    });
    return {
      host,
      rerender: async (x, stale = false) => {
        await act(async () => {
          root.render(view(x, stale));
        });
      },
    };
  }

  it("回答框的字與改判選項不被重讀洗掉", async () => {
    const m = await mountRe(task());
    await type(m.host, "打到一半");
    const select = m.host.querySelector("select")!;
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!;
      set.call(select, "fac-wont-do");
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await m.rerender(task({ title: "重讀來的新標題" }));
    expect(m.host.textContent).toContain("重讀來的新標題");
    expect(m.host.querySelector("textarea")!.value).toBe("打到一半");
    expect(m.host.querySelector("select")!.value).toBe("fac-wont-do");
  });

  it("重讀回來已不在等回答：寫這筆現在不在等回答，沒有送出鈕", async () => {
    const m = await mountRe(task());
    await m.rerender(task({ status_labels: ["fac-triage"] }));
    expect(m.host.textContent).toContain("這筆現在不在等回答");
    expect(button(m.host, "送出回答")).toBeUndefined();
  });

  it("重讀失敗保留舊任務與字並出橫幅，成功後橫幅消失", async () => {
    const m = await mountRe(task());
    await type(m.host, "字");
    await m.rerender(task(), true);
    expect(m.host.querySelector("[aria-label='重讀失敗']")).not.toBeNull();
    expect(m.host.querySelector("textarea")!.value).toBe("字");
    await m.rerender(task(), false);
    expect(m.host.querySelector("[aria-label='重讀失敗']")).toBeNull();
    expect(m.host.querySelector("textarea")!.value).toBe("字");
  });
});
