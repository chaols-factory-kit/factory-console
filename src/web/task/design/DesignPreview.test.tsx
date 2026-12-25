// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { MantineProvider } from "@mantine/core";
import { act } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanupTestRoots, createTestRoot } from "../../testRoots.ts";
import { DesignPreview } from "./DesignPreview.tsx";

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

let root: Root;
let fetchMock: ReturnType<typeof vi.fn>;
let responses: Record<string, () => Response>;

beforeEach(() => {
  responses = {
    "/api/design-origin": () => Response.json({ origin: "http://127.0.0.1:4879" }),
  };
  fetchMock = vi.fn(async (url: string) => {
    const key = Object.keys(responses).find((k) => url.startsWith(k));
    return key ? responses[key]!() : new Response("x", { status: 500 });
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const bodyOf = (...paths: string[]): string => `說明\n\n## 廠主附的設計稿\n\n${paths.map((p) => `- 在哪：${p}`).join("\n")}\n`;

async function mount(body: string): Promise<{ host: HTMLElement; rerender: (b: string) => Promise<void> }> {
  const host = document.createElement("div");
  document.body.append(host);
  root = createTestRoot(host);
  await act(async () => {
    root.render(
      <MantineProvider>
        <DesignPreview body={body} />
      </MantineProvider>,
    );
  });
  return {
    host,
    rerender: async (b) => {
      await act(async () => {
        root.render(
          <MantineProvider>
            <DesignPreview body={b} />
          </MantineProvider>,
        );
      });
    },
  };
}

const rows = (host: HTMLElement): HTMLElement[] => [...host.querySelectorAll<HTMLElement>("[data-design-row]")];
const toggle = (row: HTMLElement): HTMLElement => row.querySelector<HTMLElement>("[data-design-toggle]")!;
async function click(el: HTMLElement): Promise<void> {
  await act(async () => {
    el.click();
  });
}
const fileCalls = (): number => fetchMock.mock.calls.filter((c) => String(c[0]).startsWith("/api/design-file")).length;

describe("設計稿區", () => {
  it("(a) 內文沒有那一節：整區不出現", async () => {
    const { host } = await mount("沒有設計稿");
    expect(host.querySelector("[data-block='design-preview']")).toBeNull();
    expect(host.querySelector("section, [data-design-row]")).toBeNull();
  });

  it("(b)(c) 每個路徑一列、預設收起，點開再點收起；長路徑截斷、title 是全文", async () => {
    const long = `docs/design/${"a".repeat(120)}/x.png`;
    const { host } = await mount(bodyOf("docs/design/a.png", long));
    const r = rows(host);
    expect(r).toHaveLength(2);
    expect(r[0]!.querySelector("[data-design-body]")).toBeNull();
    expect(r[0]!.textContent).toContain("圖片");
    expect(r[1]!.querySelector("[data-design-path]")!.getAttribute("title")).toBe(long);
    await click(toggle(r[0]!));
    expect(rows(host)[0]!.querySelector("[data-design-body]")).not.toBeNull();
    await click(toggle(rows(host)[0]!));
    expect(rows(host)[0]!.querySelector("[data-design-body]")).toBeNull();
  });

  it("(d) html：iframe 的 sandbox 恰為 allow-scripts，src 的 origin 不是控制台的", async () => {
    const { host } = await mount(bodyOf("docs/design/t/p.html"));
    await click(toggle(rows(host)[0]!));
    const frame = host.querySelector("iframe")!;
    expect(frame.getAttribute("sandbox")).toBe("allow-scripts");
    const src = new URL(frame.getAttribute("src")!);
    expect(src.origin).toBe("http://127.0.0.1:4879");
    expect(src.origin).not.toBe(window.location.origin);
    // 方案 port 的 /design/ 會自己補 docs/design/，所以這裡不能再帶一次
    expect(src.pathname).toBe("/design/t/p.html");
  });

  it("html：框內讀取失敗時，列上有重試，按了框重新載入", async () => {
    const { host } = await mount(bodyOf("docs/design/seed-fail/broken.html"));
    await click(toggle(rows(host)[0]!));
    const first = host.querySelector("iframe")!;
    const retry = [...host.querySelectorAll<HTMLElement>("button")].find((b) => b.textContent === "重試")!;
    expect(retry).toBeDefined();
    await click(retry);
    expect(host.querySelector("iframe")).not.toBe(first);
  });

  it("html：讀不到方案 origin 時寫「這個環境沒有設計稿預覽」，不放框", async () => {
    responses["/api/design-origin"] = () => new Response("no", { status: 404 });
    const { host } = await mount(bodyOf("docs/design/t/p.html"));
    await click(toggle(rows(host)[0]!));
    expect(host.querySelector("iframe")).toBeNull();
    expect(host.textContent).toContain("這個環境沒有設計稿預覽");
  });

  it("(e) 圖片展開成 img、.md 展開成文章", async () => {
    responses["/api/design-file"] = () => new Response("# 標題\n\n段落", { status: 200 });
    const { host } = await mount(bodyOf("`docs/design/a b.png`", "docs/design/n.md"));
    await click(toggle(rows(host)[0]!));
    const img = host.querySelector("img")!;
    expect(img.getAttribute("src")).toBe(`/api/design-file?path=${encodeURIComponent("docs/design/a b.png")}`);
    await click(toggle(rows(host)[1]!));
    expect(rows(host)[1]!.querySelector("[data-design-body]")!.textContent).toContain("標題");
    expect(rows(host)[1]!.querySelector("[data-design-body]")!.textContent).toContain("段落");
  });

  it("(f) 404 顯示尚未合併；502 顯示讀取失敗與重試，按重試再讀一次", async () => {
    responses["/api/design-file"] = () => new Response("尚未合併，看不到", { status: 404 });
    const { host } = await mount(bodyOf("docs/design/n.md"));
    await click(toggle(rows(host)[0]!));
    expect(host.textContent).toContain("尚未合併，看不到");

    document.body.innerHTML = "";
    fetchMock.mockClear();
    responses["/api/design-file"] = () => new Response("讀取失敗", { status: 502 });
    const m = await mount(bodyOf("docs/design/seed-fail/n.md"));
    await click(toggle(rows(m.host)[0]!));
    expect(m.host.textContent).toContain("讀取失敗");
    expect(fileCalls()).toBe(1);
    const retry = [...m.host.querySelectorAll<HTMLElement>("button")].find((b) => b.textContent === "重試")!;
    await click(retry);
    expect(fileCalls()).toBe(2);
  });

  it("圖片展開後有放大按鈕，按了開光箱，光箱裡是同一張圖", async () => {
    const { host } = await mount(bodyOf("docs/design/a.png"));
    await click(toggle(rows(host)[0]!));
    const zoom = host.querySelector<HTMLElement>("button[aria-label='放大']")!;
    expect(zoom).not.toBeNull();
    await click(zoom);
    const dialog = document.querySelector("[role='dialog']")!;
    expect(dialog).not.toBeNull();
    const src = `/api/design-file?path=${encodeURIComponent("docs/design/a.png")}`;
    expect([...dialog.querySelectorAll("img")].some((i) => i.getAttribute("src") === src)).toBe(true);
  });

  it("圖片 404：onError 後顯示尚未合併", async () => {
    responses["/api/design-file"] = () => new Response("尚未合併，看不到", { status: 404 });
    const { host } = await mount(bodyOf("docs/design/a.png"));
    await click(toggle(rows(host)[0]!));
    await act(async () => {
      host.querySelector("img")!.dispatchEvent(new Event("error"));
    });
    expect(host.textContent).toContain("尚未合併，看不到");
  });

  it("(g) link 只有連結，不發請求", async () => {
    const { host } = await mount(bodyOf("https://example.com/x"));
    const a = host.querySelector("a")!;
    expect(a.getAttribute("href")).toBe("https://example.com/x");
    expect(a.getAttribute("rel")).toBe("noreferrer noopener");
    expect(a.getAttribute("target")).toBe("_blank");
    expect(host.querySelector("[data-design-toggle]")).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("(h) 不支援的副檔名：不支援預覽", async () => {
    const { host } = await mount(bodyOf("docs/design/a.pdf"));
    expect(host.textContent).toContain("不支援預覽");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("(i) 資料夾外的路徑：路徑不在設計稿資料夾，不發請求", async () => {
    const { host } = await mount(bodyOf("src/secret.md", "docs/design/../x.md"));
    expect(host.textContent).toContain("路徑不在設計稿資料夾");
    expect(host.querySelector("[data-design-toggle]")).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("(j) 請求預算：5 個路徑，沒點 0 次、點開 1 次、收起再開不增加、重畫不增加", async () => {
    responses["/api/design-file"] = () => new Response("文", { status: 200 });
    const body = bodyOf("docs/design/1.md", "docs/design/2.md", "docs/design/3.md", "docs/design/4.png", "docs/design/5.html");
    const { host, rerender } = await mount(body);
    expect(fetchMock).not.toHaveBeenCalled();
    await click(toggle(rows(host)[0]!));
    expect(fileCalls()).toBe(1);
    await click(toggle(rows(host)[0]!));
    await click(toggle(rows(host)[0]!));
    expect(fileCalls()).toBe(1);
    await rerender(body);
    expect(fileCalls()).toBe(1);
    expect(rows(host)[0]!.querySelector("[data-design-body]")).not.toBeNull();
  });

  describe("資料夾列", () => {
    const dirCalls = (): string[] => fetchMock.mock.calls.map((c) => String(c[0])).filter((u) => u.startsWith("/api/design-dir"));
    const dirUrl = (p: string): string => `/api/design-dir?path=${encodeURIComponent(p)}`;
    const retryBtn = (host: HTMLElement): HTMLElement => [...host.querySelectorAll<HTMLElement>("button")].find((b) => b.textContent === "重試")!;
    const entries = (...e: [string, "file" | "dir"][]): (() => Response) => () =>
      Response.json({ entries: e.map(([name, type]) => ({ name, type })) });

    it("標籤先寫「資料夾」，讀到後寫「資料夾 · N 個檔案」，N 只算這一層的檔案", async () => {
      responses["/api/design-dir"] = entries(["in", "dir"], ["a.png", "file"], ["b.md", "file"]);
      const { host } = await mount(bodyOf("docs/design/f/"));
      expect(rows(host)[0]!.textContent).toContain("資料夾");
      expect(rows(host)[0]!.textContent).not.toContain("不支援預覽");
      expect(rows(host)[0]!.textContent).not.toContain("個檔案");
      await click(toggle(rows(host)[0]!));
      expect(rows(host)[0]!.textContent).toContain("資料夾 · 2 個檔案");
    });

    it("子列縮排一層、只寫檔名、title 是完整路徑；內層資料夾再縮一層且可展開", async () => {
      responses["/api/design-dir"] = (() => {
        let n = 0;
        return () => (n++ === 0 ? entries(["in", "dir"], ["a.png", "file"])() : entries(["deep.md", "file"])());
      })();
      const { host } = await mount(bodyOf("docs/design/f/"));
      await click(toggle(rows(host)[0]!));
      const child = rows(host).find((r) => r.querySelector("[data-design-path]")!.textContent === "in")!;
      expect(child.querySelector("[data-design-path]")!.getAttribute("title")).toBe("docs/design/f/in/");
      expect(child.getAttribute("data-depth")).toBe("1");
      expect(child.style.getPropertyValue("--depth")).toBe("1");
      expect(toggle(child)).not.toBeNull();
      await click(toggle(child));
      const deep = rows(host).find((r) => r.querySelector("[data-design-path]")!.textContent === "deep.md")!;
      expect(deep.getAttribute("data-depth")).toBe("2");
      expect(dirCalls()).toEqual([dirUrl("docs/design/f/"), dirUrl("docs/design/f/in/")]);
    });

    it("子檔案列照單一檔案方式展開；不能預覽的檔沒有箭頭", async () => {
      responses["/api/design-dir"] = entries(["n.md", "file"], ["x.zip", "file"]);
      responses["/api/design-file"] = () => new Response("# 標題", { status: 200 });
      const { host } = await mount(bodyOf("docs/design/f/"));
      await click(toggle(rows(host)[0]!));
      const md = rows(host).find((r) => r.querySelector("[data-design-path]")!.textContent === "n.md")!;
      await click(toggle(md));
      expect(host.textContent).toContain("標題");
      const zip = rows(host).find((r) => r.querySelector("[data-design-path]")!.textContent === "x.zip")!;
      expect(zip.textContent).toContain("不支援預覽");
      expect(zip.querySelector("[data-design-toggle]")).toBeNull();
    });

    it("很多檔全部列出，不省略", async () => {
      responses["/api/design-dir"] = entries(...Array.from({ length: 60 }, (_, i): [string, "file"] => [`f${i}.png`, "file"]));
      const { host } = await mount(bodyOf("docs/design/f/"));
      await click(toggle(rows(host)[0]!));
      expect(rows(host)).toHaveLength(61);
      expect(host.textContent).not.toContain("其餘");
      expect(host.textContent).toContain("資料夾 · 60 個檔案");
    });

    it("404 寫「尚未合併，看不到」；502 寫「讀取失敗」與重試，重試只重讀那一層", async () => {
      responses["/api/design-dir"] = () => new Response("尚未合併，看不到", { status: 404 });
      const a = await mount(bodyOf("docs/design/none/"));
      await click(toggle(rows(a.host)[0]!));
      expect(a.host.textContent).toContain("尚未合併，看不到");
      expect(a.host.textContent).not.toContain("讀取失敗");

      document.body.innerHTML = "";
      fetchMock.mockClear();
      responses["/api/design-dir"] = () => new Response("讀取失敗", { status: 502 });
      const b = await mount(bodyOf("docs/design/seed-fail/f/"));
      await click(toggle(rows(b.host)[0]!));
      expect(b.host.textContent).toContain("讀取失敗");
      expect(dirCalls()).toHaveLength(1);
      responses["/api/design-dir"] = entries(["a.png", "file"]);
      await click(retryBtn(b.host));
      expect(dirCalls()).toHaveLength(2);
      expect(b.host.textContent).toContain("資料夾 · 1 個檔案");
    });

    it("網路錯誤也是讀取失敗", async () => {
      fetchMock.mockImplementation(async () => {
        throw new Error("net");
      });
      const { host } = await mount(bodyOf("docs/design/f/"));
      await click(toggle(rows(host)[0]!));
      expect(host.textContent).toContain("讀取失敗");
    });

    it("請求預算：3 個資料夾列沒點 0 次、點開 1 個 1 次、外層不讀內層、收起再開與重畫不增加、重試恰好多 1 次", async () => {
      responses["/api/design-dir"] = entries(["in", "dir"], ["a.png", "file"]);
      const body = bodyOf("docs/design/a/", "docs/design/b/", "docs/design/c/");
      const { host, rerender } = await mount(body);
      expect(dirCalls()).toHaveLength(0);
      await click(toggle(rows(host)[0]!));
      expect(dirCalls()).toHaveLength(1);
      await click(toggle(rows(host)[0]!));
      await click(toggle(rows(host)[0]!));
      expect(dirCalls()).toHaveLength(1);
      await rerender(body);
      expect(dirCalls()).toHaveLength(1);
      expect(fileCalls()).toBe(0);
      responses["/api/design-dir"] = () => new Response("x", { status: 502 });
      await click(toggle(rows(host)[1]!));
      expect(dirCalls()).toHaveLength(2);
      await click(retryBtn(host));
      expect(dirCalls()).toHaveLength(3);
    });

    it("資料夾在設計稿資料夾外：不展開、不發請求", async () => {
      const { host } = await mount(bodyOf("src/x/"));
      expect(host.textContent).toContain("路徑不在設計稿資料夾");
      expect(host.querySelector("[data-design-toggle]")).toBeNull();
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("手機寬度：樣式檔設了縮排變數、截斷與 min-width: 0", () => {
      const css = readFileSync("src/web/task/design/DesignPreview.module.css", "utf8");
      expect(css).toMatch(/--depth/);
      expect(css).toMatch(/\.path\s*\{[^}]*min-width:\s*0[^}]*text-overflow:\s*ellipsis/s);
      expect(css).toMatch(/\.row\s*\{[^}]*min-width:\s*0/s);
      expect(css).toMatch(/\.children\s*\{[^}]*min-width:\s*0/s);
      expect(css).toMatch(/@media[^{]*max-width[^{]*\{[^]*--indent/);
    });
  });

  it("html 的方案 origin 只取一次", async () => {
    const { host } = await mount(bodyOf("docs/design/1.html", "docs/design/2.html"));
    await click(toggle(rows(host)[0]!));
    await click(toggle(rows(host)[1]!));
    expect(fetchMock.mock.calls.filter((c) => c[0] === "/api/design-origin")).toHaveLength(1);
  });
});
