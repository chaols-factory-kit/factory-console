// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { Providers } from "../Providers.tsx";
import { LoosenDialog } from "./LoosenDialog.tsx";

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
  expect(cleanupTestRoots()).toBe(0);
  document.body.innerHTML = "";
});

const SPEC = "沒有人看過就開始實作。做錯方向要到證據才看得到，那時候已經實作完了";

async function render(released: { id: string; name: string }[], always = ["待補充", "外迴圈"]) {
  const onConfirm = vi.fn();
  const onCancel = vi.fn();
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(
      <Providers>
        <LoosenDialog released={released} alwaysStop={always} onConfirm={onConfirm} onCancel={onCancel} />
      </Providers>,
    );
  });
  return { onConfirm, onCancel };
}
const btn = (t: string): HTMLButtonElement =>
  [...document.querySelectorAll("button")].find((b) => b.textContent === t)!;

describe("LoosenDialog", () => {
  it("標題與 aria-label 寫「改成自動決定」，不寫「放掉」", async () => {
    await render([{ id: "review", name: "審查" }]);
    const d = document.querySelector('[role="alertdialog"]')!;
    expect(d.getAttribute("aria-label")).toContain("改成自動決定");
    expect(d.querySelector(".loosen-title")!.textContent).toContain("改成自動決定");
    expect(d.getAttribute("aria-label")).not.toContain("放掉");
    expect(d.querySelector(".loosen-title")!.textContent).not.toContain("放掉");
  });

  it("規格三格合成一條：格名用「、」接，代價只出現一次", async () => {
    await render([
      { id: "requirements", name: "規格：需求與畫面" },
      { id: "design", name: "規格：技術設計" },
      { id: "tasks", name: "規格：拆任務" },
    ]);
    const items = [...document.querySelectorAll("li")];
    expect(items).toHaveLength(1);
    expect(items[0]!.textContent).toContain("規格：需求與畫面、規格：技術設計、規格：拆任務");
    expect(document.body.textContent!.split(SPEC)).toHaveLength(2);
    expect(document.body.textContent).not.toContain("審查標出的風險");
  });

  it("規格與審查是兩條；沒被放掉的不出現", async () => {
    await render([
      { id: "requirements", name: "規格：需求與畫面" },
      { id: "review", name: "審查" },
    ]);
    expect(document.querySelectorAll("li")).toHaveLength(2);
    expect(document.body.textContent).not.toContain("上線站不回滾");
  });

  it("一格是一條", async () => {
    await render([{ id: "verify", name: "證據" }]);
    expect(document.querySelectorAll("li")).toHaveLength(1);
  });

  it("沒有 key 的兩格合成一條通用句", async () => {
    await render([
      { id: "x1", name: "甲" },
      { id: "x2", name: "乙" },
    ]);
    const items = [...document.querySelectorAll("li")];
    expect(items).toHaveLength(1);
    expect(items[0]!.textContent).toContain("甲、乙");
    expect(items[0]!.textContent).toContain("沒有人先看就往下走");
  });

  it("審查與證據各一句；沒有 key 的格退回通用一句", async () => {
    await render([
      { id: "review", name: "審查" },
      { id: "verify", name: "證據" },
      { id: "other", name: "別的" },
    ]);
    const t = [...document.querySelectorAll("li")].map((l) => l.textContent);
    expect(t[0]).toContain("審查標出的風險不會有人先看");
    expect(t[1]).toContain("上線站不回滾，壞了要你自己回滾");
    expect(t[2]).toContain("沒有人先看就往下走");
  });

  it("照樣停的項目取自 always_stop", async () => {
    await render([{ id: "review", name: "審查" }], ["甲項", "乙項"]);
    expect(document.querySelector(".loosen-always")?.textContent).toContain("甲項、乙項");
  });

  it("按「我了解」才呼叫送出", async () => {
    const { onConfirm, onCancel } = await render([{ id: "review", name: "審查" }]);
    expect(onConfirm).not.toHaveBeenCalled();
    await act(async () => btn("我了解").click());
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("取消與 Esc 不送出", async () => {
    const { onConfirm, onCancel } = await render([{ id: "review", name: "審查" }]);
    await act(async () => btn("取消").click());
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(onCancel).toHaveBeenCalledTimes(2);
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
