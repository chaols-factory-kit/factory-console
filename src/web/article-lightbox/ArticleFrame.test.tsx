// @vitest-environment jsdom
// 文章裡的圖片與錄影：外圍灰底、錄影封面與 ▶。見 specs/evidence-article-layout/design.md 6.2。
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { TestShell } from "../testing.tsx";
import { ArticleQuestion } from "../actions/ArticleQuestion.tsx";
import { AnnotatableText } from "../article-annotate/AnnotatableText.tsx";
import { Text } from "../Text.tsx";
import type { Task } from "../../shared/model.ts";
import { ArticlePullSource } from "./pullSource.tsx";

// 任務內文、留言、規格不自己帶 PR 編號，跟畫面上一樣由外層給。
const fromTask = (node: ReactNode): ReactNode => <ArticlePullSource pulls={[{ number: 7 }] as unknown as Task["pulls"]}>{node}</ArticlePullSource>;

const render = vi.hoisted(() => vi.fn());
vi.mock("mermaid", () => ({ default: { initialize: vi.fn(), render } }));

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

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
  render.mockResolvedValue({ svg: '<svg viewBox="0 0 100 50"></svg>' });
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

const flush = (): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, 0))));

async function mount(node: ReactNode): Promise<{ host: HTMLElement; update: (next: ReactNode) => Promise<void> }> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  const update = async (next: ReactNode): Promise<void> => {
    await act(async () => {
      root.render(<TestShell>{next}</TestShell>);
    });
    await flush();
  };
  await update(node);
  return { host, update };
}

const fire = (el: Element, type: string): Promise<void> => act(async () => void el.dispatchEvent(new Event(type, { bubbles: type === "click" })));

// jsdom 不讀錄影檔：尺寸由測試給，再發 loadedmetadata。
async function load(el: HTMLVideoElement, width = 1280, height = 720): Promise<void> {
  Object.defineProperty(el, "videoWidth", { value: width, configurable: true });
  Object.defineProperty(el, "videoHeight", { value: height, configurable: true });
  await fire(el, "loadedmetadata");
}

const FRAME = "[data-media-frame]";
const img = (host: HTMLElement, name: string): HTMLImageElement => host.querySelector<HTMLImageElement>(`img[src$="${name}"]`)!;
const video = (host: HTMLElement): HTMLVideoElement => host.querySelector("video")!;
const playButtons = (host: HTMLElement): HTMLButtonElement[] => [...host.querySelectorAll<HTMLButtonElement>('button[aria-label="播放"]')];

const ARTICLE = "![一](a.png)\n\n![錄影](run.webm)\n\n```mermaid\ngraph TD; A-->B\n```\n\n![外面的](https://evil.example/x.png)";

function expectFramed(host: HTMLElement): void {
  expect(host.querySelectorAll(FRAME)).toHaveLength(2);
  expect(img(host, "a.png").closest(FRAME)).not.toBeNull();
  expect(video(host).closest(FRAME)).not.toBeNull();
  const diagram = host.querySelector(".article-media-diagram")!;
  expect(diagram).not.toBeNull();
  expect(diagram.closest(FRAME)).toBeNull();
  expect(host.querySelector(".blocked-img")!.closest(FRAME)).toBeNull();
}

describe("灰底", () => {
  it("任務內文：圖與錄影有，流程圖與「圖片未載入」沒有", async () => {
    const { host } = await mount(fromTask(<Text taskLinks>{ARTICLE}</Text>));
    expectFramed(host);
  });

  it("留言（分段畫的提問）：圖與錄影有，流程圖與「圖片未載入」沒有", async () => {
    const { host } = await mount(
      fromTask(<ArticleQuestion markdown={ARTICLE} questions={[]} picks={{}} owns={{}} onPicks={() => {}} onOwns={() => {}} />),
    );
    expectFramed(host);
  });

  it("規格：圖與錄影有，流程圖與「圖片未載入」沒有", async () => {
    const { host } = await mount(fromTask(<Text spec>{ARTICLE}</Text>));
    expectFramed(host);
  });

  it("讀不到的圖與錄影：灰底拿掉，只剩它自己", async () => {
    const { host } = await mount(<Text pull={7}>{"![一](a.png)\n\n![二](b.png)\n\n![錄影](run.webm)"}</Text>);
    await fire(img(host, "b.png"), "error");
    await fire(video(host), "error");
    expect(img(host, "b.png").closest(FRAME)).toBeNull();
    expect(video(host).closest(FRAME)).toBeNull();
    expect(img(host, "a.png").closest(FRAME)).not.toBeNull();
  });

  // jsdom 不套樣式表，顏色與尺寸讀 CSS 檔確認。
  it("顏色、寬度、內距、圓角照 design 6.2，圖本身沒有邊框與陰影", () => {
    const css = readFileSync(resolve("src/web/article-lightbox/media.module.css"), "utf8");
    const rule = (selector: string): string => {
      const at = css.indexOf(`${selector} {`);
      expect(at, selector).toBeGreaterThanOrEqual(0);
      return css.slice(at, css.indexOf("}", at));
    };
    const frame = rule(".frame");
    expect(frame).toContain("background: var(--mantine-color-gray-1)");
    expect(frame).toContain("width: fit-content");
    expect(frame).toContain("max-width: 100%");
    expect(frame).toContain("box-sizing: border-box");
    expect(frame).toContain("padding: 14px");
    expect(frame).toContain("border-radius: 8px");
    expect(rule(':global(:root[data-mantine-color-scheme="dark"]) .frame')).toContain("background: var(--mantine-color-dark-5)");
    const media = css.slice(css.indexOf(".frame.frame img"), css.indexOf("}", css.indexOf(".frame.frame img")));
    expect(media).toContain(".frame.frame video");
    expect(media).toContain("border: 0");
    expect(media).toContain("box-shadow: none");
    expect(media).toContain("border-radius: 4px");
  });
});

describe("錄影的封面與 ▶", () => {
  const poster = (host: HTMLElement): string | null => video(host).getAttribute("poster");

  it("圖在錄影前：封面是第一張圖，中央有 ▶", async () => {
    const { host } = await mount(<Text pull={7}>{"![一](a.png)\n\n![二](b.png)\n\n![錄影](run.webm)"}</Text>);
    await load(video(host));
    expect(poster(host)).toBe("/api/pulls/7/evidence/a.png");
    expect(playButtons(host)).toHaveLength(1);
    expect(video(host).hasAttribute("controls")).toBe(true);
  });

  it("圖在錄影後：一樣拿得到封面", async () => {
    const { host } = await mount(<Text pull={7}>{"![錄影](run.webm)\n\n![一](a.png)"}</Text>);
    await load(video(host));
    expect(poster(host)).toBe("/api/pulls/7/evidence/a.png");
    expect(playButtons(host)).toHaveLength(1);
  });

  it("分段畫的文章（可標註）：封面跨段找整篇第一張圖", async () => {
    const parts = [
      { kind: "text" as const, markdown: "![錄影](run.webm)", from: 0 },
      { kind: "text" as const, markdown: "![一](a.png)", from: 2 },
    ];
    const { host } = await mount(
      <AnnotatableText doc="d" markdown={"![錄影](run.webm)\n\n![一](a.png)"} scope={{ task: 7, station: "verify" }} textProps={{ pull: 7 }} mobile={false} parts={parts} />,
    );
    await load(video(host));
    expect(poster(host)).toBe("/api/pulls/7/evidence/a.png");
    expect(playButtons(host)).toHaveLength(1);
  });

  it("分段畫的提問（不能標註）：封面跨段找整篇第一張圖", async () => {
    const markdown = "![錄影](run.webm)\n\n- A：好\n\n![一](a.png)";
    const { host } = await mount(
      fromTask(
        <ArticleQuestion
          markdown={markdown}
          questions={[{ title: "", body: "", options: [{ id: "A", text: "好", effect: "" }], recommended: null, optionLines: [2, 3] }]}
          picks={{}}
          owns={{}}
          onPicks={() => {}}
          onOwns={() => {}}
        />,
      ),
    );
    expect(host.querySelectorAll(".text")).toHaveLength(2);
    await load(video(host));
    expect(poster(host)).toBe("/api/pulls/7/evidence/a.png");
    expect(playButtons(host)).toHaveLength(1);
  });

  it("別篇文章的圖不拿來當封面", async () => {
    const { host } = await mount(
      <>
        <Text pull={7}>{"![一](a.png)"}</Text>
        <Text pull={7}>{"![錄影](run.webm)"}</Text>
      </>,
    );
    await load(video(host));
    expect(poster(host)).toBeNull();
    expect(playButtons(host)).toHaveLength(0);
  });

  it("沒有圖的文章：沒有封面也沒有 ▶", async () => {
    const { host } = await mount(<Text pull={7}>{"![錄影](run.webm)\n\n![外面的](https://evil.example/x.png)"}</Text>);
    await load(video(host));
    expect(poster(host)).toBeNull();
    expect(playButtons(host)).toHaveLength(0);
    expect(video(host).hasAttribute("controls")).toBe(true);
  });

  it("文章換了內容：封面跟著重讀", async () => {
    const { host, update } = await mount(<Text pull={7}>{"![一](a.png)\n\n![錄影](run.webm)"}</Text>);
    await load(video(host));
    await update(<Text pull={7}>{"![二](b.png)\n\n![錄影](run.webm)"}</Text>);
    expect(poster(host)).toBe("/api/pulls/7/evidence/b.png");
    await update(<Text pull={7}>{"![錄影](run.webm)"}</Text>);
    expect(poster(host)).toBeNull();
    expect(playButtons(host)).toHaveLength(0);
  });

  it("按 ▶ 呼叫 play；開始播放後 ▶ 不見", async () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(async () => {});
    const { host } = await mount(<Text pull={7}>{"![一](a.png)\n\n![錄影](run.webm)"}</Text>);
    await load(video(host));
    await act(async () => void playButtons(host)[0]!.click());
    expect(play).toHaveBeenCalledTimes(1);
    expect(play.mock.contexts[0]).toBe(video(host));
    await fire(video(host), "play");
    expect(playButtons(host)).toHaveLength(0);
  });

  it("▶ 不在選字與放大裡：段落的 data-src 不變，按 ▶ 不開光箱", async () => {
    vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(async () => {});
    const { host } = await mount(
      <Text pull={7} lineMarks>
        {"前面 ![一](a.png) 中間 ![錄影](run.webm) 後面"}
      </Text>,
    );
    await load(video(host));
    const p = host.querySelector("p")!;
    expect(p.getAttribute("data-src")).toBe("1-1");
    expect(p.textContent).toBe("前面  中間  後面");
    await act(async () => void playButtons(host)[0]!.click());
    expect(document.querySelector(".ul-lb")).toBeNull();
    expect(host.querySelectorAll('button[aria-label="放大"]')).toHaveLength(2);
  });
});

// jsdom 不排版：量的是交給瀏覽器的寬與比例。實際寬高在預覽裡量。
describe("錄影的大小照錄影自己的尺寸", () => {
  const size = (host: HTMLElement): [string, string] => [video(host).style.width, video(host).style.aspectRatio];
  const ARTICLE_WITH_VIDEO = "![一](a.png)\n\n![錄影](run.webm)";

  it("讀到尺寸之前沒有封面與 ▶；讀到之後寬與比例照錄影，按 ▶ 前後不變", async () => {
    const { host } = await mount(<Text pull={7}>{ARTICLE_WITH_VIDEO}</Text>);
    expect(video(host).getAttribute("preload")).toBe("metadata");
    expect(video(host).hasAttribute("poster")).toBe(false);
    expect(playButtons(host)).toHaveLength(0);

    await load(video(host), 800, 450);
    expect(video(host).hasAttribute("poster")).toBe(true);
    expect(playButtons(host)).toHaveLength(1);
    expect(size(host)).toEqual(["800px", "800 / 450"]);

    await fire(video(host), "play");
    expect(size(host)).toEqual(["800px", "800 / 450"]);
  });

  it("讀到尺寸後把寬與比例交給樣式（限高時照比例縮）；讀到之前沒有", async () => {
    const { host } = await mount(<Text pull={7}>{ARTICLE_WITH_VIDEO}</Text>);
    const vars = (): [string, string] => [
      video(host).style.getPropertyValue("--video-width"),
      video(host).style.getPropertyValue("--video-ratio"),
    ];
    expect(vars()).toEqual(["", ""]);
    await load(video(host), 800, 450);
    expect(vars()).toEqual(["800px", String(16 / 9)]);
  });

  it("換了一支錄影：尺寸與封面等新的那一支讀到", async () => {
    const { host, update } = await mount(<Text pull={7}>{ARTICLE_WITH_VIDEO}</Text>);
    await load(video(host), 800, 450);
    await update(<Text pull={7}>{"![一](a.png)\n\n![錄影](other.webm)"}</Text>);
    expect(size(host)).toEqual(["", ""]);
    expect(video(host).hasAttribute("poster")).toBe(false);
    expect(playButtons(host)).toHaveLength(0);
  });

  it("封面比例不同：整張放進錄影的框，不變形、不裁掉；最寬到欄寬", () => {
    const css = readFileSync(resolve("src/web/article-lightbox/media.module.css"), "utf8");
    const at = css.indexOf(".video > video {");
    expect(at).toBeGreaterThanOrEqual(0);
    expect(css.slice(at, css.indexOf("}", at))).toContain("object-fit: contain");
    const global = readFileSync(resolve("src/web/styles.css"), "utf8");
    expect(global).toMatch(/\.text img,\s*\.text video\s*\{[^}]*max-width:\s*100%[^}]*height:\s*auto/);
  });
});

describe("錄影讀不到", () => {
  const ARTICLE_WITH_VIDEO = "![一](a.png)\n\n![錄影](run.webm)";

  function expectPlain(host: HTMLElement): void {
    expect(video(host).hasAttribute("poster")).toBe(false);
    expect(video(host).hasAttribute("controls")).toBe(true);
    expect(playButtons(host)).toHaveLength(0);
    expect(video(host).closest(FRAME)).toBeNull();
  }

  it("不畫封面與 ▶，照原本的錄影顯示", async () => {
    const { host } = await mount(<Text pull={7}>{ARTICLE_WITH_VIDEO}</Text>);
    await fire(video(host), "error");
    expectPlain(host);
  });

  it("讀到尺寸之後才壞掉：一樣拿掉，重讀到尺寸也不畫回來", async () => {
    const { host } = await mount(<Text pull={7}>{ARTICLE_WITH_VIDEO}</Text>);
    await load(video(host));
    await fire(video(host), "error");
    await load(video(host));
    expectPlain(host);
  });
});
