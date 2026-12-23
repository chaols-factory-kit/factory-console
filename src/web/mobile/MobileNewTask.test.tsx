// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { GateSettings } from "../../shared/model.ts";
import { Providers } from "../Providers.tsx";
import { GateSettingsContext } from "../settings/GateSettingsContext.tsx";
import { all, settings } from "../settings/gateTestKit.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { WithFeed } from "../feedback/WithFeed.tsx";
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
        <WithFeed>
          <MobileNewTask />
        </WithFeed>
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
    vi.useFakeTimers();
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
    // 結果字樣停留 2 秒之後按鈕才回到可按
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2500);
    });
    await fill(host, "二", "");
    await click(host);
    expect(host.textContent).not.toContain("已開出");
    await act(async () => release(new Response(JSON.stringify({ ok: true }))));
  });

  it("按下去那一刻是「✓ 已送出」、按鈕停用，沒有「送出中」", async () => {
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
    expect(host.textContent).toContain("已送出");
    expect(host.textContent).not.toContain("送出中");
    expect(host.querySelector('button[data-state="sent"]')).not.toBeNull();
    expect(button(host)?.disabled ?? true).toBe(true);
    await act(async () => release(new Response(JSON.stringify({ ok: true }))));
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

  describe("決定模式", () => {
    async function mountWith(s: GateSettings | null): Promise<HTMLElement> {
      const host = document.createElement("div");
      document.body.append(host);
      const root = createTestRoot(host);
      await act(async () => {
        root.render(
          <Providers>
            <GateSettingsContext.Provider value={s}>
              <WithFeed>
                <MobileNewTask />
              </WithFeed>
            </GateSettingsContext.Provider>
          </Providers>,
        );
      });
      return host;
    }
    const btn = (host: HTMLElement, name: string): HTMLButtonElement =>
      [...host.querySelectorAll("button")].find((b) => b.textContent === name) as HTMLButtonElement;
    const press = (el: Element): Promise<void> => act(async () => (el as HTMLElement).click());
    const bodyOf = (f: ReturnType<typeof vi.fn>, i = 0): Record<string, unknown> =>
      JSON.parse(String((f.mock.calls[i] as [string, RequestInit])[1].body)) as Record<string, unknown>;

    it("設定讀得到：兩個選項、預設照預設、寫出現在的預設；選另外設才出現四顆按鈕", async () => {
      const host = await mountWith(settings());
      expect(host.textContent).toContain("照預設");
      expect(host.textContent).toContain("這筆另外設");
      expect(host.textContent).toContain("現在的預設：工程師");
      expect(btn(host, "照預設").getAttribute("aria-pressed")).toBe("true");
      expect(host.querySelector('[aria-label="這筆的模式"]')).toBeNull();
      await press(btn(host, "這筆另外設"));
      const group = host.querySelector('[aria-label="這筆的模式"]')!;
      expect([...group.querySelectorAll("button")].map((b) => b.textContent)).toEqual(["工程師", "autopilot"]);
    });

    it("預設不是任何模式時寫自訂", async () => {
      const host = await mountWith(settings({ preset: "custom" }));
      expect(host.textContent).toContain("現在的預設：自訂");
    });

    it("選另外設而沒選模式，開任務停用", async () => {
      const host = await mountWith(settings());
      await fill(host, "標題", "");
      await press(btn(host, "這筆另外設"));
      expect(button(host).disabled).toBe(true);
      await press(btn(host, "工程師"));
      expect(btn(host, "工程師").getAttribute("aria-pressed")).toBe("true");
      expect(button(host).disabled).toBe(false);
    });

    it("照預設送出沒有 labels", async () => {
      const f = stubFetch(() => json({ ok: true }));
      const host = await mountWith(settings());
      await fill(host, "標題", "內文");
      await click(host);
      expect(bodyOf(f)).toEqual({ title: "標題", body: "內文" });
      expect(Object.keys(bodyOf(f))).not.toContain("labels");
    });

    it("選模式送出 labels 恰好一個、不含狀態標籤；沒放掉關卡不出確認", async () => {
      const f = stubFetch(() => json({ ok: true }));
      const host = await mountWith(settings({ cells: all("auto"), preset: "autopilot" }));
      await fill(host, "標題", "");
      await press(btn(host, "這筆另外設"));
      await press(btn(host, "工程師"));
      await click(host);
      expect(host.querySelector('[aria-label="確認放掉關卡"]')).toBeNull();
      expect(f).toHaveBeenCalledTimes(1);
      const labels = bodyOf(f).labels as string[];
      expect(labels).toEqual(["fac-gate-engineer"]);
      expect(labels.some((l) => !l.startsWith("fac-gate-"))).toBe(false);
    });

    it("改回照預設清掉已選，再送出沒有 labels", async () => {
      const f = stubFetch(() => json({ ok: true }));
      const host = await mountWith(settings());
      await fill(host, "標題", "");
      await press(btn(host, "這筆另外設"));
      await press(btn(host, "工程師"));
      await press(btn(host, "照預設"));
      await click(host);
      expect(Object.keys(bodyOf(f))).not.toContain("labels");
    });

    it("放掉關卡：先確認、不送出；確定才送一次", async () => {
      const f = stubFetch(() => json({ ok: true }));
      const host = await mountWith(settings());
      await fill(host, "標題", "內文");
      await press(btn(host, "這筆另外設"));
      await press(btn(host, "autopilot"));
      await click(host);
      const confirm = host.querySelector('[aria-label="確認放掉關卡"]')!;
      expect(confirm).not.toBeNull();
      expect(confirm.textContent).toContain("格-requirements");
      expect(confirm.textContent).toContain("照樣停的：外迴圈");
      expect(f).toHaveBeenCalledTimes(0);
      await press(btn(host, "我了解"));
      expect(f).toHaveBeenCalledTimes(1);
      expect(bodyOf(f).labels).toEqual(["fac-gate-autopilot"]);
      expect(host.querySelector('[aria-label="確認放掉關卡"]')).toBeNull();
    });

    it("取消：零次送出，標題、內文、已選的模式維持", async () => {
      const f = stubFetch(() => json({ ok: true }));
      const host = await mountWith(settings());
      await fill(host, "標題", "內文");
      await press(btn(host, "這筆另外設"));
      await press(btn(host, "autopilot"));
      await click(host);
      await press(btn(host, "取消"));
      expect(f).toHaveBeenCalledTimes(0);
      expect(host.querySelector('[aria-label="確認放掉關卡"]')).toBeNull();
      expect(host.querySelector("input")!.value).toBe("標題");
      expect(host.querySelector("textarea")!.value).toBe("內文");
      expect(btn(host, "autopilot").getAttribute("aria-pressed")).toBe("true");
    });

    it("成功後模式回到照預設；失敗維持模式", async () => {
      vi.useFakeTimers();
      stubFetch(() => json({ ok: true }));
      const host = await mountWith(settings({ cells: all("auto"), preset: "autopilot" }));
      await fill(host, "標題", "");
      await press(btn(host, "這筆另外設"));
      await press(btn(host, "工程師"));
      await click(host);
      expect(host.querySelector('[aria-label="這筆的模式"]')).toBeNull();
      expect(btn(host, "照預設").getAttribute("aria-pressed")).toBe("true");

      // 結果字樣停留 2 秒之後按鈕才回到可按
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2500);
      });
      stubFetch(() => json({ ok: false, error: "壞了" }, 502));
      await fill(host, "二", "");
      await press(btn(host, "這筆另外設"));
      await press(btn(host, "工程師"));
      await click(host);
      expect(host.textContent).toContain("壞了");
      expect(btn(host, "工程師").getAttribute("aria-pressed")).toBe("true");
    });

    it("設定讀不到（null 或 status 不是 ok）：不畫決定模式，仍可送出且不帶 labels", async () => {
      for (const s of [null, settings({ status: "unreadable" })]) {
        const f = stubFetch(() => json({ ok: true }));
        const host = await mountWith(s);
        expect(host.textContent).not.toContain("照預設");
        expect(host.textContent).not.toContain("這筆另外設");
        await fill(host, "標題", "內文");
        await click(host);
        expect(bodyOf(f)).toEqual({ title: "標題", body: "內文" });
        document.body.innerHTML = "";
      }
    });

    it("選模式與取消確認的過程，推進 60 秒 /api/tasks 零次請求", async () => {
      vi.useFakeTimers();
      const f = stubFetch(() => json({ ok: true }));
      const host = await mountWith(settings());
      await fill(host, "標題", "");
      await press(btn(host, "這筆另外設"));
      await press(btn(host, "autopilot"));
      await click(host);
      await press(btn(host, "取消"));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(60_000);
      });
      expect(f).toHaveBeenCalledTimes(0);
    });
  });

  it("mobile.css 有決定模式與確認的 44px 與折行規則", () => {
    const css = readFileSync(join(import.meta.dirname, "mobile.css"), "utf8");
    expect(css).toMatch(/\.m-new-task-mode[^{]*\{[^}]*min-height:\s*44px/);
    expect(css).toMatch(/\.m-new-task-presets[^{]*\{[^}]*grid-template-columns:\s*repeat\(2/);
    expect(css).toMatch(/\.m-new-task-presets\s+button[^{]*\{[^}]*(min-height:\s*44px|overflow-wrap:\s*anywhere)/);
    expect(css).toMatch(/\.m-new-task-confirm\s+button[^{]*\{[^}]*min-height:\s*44px/);
    expect(css).toMatch(/\.m-new-task-confirm[^{]*\{[^}]*overflow-wrap:\s*anywhere/);
    expect(css).toMatch(/\.m-new-task-confirm-actions[^{]*\{[^}]*display:\s*flex/);
  });

  it("mobile.css 有 44px 與折行規則", () => {
    const css = readFileSync(join(import.meta.dirname, "mobile.css"), "utf8");
    expect(css).toMatch(/\.m-new-task\s+(input|\.mantine-Input-input)[^{]*\{[^}]*min-height:\s*44px/);
    expect(css).toMatch(/\.m-new-task\s+textarea[^{]*\{[^}]*min-height:\s*44px/);
    expect(css).toMatch(/\.m-new-task\s+button[^{]*\{[^}]*min-height:\s*44px/);
    expect(css).toMatch(/\.m-new-task[^{]*\{[^}]*overflow-wrap:\s*anywhere/);
  });
});
