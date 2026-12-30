// @vitest-environment jsdom
// 設定頁的工人數每一台一格（specs/multi-machine design 第 6 節 Boundary 4）。
// 標題「工人數」與每一台的位址（specs/machine-address design 第 6 節 B2）。
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { EventResult, GateSettings } from "../../shared/model.ts";
import { cleanupTestRoots } from "../testRoots.ts";
import { button, click, mount, settings, stubMatchMedia, text } from "./gateTestKit.tsx";
import { SettingsContent } from "./SettingsContent.tsx";

const flag = vi.hoisted(() => ({ showcase: false }));
vi.mock("../showcase/flag.ts", () => ({
  get SHOWCASE() {
    return flag.showcase;
  },
}));

const ADDRESSES = { main: "192.0.2.10", h0: "192.0.2.20", h1: "192.0.2.30" };
const reply = (addresses: Record<string, string | null> = ADDRESSES) =>
  vi.fn(async (_url: string) => new Response(JSON.stringify({ addresses })));

beforeAll(() => {
  stubMatchMedia();
  globalThis.ResizeObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
});
beforeEach(() => {
  vi.stubGlobal("fetch", reply());
});
afterEach(() => {
  expect(cleanupTestRoots()).toBe(0);
  document.body.innerHTML = "";
  flag.showcase = false;
  vi.unstubAllGlobals();
});

const one = (slots = 4): GateSettings => settings({ parallel: 4, helpers: [{ label: "輔機", slots }] });
const two = (): GateSettings =>
  settings({ parallel: 4, helpers: [{ label: "輔機 A", slots: 3 }, { label: "輔機 B", slots: 2 }] });

async function render(
  s: GateSettings,
  save: (b: unknown) => Promise<EventResult> = async () => ({ ok: true }) as EventResult,
  load: () => Promise<GateSettings> = async () => s,
): Promise<void> {
  await mount(<SettingsContent load={load} save={save} />);
}

const input = (label: string): HTMLInputElement => document.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;
const zoneOf = (label: string): HTMLElement => input(label).closest<HTMLElement>("[data-workers]")!;
const buttonIn = (label: string, name: string): HTMLButtonElement | undefined =>
  [...zoneOf(label).querySelectorAll("button")].find((b) => b.textContent === name);
const ICON = 'button[aria-label="主機工人數的說明"]';
// 每一列左邊：名稱，與下一行的位址。沒有位址那一行是 undefined。
const rows = (): [string, string | undefined][] =>
  [...document.querySelectorAll("[data-workers] .settings-row-label")].map((l) => {
    const address = l.querySelector("[data-machine-address]")?.textContent ?? undefined;
    return [(l.textContent ?? "").slice(0, (l.textContent ?? "").length - (address?.length ?? 0)), address];
  });
const titles = (): (string | null)[] => [...document.querySelectorAll(".settings-title")].map((t) => t.textContent);
async function type(label: string, v: string): Promise<void> {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input(label), v);
    input(label).dispatchEvent(new Event("input", { bubbles: true }));
  });
}
const blur = (label: string): Promise<void> =>
  act(async () => {
    input(label).focus();
    input(label).blur();
  });

describe("設定頁的工人數：一台一格", () => {
  it("沒有輔機：跟現在一樣一列「工人數」，沒有標題，不叫位址介面", async () => {
    const fetch = reply();
    vi.stubGlobal("fetch", fetch);
    await render(settings({ parallel: 3, helpers: [] }));
    expect(rows()).toEqual([["工人數", undefined]]);
    expect(titles()).toEqual(["決定模式"]);
    expect(text()).not.toContain("主機");
    expect(text()).not.toContain("不派工");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("一台輔機：標題「工人數」，兩列寫名稱與位址，主機在上，各自是已存的值", async () => {
    await render(one(2));
    expect(titles()).toEqual(["工人數", "決定模式"]);
    expect(rows()).toEqual([["主機", "192.0.2.10"], ["輔機", "192.0.2.20"]]);
    expect(input("主機的工人數").value).toBe("5");
    expect(input("輔機的工人數").value).toBe("2");
    expect(button("儲存")).toBeUndefined();
  });

  it.each([
    ["有位址", false],
    ["沒有位址（展示版）", true],
  ])("%s：只有主機有圖示，在名稱那一行右邊、不在 label 裡", async (_case, showcase) => {
    flag.showcase = showcase;
    await render(two());
    expect(document.querySelectorAll(ICON)).toHaveLength(1);
    const icon = document.querySelector(ICON)!;
    const label = document.querySelector('label[for="settings-parallel-input"]')!;
    expect(zoneOf("主機的工人數").contains(icon)).toBe(true);
    expect(icon.closest("label")).toBeNull();
    expect(label.textContent).toBe("主機");
    expect(label.nextElementSibling).toBe(icon);
    expect(icon.parentElement!.querySelector("[data-machine-address]")).toBeNull();
  });

  it("兩台輔機：三列，照 label，各帶自己的位址", async () => {
    await render(two());
    expect(rows()).toEqual([["主機", "192.0.2.10"], ["輔機 A", "192.0.2.20"], ["輔機 B", "192.0.2.30"]]);
  });

  it("「工人數」標題跟「決定模式」同一個樣式，在第一列上面，沒有問號", async () => {
    await render(one());
    const [mine, decide] = [...document.querySelectorAll(".settings-title")];
    expect(mine!.tagName).toBe(decide!.tagName);
    expect(mine!.parentElement!.className).toBe(decide!.parentElement!.className);
    const first = document.querySelector("[data-workers]")!;
    expect(mine!.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(mine!.parentElement!.querySelector("button")).toBeNull();
  });

  it.each([
    ["主機", { main: null, h0: "192.0.2.20" }, ["位址讀取失敗", "192.0.2.20"], "主機的工人數", { parallel: 5, sha: "sha1" }, "6"],
    ["輔機", { main: "192.0.2.10", h0: null }, ["192.0.2.10", "位址讀取失敗"], "輔機的工人數", { machine: { index: 0, slots: 5 }, sha: "sha1" }, "5"],
  ])("%s的位址讀不到：寫「位址讀取失敗」，那一台照樣能改、能存", async (_who, addresses, lines, label, body, typed) => {
    vi.stubGlobal("fetch", reply(addresses));
    const save = vi.fn(async (_b: unknown) => ({ ok: true }) as EventResult);
    await render(one(), save);
    expect(rows().map(([, a]) => a)).toEqual(lines);
    await type(label, typed);
    await click(buttonIn(label, "儲存"));
    expect(save).toHaveBeenCalledWith(body);
  });

  it("位址還沒讀到：第二行空著", async () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => {})));
    await render(one());
    expect(rows()).toEqual([["主機", ""], ["輔機", ""]]);
  });

  it("存完重讀設定，位址介面只被叫 1 次", async () => {
    const fetch = reply();
    vi.stubGlobal("fetch", fetch);
    await render(one());
    await type("主機的工人數", "6");
    await click(buttonIn("主機的工人數", "儲存"));
    await type("輔機的工人數", "5");
    await click(buttonIn("輔機的工人數", "儲存"));
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0]?.[0]).toBe("/api/machines/addresses");
  });

  it("展示版：有標題與名稱，沒有位址那一行，不叫位址介面", async () => {
    flag.showcase = true;
    const fetch = reply();
    vi.stubGlobal("fetch", fetch);
    await render(one());
    expect(titles()).toEqual(["工人數", "決定模式"]);
    expect(rows()).toEqual([["主機", undefined], ["輔機", undefined]]);
    expect(text()).not.toContain("位址讀取失敗");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("設定列的兩行照原稿 mock.html 的 B：名稱行高 20px、隔 2px、位址 13px", () => {
    const css = readFileSync(join(import.meta.dirname, "../styles.css"), "utf8");
    const rule = (selector: RegExp): string => selector.exec(css)?.[1] ?? "";
    const pair = rule(/\.settings-row-label > span\s*\{([^}]*)\}/);
    expect(pair).toMatch(/line-height: 20px;/);
    expect(pair).toMatch(/gap: 2px;/);
    expect(rule(/\.settings-row-label \[data-machine-address\]\s*\{([^}]*)\}/)).toMatch(/font-size: 13px;/);
  });

  it("存輔機那一格只送那一台，另一格的草稿留著", async () => {
    const save = vi.fn(async (_b: unknown) => ({ ok: true }) as EventResult);
    const after = settings({ parallel: 4, factory_sha: "sha2", helpers: [{ label: "輔機 A", slots: 3 }, { label: "輔機 B", slots: 6 }] });
    const load = vi.fn<() => Promise<GateSettings>>().mockResolvedValueOnce(two()).mockResolvedValue(after);
    await render(two(), save, load);
    await type("主機的工人數", "8");
    await type("輔機 B的工人數", "6");
    expect(buttonIn("輔機 A的工人數", "儲存")).toBeUndefined();
    await click(buttonIn("輔機 B的工人數", "儲存"));
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith({ machine: { index: 1, slots: 6 }, sha: "sha1" });
    expect(input("輔機 B的工人數").value).toBe("6");
    expect(zoneOf("輔機 B的工人數").textContent).toContain("已儲存");
    expect(buttonIn("輔機 B的工人數", "儲存")).toBeUndefined();
    expect(input("主機的工人數").value).toBe("8");
    expect(buttonIn("主機的工人數", "儲存")).toBeDefined();
  });

  it("存主機那一格送 parallel（填的總數減 1），不帶 machine", async () => {
    const save = vi.fn(async (_b: unknown) => ({ ok: true }) as EventResult);
    await render(one(), save);
    await type("主機的工人數", "6");
    await click(buttonIn("主機的工人數", "儲存"));
    expect(save).toHaveBeenCalledWith({ parallel: 5, sha: "sha1" });
  });

  it("還原只還原那一格", async () => {
    await render(two());
    await type("輔機 A的工人數", "9");
    await type("輔機 B的工人數", "9");
    await click(buttonIn("輔機 A的工人數", "還原"));
    expect(input("輔機 A的工人數").value).toBe("3");
    expect(input("輔機 B的工人數").value).toBe("9");
  });

  it("輔機的範圍與錯誤訊息照舊 1 到 32", async () => {
    await render(one());
    await type("輔機的工人數", "33");
    expect(zoneOf("輔機的工人數").textContent).toContain("要在 1 到 32 之間");
    expect(buttonIn("輔機的工人數", "儲存")!.disabled).toBe(true);
    await type("輔機的工人數", "");
    expect(zoneOf("輔機的工人數").textContent).toContain("請填工人數，1 到 32 的整數");
    expect(buttonIn("輔機的工人數", "儲存")!.disabled).toBe(true);
  });

  it("位子 0：顯示 0 加「不派工」，打開時沒有錯誤；點一下再離開也不變", async () => {
    await render(one(0));
    expect(input("輔機的工人數").value).toBe("0");
    expect(zoneOf("輔機的工人數").textContent).toContain("不派工");
    expect(zoneOf("主機的工人數").textContent).not.toContain("不派工");
    expect(document.querySelector('[role="alert"]')).toBeNull();
    await blur("輔機的工人數");
    expect(input("輔機的工人數").value).toBe("0");
    expect(button("儲存")).toBeUndefined();
    expect(document.querySelector('[role="alert"]')).toBeNull();
  });

  it("位子 0 改過之後才照 1 到 32 檢查，加得上去", async () => {
    const save = vi.fn(async (_b: unknown) => ({ ok: true }) as EventResult);
    await render(one(0), save);
    await type("輔機的工人數", "40");
    expect(zoneOf("輔機的工人數").textContent).toContain("要在 1 到 32 之間");
    expect(zoneOf("輔機的工人數").textContent).not.toContain("不派工");
    await type("輔機的工人數", "2");
    await click(buttonIn("輔機的工人數", "儲存"));
    expect(save).toHaveBeenCalledWith({ machine: { index: 0, slots: 2 }, sha: "sha1" });
  });

  it("「別人先改了」：重讀，輔機的草稿全部丟掉（順序可能換了）", async () => {
    const fresh = settings({ parallel: 4, factory_sha: "sha2", helpers: [{ label: "輔機 A", slots: 2 }, { label: "輔機 B", slots: 3 }] });
    const load = vi.fn<() => Promise<GateSettings>>().mockResolvedValueOnce(two()).mockResolvedValue(fresh);
    await render(two(), async () => ({ ok: false, error: "別人先改了 factory.json，請重新整理後再存" }), load);
    await type("輔機 A的工人數", "9");
    await type("輔機 B的工人數", "8");
    await click(buttonIn("輔機 A的工人數", "儲存"));
    expect(input("輔機 A的工人數").value).toBe("2");
    expect(input("輔機 B的工人數").value).toBe("3");
  });

  it("一格在送時，其他格的儲存不開放", async () => {
    let release: (r: EventResult) => void = () => {};
    await render(one(), () => new Promise<EventResult>((res) => (release = res)));
    await type("主機的工人數", "6");
    await type("輔機的工人數", "5");
    await click(buttonIn("輔機的工人數", "儲存"));
    expect(buttonIn("主機的工人數", "儲存")!.disabled).toBe(true);
    await act(async () => release({ ok: true }));
  });

  it("讀得懂但不能存（有讀不懂的格）：輔機那一格也不能存", async () => {
    await render({ ...one(), saveable: false });
    await type("輔機的工人數", "5");
    expect(buttonIn("輔機的工人數", "儲存")!.disabled).toBe(true);
  });
});
