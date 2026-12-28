// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, type ComponentProps } from "react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { cleanupTestRoots, createTestRoot } from "../../testRoots.ts";
import { fakeViewport } from "../../testViewport.ts";
import { WaveGraph } from "./WaveGraph.tsx";
import { buildWaves, type Waves } from "./waves.ts";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
});

const built = buildWaves([
  { key: "1", order: 1, name: "預覽 `內容`", after: [], external: [] },
  { key: "2", order: 2, name: "**文章**寬度", after: [], external: [] },
  { key: "3", order: null, name: "收尾", after: ["1", "2"], external: [2897] },
]) as Extract<Waves, { kind: "waves" }>;

async function mount(props: ComponentProps<typeof WaveGraph>, width = 1440): Promise<HTMLElement> {
  fakeViewport({ width, height: 800, coarse: false });
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(<WaveGraph {...props} />);
  });
  return host;
}

const all = (host: HTMLElement, sel: string): HTMLElement[] => [...host.querySelectorAll<HTMLElement>(sel)];
const boxes = (host: HTMLElement): HTMLElement[] => all(host, '[data-part="wave-box"]');

describe("WaveGraph", () => {
  it("標題「先後順序」；每批寫第 N 批，兩筆以上多寫可以同時做，一筆不寫", async () => {
    const host = await mount({ waves: built.waves });
    expect(host.querySelector("h2")!.textContent).toBe("先後順序");
    expect(all(host, '[data-part="wave-label"]').map((l) => [...l.children].map((c) => c.textContent))).toEqual([
      ["第 1 批", "可以同時做"],
      ["第 2 批"],
    ]);
  });

  it("框裡有「K. 名稱」與「等 …」；沒有 K 只寫名稱；名稱裡的反引號與 ** 拿掉", async () => {
    const host = await mount({ waves: built.waves });
    expect(boxes(host).map((b) => [...b.children].map((c) => c.textContent))).toEqual([
      ["1. 預覽 內容"],
      ["2. 文章寬度"],
      ["收尾", "等 1、2、#2897"],
    ]);
  });

  it("不給 extra：框不是連結", async () => {
    const host = await mount({ waves: built.waves });
    expect(host.querySelector("a")).toBeNull();
    expect(boxes(host)).toHaveLength(3);
  });

  it("給 extra：整個框是連結，多一行，外框照 tone", async () => {
    const host = await mount({
      waves: built.waves,
      extra: (key) => ({ line: `第二行 ${key}`, tone: key === "1" ? "shipped" : "plain", href: `#/task/${key}` }),
    });
    expect(boxes(host).map((b) => [b.tagName, b.getAttribute("href"), b.getAttribute("data-tone")])).toEqual([
      ["A", "#/task/1", "shipped"],
      ["A", "#/task/2", "plain"],
      ["A", "#/task/3", "plain"],
    ]);
    expect([...boxes(host)[2]!.children].map((c) => c.textContent)).toEqual(["收尾", "第二行 3", "等 1、2、#2897"]);
  });

  it("框是連結時字照樣靠左：選擇器贏得過手機外殼的 .m-shell a", () => {
    // .m-shell a 把連結設成 align-items: center。框是直欄的 flex，不蓋掉的話每一行都置中。
    // 單一類別（0,1,0）蓋不過一個類別加一個元素（0,1,1），要兩個類別。
    const css = readFileSync(join(import.meta.dirname, "WaveGraph.module.css"), "utf8");
    expect(css).toMatch(/\.graph \.box\s*\{[^}]*align-items:\s*stretch/);
  });

  it("手機寬度標成手機版（框一個一列由樣式照這個標記排）", async () => {
    expect((await mount({ waves: built.waves }, 1440)).querySelector('[data-part="wave-graph"]')!.getAttribute("data-mobile")).toBe("false");
    document.body.innerHTML = "";
    expect((await mount({ waves: built.waves }, 360)).querySelector('[data-part="wave-graph"]')!.getAttribute("data-mobile")).toBe("true");
  });
});
