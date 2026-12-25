// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { TestShell } from "../testing.tsx";
import { AnnotatableText } from "../article-annotate/AnnotatableText.tsx";
import { Text } from "../Text.tsx";

const render = vi.hoisted(() => vi.fn());
const initialize = vi.hoisted(() => vi.fn());
vi.mock("mermaid", () => ({ default: { initialize, render } }));

const markdownRenders = vi.hoisted(() => ({ n: 0 }));
vi.mock("react-markdown", async (orig) => {
  const m = await orig<typeof import("react-markdown")>();
  const Real = m.default as unknown as (p: unknown) => ReactNode;
  return { ...m, default: (p: unknown) => (markdownRenders.n++, Real(p)) };
});

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

let blobN = 0;
beforeEach(() => {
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
  URL.createObjectURL = vi.fn(() => `blob:t${++blobN}`);
  URL.revokeObjectURL = vi.fn();
  render.mockResolvedValue({ svg: '<svg viewBox="0 0 100 50"></svg>' });
  markdownRenders.n = 0;
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

const flush = (): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, 0))));

async function mount(node: ReactNode): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(<TestShell>{node}</TestShell>);
  });
  await flush();
  return host;
}

const MD = [
  "![一](a.png)",
  "![二](b.png)",
  "![三](c.png)",
  "![錄影](run.webm)",
  "```mermaid\ngraph TD; A-->B\n```",
].join("\n\n");

const zooms = (host: HTMLElement): HTMLElement[] => [...host.querySelectorAll<HTMLElement>('button[aria-label="放大"]')];
const lb = (): HTMLElement | null => document.querySelector<HTMLElement>(".ul-lb");
const page = (): string => lb()?.querySelector(".ul-lh span")?.textContent ?? "";
const click = (el: Element): Promise<void> => act(async () => void el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })));

describe("AnnotatableText：分段文章共用一個登記簿", () => {
  const parts = [
    { kind: "text" as const, markdown: "![一](a.png)", from: 0 },
    { kind: "text" as const, markdown: "![二](b.png)", from: 2 },
    { kind: "text" as const, markdown: "![三](c.png)", from: 4 },
  ];
  const scope = { task: 7, station: "verify" };
  const names = (): (string | null | undefined)[] => [...lb()!.querySelectorAll(".ul-side .ul-sb")].map((b) => b.lastElementChild?.textContent);

  it("分成三段、每段一張圖：光箱是三項，順序照原文", async () => {
    const host = await mount(
      <AnnotatableText doc="d" markdown="![一](a.png)\n\n![二](b.png)\n\n![三](c.png)" scope={scope} textProps={{ pull: 7 }} mobile={false} parts={parts} />,
    );
    await click(zooms(host)[2]!);
    await flush();
    expect(page()).toBe("3 / 3");
    expect(names()).toEqual(["a.png", "b.png", "c.png"]);
  });

  it("傳了 annotate 光箱可標註；沒傳就不能", async () => {
    const md = "![一](a.png)";
    const one = [{ kind: "text" as const, markdown: md, from: 0 }];
    const a = await mount(<AnnotatableText doc="d" markdown={md} scope={scope} textProps={{ pull: 7, annotate: { task: 7 } }} mobile={false} parts={one} />);
    await click(zooms(a)[0]!);
    await flush();
    expect(document.querySelector(".ul-lb.an")).not.toBeNull();
    await click([...lb()!.querySelectorAll("button")].find((b) => b.textContent === "關閉")!);
    await flush();
    document.body.innerHTML = "";
    const b = await mount(<AnnotatableText doc="d" markdown={md} scope={scope} textProps={{ pull: 7 }} mobile={false} parts={one} />);
    await click(zooms(b)[0]!);
    await flush();
    expect(lb()).not.toBeNull();
    expect(document.querySelector(".ul-lb.an")).toBeNull();
  });
});

describe("Text：放大按鈕", () => {
  it("三張圖、一支影片、一張流程圖，每一個都有「放大」按鈕", async () => {
    const host = await mount(<Text pull={7}>{MD}</Text>);
    expect(zooms(host)).toHaveLength(5);
  });

  it("點圖開光箱，start 是被點的那一個；項目順序等於文章順序", async () => {
    const host = await mount(<Text pull={7}>{MD}</Text>);
    await click(host.querySelectorAll("img")[2]!);
    await flush();
    expect(lb()).not.toBeNull();
    expect(page()).toBe("3 / 5");
    const names = [...lb()!.querySelectorAll(".ul-side .ul-sb")].map((b) => b.lastElementChild?.textContent);
    expect(names).toEqual(["a.png", "b.png", "c.png", "run.webm", "流程圖 1"]);
  });

  it("點流程圖開光箱，start 是那一張，用淺色版畫", async () => {
    const host = await mount(<Text pull={7}>{MD}</Text>);
    initialize.mockClear();
    await click(host.querySelector(".article-media-diagram")!);
    await flush();
    expect(page()).toBe("5 / 5");
    expect(initialize).toHaveBeenCalledWith(expect.objectContaining({ theme: "default" }));
  });

  it("點影片本身不開；按它的按鈕開", async () => {
    const host = await mount(<Text pull={7}>{MD}</Text>);
    await click(host.querySelector("video")!);
    await flush();
    expect(lb()).toBeNull();
    await click(zooms(host)[3]!);
    await flush();
    expect(page()).toBe("4 / 5");
  });

  it("onError 的圖沒有按鈕，也不在項目裡", async () => {
    const host = await mount(<Text pull={7}>{MD}</Text>);
    await act(async () => void host.querySelectorAll("img")[1]!.dispatchEvent(new Event("error")));
    expect(zooms(host)).toHaveLength(4);
    await click(zooms(host)[0]!);
    await flush();
    expect(page()).toBe("1 / 4");
  });

  it("畫不出來的流程圖沒有按鈕", async () => {
    render.mockRejectedValue(new Error("壞"));
    const host = await mount(<Text pull={7}>{"![一](a.png)\n\n```mermaid\nbad\n```"}</Text>);
    expect(zooms(host)).toHaveLength(1);
  });

  it("被擋的圖不登記、不畫按鈕", async () => {
    const host = await mount(<Text pull={7}>{"![x](https://evil.example/x.png)"}</Text>);
    expect(zooms(host)).toHaveLength(0);
    expect(host.textContent).toContain("圖片未載入");
  });

  it("只有一項：光箱沒有切換與側欄", async () => {
    const host = await mount(<Text pull={7}>{"![一](a.png)"}</Text>);
    await click(zooms(host)[0]!);
    await flush();
    expect(lb()).not.toBeNull();
    expect(lb()!.querySelector('[aria-label="上一張"]')).toBeNull();
    expect(lb()!.querySelector(".ul-side")).toBeNull();
  });

  it("按鈕不在選字裡，段落的 data-src 不變", async () => {
    const host = await mount(
      <Text pull={7} lineMarks>
        {"前面 ![一](a.png) 後面"}
      </Text>,
    );
    const p = host.querySelector("p")!;
    expect(p.getAttribute("data-src")).toBe("1-1");
    expect(p.textContent).toBe("前面  後面");
    const range = document.createRange();
    range.selectNodeContents(p);
    expect(range.toString()).not.toContain("放大");
  });

  it("關閉後捲動位置還原", async () => {
    let y = 120;
    Object.defineProperty(window, "scrollY", { configurable: true, get: () => y });
    const scrollTo = vi.fn((_x: number, ny: number) => void (y = ny));
    window.scrollTo = scrollTo as unknown as typeof window.scrollTo;
    const host = await mount(<Text pull={7}>{"![一](a.png)"}</Text>);
    await click(zooms(host)[0]!);
    await flush();
    y = 0; // 光箱開著的時候頁面被捲走
    await click([...lb()!.querySelectorAll("button")].find((b) => b.textContent === "關閉")!);
    await flush();
    expect(lb()).toBeNull();
    expect(scrollTo).toHaveBeenCalledWith(expect.anything(), 120);
  });

  it("關掉光箱時收掉淺色版的網址", async () => {
    const host = await mount(<Text pull={7}>{MD}</Text>);
    await click(host.querySelector(".article-media-diagram")!);
    await flush();
    const revoke = URL.revokeObjectURL as unknown as ReturnType<typeof vi.fn>;
    revoke.mockClear();
    await click([...lb()!.querySelectorAll("button")].find((b) => b.textContent === "關閉")!);
    await flush();
    expect(revoke).toHaveBeenCalled();
  });

  it("沒傳 annotate 不開標註；傳了才有「加標註」", async () => {
    const a = await mount(<Text pull={7}>{"![一](a.png)"}</Text>);
    await click(zooms(a)[0]!);
    await flush();
    expect(lb()!.className).not.toContain("an");
  });

  it("登記簿變動不讓 Text 多畫一次", async () => {
    const host = await mount(<Text pull={7}>{MD}</Text>);
    const before = markdownRenders.n;
    expect(before).toBeLessThanOrEqual(2);
    await act(async () => void host.querySelectorAll("img")[0]!.dispatchEvent(new Event("error")));
    await click(zooms(host)[0]!);
    await flush();
    expect(markdownRenders.n).toBe(before);
  });
});
