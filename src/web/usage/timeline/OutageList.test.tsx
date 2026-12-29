// @vitest-environment jsdom
import { MantineProvider } from "@mantine/core";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import type { TimelineHelper, TimelineOutage } from "../../../shared/model.ts";
import { outageText } from "./format.ts";
import { OutageList } from "./OutageList.tsx";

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

const roots: { root: Root; el: HTMLElement }[] = [];
afterEach(() => {
  for (const r of roots.splice(0)) {
    act(() => r.root.unmount());
    r.el.remove();
  }
});

// 用本機時間造，畫面寫的也是本機時間。
const local = (day: number, h: number, m: number): string => new Date(2026, 11, day, h, m).toISOString();
const NOW = local(29, 20, 0);

const gap = (from: string, to: string | null, end: TimelineOutage["end"] = "recovered"): TimelineOutage => ({ from, to, end });

function helper(over: Partial<TimelineHelper> = {}): TimelineHelper {
  const outages = over.outages ?? [gap(local(29, 2, 10), local(29, 2, 14)), gap(local(29, 14, 41), local(29, 19, 38))];
  return { key: "h0", label: "輔機", log: "ok", points: [], outage_count: outages.length, ...over, outages };
}

async function mount(helpers: TimelineHelper[]) {
  const el = document.createElement("div");
  document.body.appendChild(el);
  const root = createRoot(el);
  roots.push({ root, el });
  // 不讓 Mantine 插 <style>：下面有幾條直接比整個容器的字。
  const provider = { withGlobalClasses: false, withCssVariables: false };
  await act(async () => root.render(createElement(MantineProvider, provider as never, createElement(OutageList, { helpers, now: NOW }))));
  const rows = (): string[][] => [...el.querySelectorAll("li")].map((li) => [...li.querySelectorAll("[data-part]")].map((s) => s.textContent!));
  const toggle = (): HTMLButtonElement | null => el.querySelector("button");
  return { el, rows, toggle };
}

describe("outageText", () => {
  it("恢復了、還沒恢復、主機沒有在問、跨日", () => {
    expect(outageText(gap(local(29, 14, 41), local(29, 19, 38)))).toBe("12-29 14:41 到 19:38");
    expect(outageText(gap(local(29, 14, 41), null, "ongoing"))).toBe("12-29 14:41 起，還沒恢復");
    expect(outageText(gap(local(29, 14, 41), local(29, 19, 38), "unasked"))).toBe("12-29 14:41 到 19:38，之後主機沒有在問");
    expect(outageText(gap(local(28, 23, 50), local(29, 0, 20)))).toBe("12-28 23:50 到 12-29 00:20");
  });
});

describe("斷線清單", () => {
  it("標題寫次數，新的在上面，每一列寫時間與多久；一台不寫稱呼", async () => {
    const { el, rows, toggle } = await mount([helper()]);
    expect(el.textContent).toContain("輔機連不上 2 次");
    expect(rows()).toEqual([
      ["12-29 14:41 到 19:38", "4 小時 57 分"],
      ["12-29 02:10 到 02:14", "4 分"],
    ]);
    expect(toggle()).toBeNull();
  });

  it("還沒恢復的多久算到現在", async () => {
    const { rows } = await mount([helper({ outages: [gap(local(29, 14, 41), null, "ongoing")] })]);
    expect(rows()).toEqual([["12-29 14:41 起，還沒恢復", "5 小時 19 分"]]);
  });

  it("次數是每一台 outage_count 加總；兩台以上每一列寫稱呼、照時間新的在上面", async () => {
    const a = helper({ label: "輔機 A", outages: [gap(local(29, 2, 0), local(29, 2, 5))], outage_count: 301 });
    const b = helper({ key: "h1", label: "輔機 B", outages: [gap(local(29, 9, 0), local(29, 9, 5))] });
    const { el, rows } = await mount([a, b]);
    expect(el.textContent).toContain("輔機連不上 302 次");
    expect(rows().map((r) => r[0])).toEqual(["輔機 B 12-29 09:00 到 09:05", "輔機 A 12-29 02:00 到 02:05"]);
  });

  it("超過 6 筆先列最新 6 筆，展開全部後可以收起", async () => {
    const outages = Array.from({ length: 30 }, (_, i) => gap(local(1 + Math.floor(i / 10), i % 10, 0), local(1 + Math.floor(i / 10), i % 10, 5)));
    const { el, rows, toggle } = await mount([helper({ outages })]);
    expect(el.textContent).toContain("輔機連不上 30 次");
    expect(rows()).toHaveLength(6);
    expect(rows()[0]![0]).toBe("12-03 09:00 到 09:05");
    expect(toggle()!.textContent).toBe("展開全部");
    await act(async () => toggle()!.click());
    expect(rows()).toHaveLength(30);
    expect(toggle()!.textContent).toBe("收起");
    await act(async () => toggle()!.click());
    expect(rows()).toHaveLength(6);
  });

  it("剛好 6 筆不出現展開", async () => {
    const outages = Array.from({ length: 6 }, (_, i) => gap(local(1, i, 0), local(1, i, 5)));
    const { rows, toggle } = await mount([helper({ outages })]);
    expect(rows()).toHaveLength(6);
    expect(toggle()).toBeNull();
  });

  it("紀錄都在而沒有斷過：寫「這段時間沒有連不上」", async () => {
    const { el } = await mount([helper({ outages: [] }), helper({ key: "h1", outages: [] })]);
    expect(el.textContent).toBe("這段時間沒有連不上");
  });

  it("有一台沒有紀錄或讀失敗、又沒有時段：不寫那一句", async () => {
    for (const log of ["empty", "failed"] as const) {
      const { el } = await mount([helper({ outages: [] }), helper({ key: "h1", log, outages: [] })]);
      expect(el.textContent).not.toContain("沒有連不上");
      expect(el.querySelector("li")).toBeNull();
    }
  });
});
