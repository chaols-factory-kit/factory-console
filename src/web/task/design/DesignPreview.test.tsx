// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { MantineProvider } from "@mantine/core";
import { act } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanupTestRoots, createTestRoot } from "../../testRoots.ts";
import { DesignPreview } from "./DesignPreview.tsx";
import css from "./DesignPreview.module.css";
import { DesignClosedContext } from "./designClosed.ts";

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
let responses: Record<string, (url: string) => Response>;

beforeEach(() => {
  responses = {
    "/api/design-origin": () => Response.json({ origin: "http://127.0.0.1:4879" }),
  };
  fetchMock = vi.fn(async (url: string) => {
    const key = Object.keys(responses).find((k) => url.startsWith(k));
    return key ? responses[key]!(url) : new Response("x", { status: 500 });
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const bodyOf = (...paths: string[]): string => `說明\n\n## 廠主附的設計稿\n\n${paths.map((p) => `- 在哪：${p}`).join("\n")}\n`;

// closed 是任務頁那一層的「收起的路徑」。不給就跟沒有 context 一樣。
async function mount(
  body: string,
  closed: Set<string> | null = null,
): Promise<{ host: HTMLElement; rerender: (b: string) => Promise<void>; unmount: () => Promise<void> }> {
  const host = document.createElement("div");
  document.body.append(host);
  root = createTestRoot(host);
  const mine = root;
  const render = async (b: string): Promise<void> => {
    await act(async () => {
      mine.render(
        <MantineProvider>
          <DesignClosedContext.Provider value={closed}>
            <DesignPreview body={b} />
          </DesignClosedContext.Provider>
        </MantineProvider>,
      );
    });
  };
  await render(body);
  return {
    host,
    rerender: render,
    unmount: async () => {
      await act(async () => {
        mine.unmount();
      });
      host.remove();
    },
  };
}

const rows = (host: HTMLElement): HTMLElement[] => [...host.querySelectorAll<HTMLElement>("[data-design-row]")];
const toggle = (row: HTMLElement): HTMLElement => row.querySelector<HTMLElement>("[data-design-toggle]")!;
// 資料夾列的第一個比對到的就是它自己那一條（在內容前面）。
const row = (host: HTMLElement, path: string): HTMLElement =>
  rows(host).find((r) => r.querySelector("[data-design-path]")!.getAttribute("title") === path)!;
const isOpen = (host: HTMLElement, path: string): boolean => toggle(row(host, path)).getAttribute("aria-expanded") === "true";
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
      // 第一個資料夾會自己打開，所以看第二個。
      const { host } = await mount(bodyOf("docs/design/f/", "docs/design/g/"));
      expect(rows(host).at(-1)!.textContent).toContain("資料夾");
      expect(rows(host).at(-1)!.textContent).not.toContain("不支援預覽");
      expect(rows(host).at(-1)!.textContent).not.toContain("個檔案");
      await click(toggle(rows(host).at(-1)!));
      expect(row(host, "docs/design/g/").textContent).toContain("資料夾 · 2 個檔案");
    });

    it("子列縮排一層、只寫檔名、title 是完整路徑；內層資料夾再縮一層且可展開", async () => {
      responses["/api/design-dir"] = (() => {
        let n = 0;
        return () => (n++ === 0 ? entries(["in", "dir"], ["a.png", "file"])() : entries(["deep.md", "file"])());
      })();
      const { host } = await mount(bodyOf("docs/design/f/"));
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
      expect(rows(host)).toHaveLength(61);
      expect(host.textContent).not.toContain("其餘");
      expect(host.textContent).toContain("資料夾 · 60 個檔案");
    });

    it("404 寫「尚未合併，看不到」；502 寫「讀取失敗」與重試，重試只重讀那一層", async () => {
      responses["/api/design-dir"] = () => new Response("尚未合併，看不到", { status: 404 });
      const a = await mount(bodyOf("docs/design/none/"));
      expect(a.host.textContent).toContain("尚未合併，看不到");
      expect(a.host.textContent).not.toContain("讀取失敗");

      document.body.innerHTML = "";
      fetchMock.mockClear();
      responses["/api/design-dir"] = () => new Response("讀取失敗", { status: 502 });
      const b = await mount(bodyOf("docs/design/seed-fail/f/"));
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
      expect(host.textContent).toContain("讀取失敗");
    });

    // 請求預算（specs/design-preview-open/design.md 第 9 節）：掛上時的上限寫死。
    it("請求預算：3 個資料夾列掛上時剛好 1 次列清單加 1 次讀檔、外層不讀內層、重畫與收起再開資料夾清單不增加、重試恰好多 1 次", async () => {
      responses["/api/design-dir"] = entries(["in", "dir"], ["README.md", "file"]);
      responses["/api/design-file"] = () => new Response("文", { status: 200 });
      const body = bodyOf("docs/design/a/", "docs/design/b/", "docs/design/c/");
      const { host, rerender } = await mount(body);
      expect(dirCalls()).toEqual([dirUrl("docs/design/a/")]);
      expect(fileCalls()).toBe(1);
      expect(fetchMock).toHaveBeenCalledTimes(2);
      await rerender(body);
      await rerender(`新的內文\n\n${body}`);
      expect(fetchMock).toHaveBeenCalledTimes(2);
      // 收起資料夾再打開：清單不重讀；README 那一列重新掛上，再讀一次。
      await click(toggle(row(host, "docs/design/a/")));
      await click(toggle(row(host, "docs/design/a/")));
      expect(dirCalls()).toHaveLength(1);
      expect(fileCalls()).toBe(2);
      responses["/api/design-dir"] = () => new Response("x", { status: 502 });
      await click(toggle(row(host, "docs/design/b/")));
      expect(dirCalls()).toHaveLength(2);
      await click(retryBtn(host));
      expect(dirCalls()).toHaveLength(3);
      expect(fileCalls()).toBe(2);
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

// 資料夾清單照路徑給。沒列的路徑回 502。
function tree(dirs: Record<string, [string, "file" | "dir"][]>): (url: string) => Response {
  return (url) => {
    const path = decodeURIComponent(url.slice("/api/design-dir?path=".length));
    const found = dirs[path];
    return found ? Response.json({ entries: found.map(([name, type]) => ({ name, type })) }) : new Response("x", { status: 502 });
  };
}
const readPaths = (route: string): string[] =>
  fetchMock.mock.calls
    .map((c) => String(c[0]))
    .filter((u) => u.startsWith(`${route}?path=`))
    .map((u) => decodeURIComponent(u.slice(`${route}?path=`.length)));
const retryButton = (host: HTMLElement): HTMLElement => [...host.querySelectorAll<HTMLElement>("button")].find((b) => b.textContent === "重試")!;

const F = "docs/design/f/";
const README = `${F}README.md`;
const FULL: [string, "file" | "dir"][] = [
  ["in", "dir"],
  ["README.md", "file"],
  ["other.md", "file"],
  ["a.png", "file"],
];

describe("自動打開第一個資料夾與 README（design-preview-open 2.1）", () => {
  beforeEach(() => {
    responses["/api/design-dir"] = tree({ [F]: FULL });
    responses["/api/design-file"] = () => new Response("# 說明文件", { status: 200 });
  });

  it("第一個資料夾與 README.md 打開；其他檔案、其他資料夾、內層資料夾收著", async () => {
    const { host } = await mount(bodyOf(F, "docs/design/g/", "docs/design/solo.md"));
    expect(isOpen(host, F)).toBe(true);
    expect(isOpen(host, README)).toBe(true);
    expect(row(host, README).querySelector("[data-design-body]")!.textContent).toContain("說明文件");
    for (const p of [`${F}in/`, `${F}other.md`, `${F}a.png`, "docs/design/g/", "docs/design/solo.md"]) expect(isOpen(host, p), p).toBe(false);
    expect(readPaths("/api/design-dir")).toEqual([F]);
    expect(readPaths("/api/design-file")).toEqual([README]);
  });

  it("沒有 README.md：只列檔案。大小寫不同與內層的 README.md 不算", async () => {
    responses["/api/design-dir"] = tree({
      [F]: [["in", "dir"], ["readme.md", "file"], ["n.md", "file"]],
      [`${F}in/`]: [["README.md", "file"]],
    });
    const { host } = await mount(bodyOf(F));
    expect(isOpen(host, F)).toBe(true);
    for (const p of [`${F}in/`, `${F}readme.md`, `${F}n.md`]) expect(isOpen(host, p), p).toBe(false);
    expect(readPaths("/api/design-file")).toEqual([]);
    await click(toggle(row(host, `${F}in/`)));
    expect(isOpen(host, `${F}in/README.md`)).toBe(false);
    expect(readPaths("/api/design-file")).toEqual([]);
  });

  it("單一檔案的路徑收著，就算它叫 README.md", async () => {
    const { host } = await mount(bodyOf("docs/design/x/README.md"));
    expect(isOpen(host, "docs/design/x/README.md")).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("前面排著單一檔案、連結與設計稿外的資料夾：照樣打開第一個合格的資料夾", async () => {
    const { host } = await mount(bodyOf("docs/design/solo.md", "https://example.com/x/", "src/x/", F));
    expect(isOpen(host, F)).toBe(true);
    expect(isOpen(host, "docs/design/solo.md")).toBe(false);
    expect(readPaths("/api/design-dir")).toEqual([F]);
  });

  it("資料夾與 README.md 正在讀：照舊畫灰色佔位", async () => {
    fetchMock.mockImplementation(() => new Promise<Response>(() => {}));
    const a = await mount(bodyOf(F));
    expect(isOpen(a.host, F)).toBe(true);
    expect(a.host.querySelector("[aria-busy='true']")).not.toBeNull();
    await a.unmount();

    fetchMock.mockImplementation((url: string) =>
      url.startsWith("/api/design-dir") ? Promise.resolve(responses["/api/design-dir"]!(url)) : new Promise<Response>(() => {}),
    );
    const b = await mount(bodyOf(F));
    expect(isOpen(b.host, README)).toBe(true);
    expect(row(b.host, README).querySelector("[aria-busy='true']")).not.toBeNull();
  });

  it("尚未合併照舊：資料夾與 README.md", async () => {
    responses["/api/design-dir"] = () => new Response("尚未合併，看不到", { status: 404 });
    const a = await mount(bodyOf(F));
    expect(a.host.textContent).toContain("尚未合併，看不到");
    await a.unmount();

    responses["/api/design-dir"] = tree({ [F]: FULL });
    responses["/api/design-file"] = () => new Response("尚未合併，看不到", { status: 404 });
    const b = await mount(bodyOf(F));
    expect(row(b.host, README).textContent).toContain("尚未合併，看不到");
  });

  it("README.md 讀取失敗照舊有「重試」", async () => {
    responses["/api/design-file"] = () => new Response("x", { status: 502 });
    const { host } = await mount(bodyOf(F));
    expect(row(host, README).textContent).toContain("讀取失敗");
    responses["/api/design-file"] = () => new Response("# 說明文件", { status: 200 });
    await click(retryButton(row(host, README)));
    expect(row(host, README).textContent).toContain("說明文件");
  });

  it("資料夾清單讀取失敗，按「重試」讀到了，README.md 打開", async () => {
    responses["/api/design-dir"] = () => new Response("x", { status: 502 });
    const { host } = await mount(bodyOf(F));
    expect(host.textContent).toContain("讀取失敗");
    expect(readPaths("/api/design-file")).toEqual([]);
    responses["/api/design-dir"] = tree({ [F]: FULL });
    await click(retryButton(host));
    expect(isOpen(host, README)).toBe(true);
    expect(readPaths("/api/design-file")).toEqual([README]);
  });
});

describe("記住收起來的路徑（design-preview-open 2.2）", () => {
  beforeEach(() => {
    responses["/api/design-dir"] = tree({ [F]: FULL });
    responses["/api/design-file"] = () => new Response("# 說明文件", { status: 200 });
  });

  it("收起資料夾後卸掉再掛（同一份記錄）：不打開，0 次讀取；換一份記錄又打開", async () => {
    const closed = new Set<string>();
    const a = await mount(bodyOf(F), closed);
    await click(toggle(row(a.host, F)));
    expect(isOpen(a.host, F)).toBe(false);
    await a.unmount();

    fetchMock.mockClear();
    const b = await mount(bodyOf(F), closed);
    expect(isOpen(b.host, F)).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
    await b.unmount();

    const c = await mount(bodyOf(F), new Set());
    expect(isOpen(c.host, F)).toBe(true);
    expect(isOpen(c.host, README)).toBe(true);
  });

  it("收起 README.md 後卸掉再掛：資料夾打開、README.md 收著、不讀檔", async () => {
    const closed = new Set<string>();
    const a = await mount(bodyOf(F), closed);
    await click(toggle(row(a.host, README)));
    await a.unmount();

    fetchMock.mockClear();
    const b = await mount(bodyOf(F), closed);
    expect(isOpen(b.host, F)).toBe(true);
    expect(isOpen(b.host, README)).toBe(false);
    expect(readPaths("/api/design-file")).toEqual([]);
  });

  it("沒有 context 時：收起 README.md，再收起、打開資料夾，README.md 還是收著", async () => {
    const { host } = await mount(bodyOf(F));
    await click(toggle(row(host, README)));
    await click(toggle(row(host, F)));
    await click(toggle(row(host, F)));
    expect(isOpen(host, README)).toBe(false);
  });

  it("收起後再打開過的那一列，下次照常自動打開", async () => {
    const closed = new Set<string>();
    const a = await mount(bodyOf(F), closed);
    await click(toggle(row(a.host, README)));
    await click(toggle(row(a.host, README)));
    await click(toggle(row(a.host, F)));
    await click(toggle(row(a.host, F)));
    await a.unmount();

    const b = await mount(bodyOf(F), closed);
    expect(isOpen(b.host, F)).toBe(true);
    expect(isOpen(b.host, README)).toBe(true);
  });

  it("不會自動打開的列不記", async () => {
    const closed = new Set<string>();
    const { host } = await mount(bodyOf(F, "docs/design/solo.md"), closed);
    await click(toggle(row(host, `${F}other.md`)));
    await click(toggle(row(host, `${F}other.md`)));
    await click(toggle(row(host, "docs/design/solo.md")));
    await click(toggle(row(host, "docs/design/solo.md")));
    expect([...closed]).toEqual([]);
  });
});

describe("灰底（design-preview-open 3.1）", () => {
  const papers = (host: HTMLElement): HTMLElement[] => [...host.querySelectorAll<HTMLElement>(`.${css.paper}`)];
  // 只看這一列自己的內容，不含子列的。
  const paperOf = (host: HTMLElement, path: string): HTMLElement | null =>
    row(host, path).querySelector<HTMLElement>(`:scope > [data-design-body] > .${css.paper}`);

  beforeEach(() => {
    responses["/api/design-dir"] = tree({ [F]: FULL });
    responses["/api/design-file"] = () => new Response("# 說明文件", { status: 200 });
  });

  it("文件、圖片、網頁畫出來才掛；網頁下面那行小字一起在裡面", async () => {
    expect(css.paper).toBeTruthy();
    const { host } = await mount(bodyOf(F, "docs/design/a.png", "docs/design/p.html"));
    expect(paperOf(host, README)!.textContent).toContain("說明文件");
    await click(toggle(row(host, "docs/design/a.png")));
    expect(paperOf(host, "docs/design/a.png")!.querySelector("img")).not.toBeNull();
    await click(toggle(row(host, "docs/design/p.html")));
    const web = paperOf(host, "docs/design/p.html")!;
    expect(web.querySelector("iframe")).not.toBeNull();
    expect(web.textContent).toContain("在隔離的框裡跑");
  });

  it("資料夾與檔案那一條不掛", async () => {
    const { host } = await mount(bodyOf(F));
    expect(paperOf(host, F)).toBeNull();
    for (const el of host.querySelectorAll("[data-design-toggle]")) expect(el.closest(`.${css.paper}`)).toBeNull();
    expect(papers(host)).toHaveLength(1);
  });

  it("讀取中不掛", async () => {
    fetchMock.mockImplementation(() => new Promise<Response>(() => {}));
    const { host } = await mount(bodyOf(F, "docs/design/n.md", "docs/design/p.html"));
    await click(toggle(row(host, "docs/design/n.md")));
    await click(toggle(row(host, "docs/design/p.html")));
    expect(host.querySelectorAll("[aria-busy='true']")).toHaveLength(3);
    expect(papers(host)).toHaveLength(0);
  });

  it.each([
    [502, "讀取失敗"],
    [404, "尚未合併，看不到"],
  ])("%s：文件與圖片都不掛（%s）", async (status, text) => {
    responses["/api/design-file"] = () => new Response("x", { status });
    const { host } = await mount(bodyOf("docs/design/n.md", "docs/design/a.png"));
    await click(toggle(row(host, "docs/design/n.md")));
    await click(toggle(row(host, "docs/design/a.png")));
    await act(async () => {
      host.querySelector("img")!.dispatchEvent(new Event("error"));
    });
    expect(row(host, "docs/design/n.md").textContent).toContain(text);
    expect(row(host, "docs/design/a.png").textContent).toContain(text);
    expect(papers(host)).toHaveLength(0);
  });

  it("沒有設計稿預覽不掛", async () => {
    responses["/api/design-origin"] = () => new Response("no", { status: 404 });
    const { host } = await mount(bodyOf("docs/design/p.html"));
    await click(toggle(row(host, "docs/design/p.html")));
    expect(host.textContent).toContain("這個環境沒有設計稿預覽");
    expect(papers(host)).toHaveLength(0);
  });
});

describe("收合貼住的列（design-preview-open 3.3）", () => {
  beforeEach(() => {
    responses["/api/design-file"] = () => new Response("# 說明文件", { status: 200 });
  });

  const place = (el: HTMLElement, top: number): void => {
    el.getBoundingClientRect = () => ({ top }) as DOMRect;
  };

  it("貼住時按收合：內容收掉之後捲回原位", async () => {
    const scrollBy = vi.spyOn(window, "scrollBy").mockImplementation(() => {});
    const { host } = await mount(bodyOf("docs/design/n.md"));
    await click(toggle(rows(host)[0]!));
    place(rows(host)[0]!, -300);
    let openWhenScrolled: boolean | null = null;
    scrollBy.mockImplementation(() => {
      openWhenScrolled = rows(host)[0]!.querySelector("[data-design-body]") !== null;
    });
    await click(toggle(rows(host)[0]!));
    expect(scrollBy).toHaveBeenCalledTimes(1);
    expect(scrollBy).toHaveBeenCalledWith(0, -300);
    expect(openWhenScrolled).toBe(false);
    scrollBy.mockRestore();
  });

  it("沒貼住時按收合，以及按展開：不捲", async () => {
    const scrollBy = vi.spyOn(window, "scrollBy").mockImplementation(() => {});
    const { host } = await mount(bodyOf("docs/design/n.md"));
    place(rows(host)[0]!, -300);
    await click(toggle(rows(host)[0]!));
    place(rows(host)[0]!, 200);
    await click(toggle(rows(host)[0]!));
    expect(scrollBy).not.toHaveBeenCalled();
    scrollBy.mockRestore();
  });
});

describe("整條能點（design-preview-open 2.3）", () => {
  beforeEach(() => {
    responses["/api/design-dir"] = tree({ [F]: [["README.md", "file"], ["x.zip", "file"]] });
    responses["/api/design-file"] = () => new Response("# 說明文件", { status: 200 });
  });

  it("按那一條的路徑字與標籤都能開收", async () => {
    const { host } = await mount(bodyOf(F));
    for (const path of [F, README]) {
      await click(row(host, path).querySelector<HTMLElement>("[data-design-path]")!);
      expect(isOpen(host, path), path).toBe(false);
      await click(toggle(row(host, path)).querySelector<HTMLElement>(`[data-design-tag]`)!);
      expect(isOpen(host, path), path).toBe(true);
    }
  });

  it("aria-label 是「展開」或「收合」加上那一列顯示的字", async () => {
    const { host } = await mount(bodyOf(F));
    expect(toggle(row(host, F)).getAttribute("aria-label")).toBe(`收合 ${F}`);
    expect(toggle(row(host, README)).getAttribute("aria-label")).toBe("收合 README.md");
    await click(toggle(row(host, README)));
    expect(toggle(row(host, README)).getAttribute("aria-label")).toBe("展開 README.md");
  });

  it("不能預覽的與設計稿外的沒有按鈕；連結照舊是連結", async () => {
    const { host } = await mount(bodyOf(F, "src/y.md", "https://example.com/x"));
    for (const path of [`${F}x.zip`, "src/y.md"]) expect(row(host, path).querySelector("button"), path).toBeNull();
    const link = host.querySelector("a[data-design-path]")!;
    expect(link.getAttribute("href")).toBe("https://example.com/x");
    expect(link.closest("button")).toBeNull();
  });

  it("樣式檔的高度用 --head-h：電腦 38px，寬 600px 以下與手機外殼裡 44px", () => {
    const css = readFileSync("src/web/task/design/DesignPreview.module.css", "utf8");
    expect(css).toMatch(/\.section\s*\{[^}]*--head-h:\s*38px/);
    expect(css).toMatch(/@media \(max-width: 600px\)\s*\{\s*\.section\s*\{[^}]*--head-h:\s*44px/);
    expect(css).toMatch(/:global\(\.m-shell\) \.section\s*\{[^}]*--head-h:\s*44px/);
    expect(css).toMatch(/\.head\s*\{[^}]*min-height:\s*var\(--head-h\)/);
  });

  it("手機寬度的間距 6px 蓋得過 button.head 的 8px：選擇器權重相同", () => {
    const css = readFileSync("src/web/task/design/DesignPreview.module.css", "utf8");
    expect(css).toMatch(/@media \(max-width: 600px\)\s*\{[^]*?button\.head,\s*\.head\s*\{\s*gap:\s*6px/);
  });
});
