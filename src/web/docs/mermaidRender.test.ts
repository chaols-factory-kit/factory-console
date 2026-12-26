// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { lightSvgUrl, renderDiagram } from "./mermaidRender.ts";

const mocks = vi.hoisted(() => ({
  initialize: vi.fn(),
  render: vi.fn(),
  log: [] as string[],
}));
vi.mock("mermaid", () => ({ default: { initialize: mocks.initialize, render: mocks.render } }));

let currentTheme = "";
let running = 0;
let maxRunning = 0;
let releases: Array<() => void> = [];

beforeEach(() => {
  currentTheme = "";
  running = 0;
  maxRunning = 0;
  releases = [];
  mocks.log.length = 0;
  mocks.initialize.mockReset();
  mocks.render.mockReset();
  mocks.initialize.mockImplementation((cfg: { theme: string }) => {
    currentTheme = cfg.theme;
  });
  mocks.render.mockImplementation(
    (id: string) =>
      new Promise((resolve) => {
        running++;
        maxRunning = Math.max(maxRunning, running);
        mocks.log.push(`${id}:${currentTheme}`);
        releases.push(() => {
          running--;
          resolve({ svg: `<svg data-theme="${currentTheme}"></svg>` });
        });
      }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const tick = () => new Promise((r) => setTimeout(r, 0));

describe("renderDiagram 串列", () => {
  it("同時呼叫兩次、主題不同：render 一個接一個，各用各的主題", async () => {
    const a = renderDiagram("graph TD; A-->B", "dark", "a");
    const b = renderDiagram("graph TD; A-->B", "default", "b");
    await tick();
    expect(mocks.render).toHaveBeenCalledTimes(1);
    releases[0]!();
    await tick();
    expect(mocks.render).toHaveBeenCalledTimes(2);
    releases[1]!();
    const [ra, rb] = await Promise.all([a, b]);
    expect(maxRunning).toBe(1);
    expect(mocks.log).toEqual(["a:dark", "b:default"]);
    expect(ra).toEqual({ svg: '<svg data-theme="dark"></svg>' });
    expect(rb).toEqual({ svg: '<svg data-theme="default"></svg>' });
  });

  it("前一張畫壞了，後一張照常畫", async () => {
    mocks.render.mockImplementationOnce(() => Promise.reject(new Error("壞了")));
    const a = renderDiagram("x", "dark", "a");
    const b = renderDiagram("y", "default", "b");
    await tick();
    releases[0]!();
    expect(await a).toEqual({ error: "壞了" });
    expect(await b).toEqual({ svg: '<svg data-theme="default"></svg>' });
  });

  it("initialize 帶 strict", async () => {
    const p = renderDiagram("x", "dark", "a");
    await tick();
    releases[0]!();
    await p;
    expect(mocks.initialize).toHaveBeenCalledWith({ startOnLoad: false, securityLevel: "strict", theme: "dark" });
  });
});

describe("換行標籤", () => {
  // mermaid 清理 HTML 之後，<br> 沒有收尾。<img> 只收合法的 XML。
  const dirty =
    '<svg xmlns="http://www.w3.org/2000/svg"><foreignObject><div xmlns="http://www.w3.org/1999/xhtml">' +
    '<p>甲<br>乙<br />丙<br class="x">丁<br/>戊</p></div></foreignObject></svg>';

  it("畫出來的 SVG 是合法的 XML，每一個換行都在", async () => {
    mocks.render.mockImplementationOnce(() => Promise.resolve({ svg: dirty }));
    const r = await renderDiagram("x", "default", "a");
    const svg = "svg" in r ? r.svg : "";
    const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
    expect(doc.querySelector("parsererror")).toBeNull();
    expect(doc.querySelectorAll("br")).toHaveLength(4);
    expect(doc.querySelector('br[class="x"]')).not.toBeNull();
  });

  it("光箱用的淺色版也一樣", async () => {
    let blob: Blob | null = null;
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: vi.fn((b: Blob) => ((blob = b), "blob:light")) }));
    mocks.render.mockImplementationOnce(() => Promise.resolve({ svg: dirty }));
    await lightSvgUrl("x");
    const text = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.readAsText(blob!);
    });
    expect(new DOMParser().parseFromString(text, "image/svg+xml").querySelector("parsererror")).toBeNull();
  });
});

describe("lightSvgUrl", () => {
  it("一律用 default 主題，回 Blob 網址", async () => {
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: vi.fn(() => "blob:light") }));
    const p = lightSvgUrl("graph TD; A-->B");
    await tick();
    releases[0]!();
    expect(await p).toBe("blob:light");
    expect(mocks.initialize).toHaveBeenCalledWith(expect.objectContaining({ theme: "default" }));
  });

  it("畫失敗回 null", async () => {
    mocks.render.mockImplementationOnce(() => Promise.reject(new Error("壞了")));
    expect(await lightSvgUrl("x")).toBeNull();
  });
});
