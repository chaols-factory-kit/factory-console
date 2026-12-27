// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, type ReactNode, useState } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanupTestRoots, createTestRoot } from "../../testRoots.ts";
import { TestShell } from "../../testing.tsx";
import { Text } from "../../Text.tsx";
import { useArticleFiles } from "./useArticleFiles.ts";
import { VerifyThumbs } from "./VerifyThumbs.tsx";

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
afterEach(() => {
  cleanupTestRoots();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

type File = { name: string; kind: "image" | "video"; poster?: string };

const FILES: File[] = [
  { name: "c1/run1/v.webm", kind: "video", poster: "c1/shots/a.png" },
  { name: "c1/plan/design.png", kind: "image" },
  { name: "c1/shots/a.png", kind: "image" },
  { name: "c1/shots/b.png", kind: "image" },
  { name: "c1/shots/空 白.png", kind: "image" },
  { name: "c1/run1/w.webm", kind: "video" },
];

function stubIndex(files: File[]): void {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ files }))));
}

// 跟 Verify 一樣的接法：證據全文包一層，讀出用到的檔，交給 VerifyThumbs。
function Harness({ body }: { body: string | null }): ReactNode {
  const [ref, used] = useArticleFiles(body);
  return (
    <>
      {body === null ? null : (
        <div ref={ref}>
          <Text pull={9}>{body}</Text>
        </div>
      )}
      <VerifyThumbs number={9} used={used} />
    </>
  );
}

async function mount(node: ReactNode): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => root.render(<TestShell>{node}</TestShell>));
  return host;
}

const line = (host: Element): HTMLDetailsElement | null => host.querySelector<HTMLDetailsElement>('details[data-block="verify-thumbs"]');
const title = (host: Element): string | null => line(host)?.querySelector("summary")?.textContent ?? null;
const labels = (host: Element): (string | null)[] => [...(line(host)?.querySelectorAll("button.ul-thumb") ?? [])].map((b) => b.getAttribute("aria-label"));
const missing = (host: Element): Element | null => host.querySelector(".evidence-missing");

const md = (...paths: string[]): string => paths.map((p) => `![圖](<${p}>)`).join("\n\n");

describe("其他截圖與錄影", () => {
  it("全部用到：沒有那一行，也不寫檔案沒有留下來", async () => {
    stubIndex(FILES);
    const host = await mount(<Harness body={md(...FILES.map((f) => f.name))} />);
    expect(line(host)).toBeNull();
    expect(missing(host)).toBeNull();
    expect(host.querySelector('[data-block="verify-thumbs"]')).toBeNull();
  });

  it("部分用到：N 是沒用到的數量，預設收合，截圖在前、錄影在後，各自照清單順序", async () => {
    stubIndex(FILES);
    const host = await mount(<Harness body={md("c1/shots/a.png", "c1/run1/v.webm", "c1/shots/空 白.png")} />);
    expect(title(host)).toBe("其他截圖與錄影（3）");
    expect(line(host)!.open).toBe(false);
    expect(labels(host)).toEqual(["截圖：c1/plan/design.png", "截圖：c1/shots/b.png", "錄影：c1/run1/w.webm"]);
  });

  it("展開後全部列出，不收成「+N」", async () => {
    stubIndex(Array.from({ length: 24 }, (_, i): File => ({ name: `s${i}.png`, kind: "image" })));
    const host = await mount(<Harness body="沒有圖" />);
    expect(title(host)).toBe("其他截圖與錄影（24）");
    expect(labels(host)).toHaveLength(24);
    expect(host.querySelector(".ul-thumb.more")).toBeNull();
  });

  it("只放連結的不算用到", async () => {
    stubIndex(FILES);
    const host = await mount(<Harness body={"[看圖](c1/shots/a.png) 與 [看錄影](c1/run1/v.webm)"} />);
    expect(title(host)).toBe("其他截圖與錄影（6）");
  });

  it("沒有證據全文：清單全部列在裡面，方案圖也算", async () => {
    stubIndex(FILES);
    const host = await mount(<Harness body={null} />);
    expect(title(host)).toBe("其他截圖與錄影（6）");
    expect(labels(host)).toContain("截圖：c1/plan/design.png");
  });

  it("別的 PR 的同名檔不算用到", async () => {
    stubIndex([{ name: "a.png", kind: "image" }]);
    const host = await mount(<Harness body="![圖](/api/pulls/9/evidence/b.png)" />);
    expect(title(host)).toBe("其他截圖與錄影（1）");
    const other = await mount(<VerifyThumbs number={9} used={new Set(["8/a.png"])} />);
    expect(title(other)).toBe("其他截圖與錄影（1）");
  });

  it("清單空：寫檔案沒有留下來", async () => {
    stubIndex([]);
    const host = await mount(<Harness body="沒有圖" />);
    expect(missing(host)?.textContent).toBe("檔案沒有留下來");
    expect(line(host)).toBeNull();
  });

  it("清單還沒讀到：兩樣都不畫", async () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => {})));
    const host = await mount(<Harness body="沒有圖" />);
    expect(line(host)).toBeNull();
    expect(missing(host)).toBeNull();
  });

  it("清單讀不到：兩樣都不畫", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("x", { status: 502 })));
    const host = await mount(<Harness body="沒有圖" />);
    expect(line(host)).toBeNull();
    expect(missing(host)).toBeNull();
  });

  it("內文換了才重讀用到的檔", async () => {
    stubIndex(FILES);
    let set: (body: string) => void = () => {};
    function Changing(): ReactNode {
      const [body, setBody] = useState("沒有圖");
      set = setBody;
      return <Harness body={body} />;
    }
    const host = await mount(<Changing />);
    expect(title(host)).toBe("其他截圖與錄影（6）");
    await act(async () => set(md("c1/shots/a.png")));
    expect(title(host)).toBe("其他截圖與錄影（5）");
  });

  it("清單項目的 poster 帶進縮圖；沒有 poster 的錄影不畫媒體元素；整列沒有 video", async () => {
    stubIndex([
      { name: "run1/v.webm", kind: "video", poster: "run1/a.png" },
      { name: "run2/w.webm", kind: "video" },
    ]);
    const host = await mount(<VerifyThumbs number={9} />);
    const cells = host.querySelectorAll(".ul-thumb.play");
    expect(cells).toHaveLength(2);
    expect(cells[0]!.querySelector("img")!.getAttribute("src")).toBe("/api/pulls/9/evidence/run1/a.png");
    expect(cells[1]!.querySelector("img, video")).toBeNull();
    expect(host.querySelector("video")).toBeNull();
  });

  it("點縮圖開光箱，只在這一行列出的幾個之間切換", async () => {
    stubIndex(FILES);
    const host = await mount(<Harness body={md("c1/shots/a.png", "c1/shots/b.png", "c1/shots/空 白.png", "c1/run1/v.webm")} />);
    await act(async () => line(host)!.querySelector<HTMLElement>("button.ul-thumb")!.click());
    const dialog = document.body.querySelector('[role="dialog"]')!;
    // 只有兩項：方案圖與沒用到的那段錄影
    expect(dialog.textContent).toContain("1 / 2");
    const srcs = [...dialog.querySelectorAll("img, video")].map((el) => el.getAttribute("src"));
    expect(srcs).toContain("/api/pulls/9/evidence/c1/plan/design.png");
    expect(srcs.filter((s) => s?.endsWith("shots/b.png"))).toEqual([]);
  });

  it("收合那一行高 44px 以上，縮圖換行、照原稿 72×52 圓角 4px", () => {
    const css = readFileSync(join(process.cwd(), "src/web/task/stations/VerifyThumbs.module.css"), "utf8");
    expect(css).toMatch(/\.summary\s*\{[^}]*min-height:\s*44px/);
    expect(css).toMatch(/\.more\s+:global\(\.ul-thumbs\)\s*\{[^}]*flex-wrap:\s*wrap/);
    expect(css).toMatch(/\.more\s+:global\(\.ul-thumb\)\s*\{[^}]*height:\s*52px[^}]*border-radius:\s*4px/);
  });
});
