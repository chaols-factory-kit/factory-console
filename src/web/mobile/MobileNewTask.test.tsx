// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { MobileNewTask } from "./MobileNewTask.tsx";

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
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function mount(): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(
      <Providers>
        <MobileNewTask />
      </Providers>,
    );
  });
  return host;
}

function setValue(el: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
}

async function fill(host: HTMLElement, title: string, body: string): Promise<void> {
  await act(async () => {
    setValue(host.querySelector("input")!, title);
    setValue(host.querySelector("textarea")!, body);
  });
}

function button(host: HTMLElement): HTMLButtonElement {
  return [...host.querySelectorAll("button")].find((b) => b.textContent?.includes("開任務")) as HTMLButtonElement;
}

async function click(host: HTMLElement): Promise<void> {
  await act(async () => {
    button(host).click();
  });
}

function stubFetch(respond: () => Promise<Response>): ReturnType<typeof vi.fn> {
  const f = vi.fn(respond);
  vi.stubGlobal("fetch", f);
  return f;
}

const json = (body: unknown, status = 200): Promise<Response> => Promise.resolve(new Response(JSON.stringify(body), { status }));

describe("手機新任務頁", () => {
  it("標題空白時按鈕停用，有字就可以按", async () => {
    const host = await mount();
    expect(button(host).disabled).toBe(true);
    await fill(host, "   ", "");
    expect(button(host).disabled).toBe(true);
    await fill(host, "標題", "");
    expect(button(host).disabled).toBe(false);
  });

  it("沒有說明文字與關卡模式", async () => {
    const host = await mount();
    expect(host.textContent).not.toContain("關卡模式");
    expect(host.textContent).not.toContain("會原樣送出");
    expect(host.querySelectorAll("input").length).toBe(1);
    expect(host.querySelectorAll("textarea").length).toBe(1);
  });

  it("送出的請求本文只有 title 與 body", async () => {
    const f = stubFetch(() => json({ ok: true }));
    const host = await mount();
    await fill(host, "標題", "內文");
    await click(host);
    expect(f).toHaveBeenCalledTimes(1);
    const [path, init] = f.mock.calls[0] as [string, RequestInit];
    expect(path).toBe("/api/tasks");
    expect(JSON.parse(String(init.body))).toEqual({ title: "標題", body: "內文" });
  });

  it("成功：兩欄清空、有已開出，有 url 才有連結", async () => {
    stubFetch(() => json({ ok: true, url: "https://github.com/acme/widgets/issues/9" }));
    const host = await mount();
    await fill(host, "標題", "內文");
    await click(host);
    expect(host.querySelector("input")!.value).toBe("");
    expect(host.querySelector("textarea")!.value).toBe("");
    expect(host.textContent).toContain("已開出");
    expect(host.querySelector("a")?.getAttribute("href")).toBe("https://github.com/acme/widgets/issues/9");
  });

  it("成功但沒有 url：沒有連結", async () => {
    stubFetch(() => json({ ok: true }));
    const host = await mount();
    await fill(host, "標題", "內文");
    await click(host);
    expect(host.textContent).toContain("已開出");
    expect(host.querySelector("a")).toBeNull();
  });

  it("失敗：欄位原樣、有送出失敗與原因、沒有已開出", async () => {
    stubFetch(() => json({ ok: false, error: "GitHub 拒絕" }, 502));
    const host = await mount();
    await fill(host, "標題", "內文");
    await click(host);
    expect(host.querySelector("input")!.value).toBe("標題");
    expect(host.querySelector("textarea")!.value).toBe("內文");
    expect(host.textContent).toContain("送出失敗");
    expect(host.textContent).toContain("GitHub 拒絕");
    expect(host.textContent).not.toContain("已開出");
  });

  it("再送一筆時，上一次的已開出與錯誤先清掉", async () => {
    let n = 0;
    let release: (r: Response) => void = () => {};
    stubFetch(() => {
      n += 1;
      if (n === 1) return json({ ok: true });
      return new Promise<Response>((res) => {
        release = res;
      });
    });
    const host = await mount();
    await fill(host, "一", "");
    await click(host);
    expect(host.textContent).toContain("已開出");
    await fill(host, "二", "");
    await click(host);
    expect(host.textContent).not.toContain("已開出");
    await act(async () => release(new Response(JSON.stringify({ ok: true }))));
  });

  it("送出中顯示送出中且按鈕停用", async () => {
    let release: (r: Response) => void = () => {};
    stubFetch(
      () =>
        new Promise<Response>((res) => {
          release = res;
        }),
    );
    const host = await mount();
    await fill(host, "標題", "");
    await click(host);
    expect(host.textContent).toContain("送出中");
    expect(button(host).disabled).toBe(true);
    await act(async () => release(new Response(JSON.stringify({ ok: true }))));
    expect(host.textContent).not.toContain("送出中");
  });

  it("不整頁重讀，閒置推進 60 秒零次請求", async () => {
    vi.useFakeTimers();
    const f = stubFetch(() => json({ ok: true }));
    await mount();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(f).toHaveBeenCalledTimes(0);
  });

  it("mobile.css 有 44px 與折行規則", () => {
    const css = readFileSync(join(import.meta.dirname, "mobile.css"), "utf8");
    expect(css).toMatch(/\.m-new-task\s+(input|\.mantine-Input-input)[^{]*\{[^}]*min-height:\s*44px/);
    expect(css).toMatch(/\.m-new-task\s+textarea[^{]*\{[^}]*min-height:\s*44px/);
    expect(css).toMatch(/\.m-new-task\s+button[^{]*\{[^}]*min-height:\s*44px/);
    expect(css).toMatch(/\.m-new-task[^{]*\{[^}]*overflow-wrap:\s*anywhere/);
  });
});
