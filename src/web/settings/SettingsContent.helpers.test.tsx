// @vitest-environment jsdom
// 設定頁的工人數每一台一格（specs/multi-machine design 第 6 節 Boundary 4）。
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { EventResult, GateSettings } from "../../shared/model.ts";
import { cleanupTestRoots } from "../testRoots.ts";
import { button, click, mount, settings, stubMatchMedia, text } from "./gateTestKit.tsx";
import { SettingsContent } from "./SettingsContent.tsx";

beforeAll(() => {
  stubMatchMedia();
  globalThis.ResizeObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
});
afterEach(() => {
  expect(cleanupTestRoots()).toBe(0);
  document.body.innerHTML = "";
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
const labels = (): (string | null)[] => [...document.querySelectorAll("[data-workers] label")].map((l) => l.textContent);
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
  it("沒有輔機：跟現在一樣一列「工人數」", async () => {
    await render(settings({ parallel: 3, helpers: [] }));
    expect(labels()).toEqual(["工人數"]);
    expect(text()).not.toContain("主機");
    expect(text()).not.toContain("不派工");
  });

  it("一台輔機：兩列，主機在上，各自是已存的值", async () => {
    await render(one(2));
    expect(labels()).toEqual(["主機的工人數", "輔機的工人數"]);
    expect(input("主機的工人數").value).toBe("4");
    expect(input("輔機的工人數").value).toBe("2");
    expect(button("儲存")).toBeUndefined();
  });

  it("兩台輔機：三列，照 label", async () => {
    await render(two());
    expect(labels()).toEqual(["主機的工人數", "輔機 A的工人數", "輔機 B的工人數"]);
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

  it("存主機那一格照舊送 parallel，不帶 machine", async () => {
    const save = vi.fn(async (_b: unknown) => ({ ok: true }) as EventResult);
    await render(one(), save);
    await type("主機的工人數", "5");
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

  it("範圍與錯誤訊息沿用工人數的", async () => {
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
    await type("主機的工人數", "5");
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
