// @vitest-environment jsdom
// ReturnBar 的基本狀態。逐條版面測試在子任務 6。
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { draftKey, resetStoreForTest, type StoredText, writeDraft } from "../article-annotate/store.ts";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { ReturnBar } from "./ReturnBar.tsx";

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
beforeEach(() => {
  localStorage.clear();
  resetStoreForTest();
});
afterEach(() => {
  cleanupTestRoots();
  document.body.innerHTML = "";
});

const scope = { task: 7, station: "verify" };
const mark = (id: string): StoredText => ({
  kind: "text",
  id,
  doc: "a",
  quote: "第一點",
  selected: null,
  lines: [2, 2],
  place: "文章開頭",
  nth: 1,
  note: "不同意",
});

function mount(onSubmit = vi.fn(async () => ({ ok: true }) as never)): void {
  const host = document.createElement("div");
  document.body.append(host);
  act(() =>
    createTestRoot(host).render(
      <Providers>
        <ReturnBar primary={<button type="button">合併 PR #9</button>} scope={scope} docs={["a"]} hint="送出後回到實作站，工人照這段話改。" onSubmit={onSubmit} returnLabel="已退回" />
      </Providers>,
    ),
  );
}
const buttons = (): string[] => [...document.querySelectorAll("button")].map((b) => b.textContent ?? "");
const press = (label: string): void => {
  const b = [...document.querySelectorAll("button")].find((x) => x.textContent?.includes(label));
  act(() => b!.click());
};

describe("ReturnBar", () => {
  it("平常：兩顆，沒有原因欄，貼底與線在 DOM 上", () => {
    mount();
    expect(buttons()).toEqual(["合併 PR #9", "退回"]);
    expect(document.querySelector("textarea")).toBeNull();
    const bar = document.querySelector('[data-block="return-bar"]')!;
    expect(bar.getAttribute("data-sticky")).toBe("bottom");
    expect(bar.getAttribute("data-rule")).toBe("1px");
  });

  it("按退回：有原因欄、沒有主要按鈕、沒字時送出停用，取消回平常", () => {
    mount();
    press("退回");
    expect(document.querySelector("textarea")).not.toBeNull();
    expect(buttons()).toEqual(["送出退回", "取消"]);
    expect((document.querySelectorAll("button")[0] as HTMLButtonElement).disabled).toBe(true);
    press("取消");
    expect(buttons()).toEqual(["合併 PR #9", "退回"]);
  });

  it("加標註自動切過來：送出帶 N、清空標註、沒有取消；清空後回平常，復原帶回", () => {
    mount();
    act(() => writeDraft(draftKey(scope, "a"), [mark("1"), mark("2")]));
    expect(buttons()).toEqual(["送出退回（帶 2 個標註）", "清空標註"]);
    press("清空標註");
    expect(buttons()).toEqual(["合併 PR #9", "退回", "復原"]);
    expect(document.body.textContent).toContain("已清空 2 個標註");
    press("復原");
    expect(buttons()).toEqual(["送出退回（帶 2 個標註）", "清空標註"]);
  });

  it("樣式：貼底、不透明底色、上面 1px 的線（改壞任一條就紅）", () => {
    const css = readFileSync(resolve(process.cwd(), "src/web/task/ReturnBar.module.css"), "utf8");
    const bar = /\.bar\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(bar).toMatch(/position:\s*sticky/);
    expect(bar).toMatch(/bottom:\s*0/);
    expect(bar).toMatch(/background:\s*var\(--mantine-color-body\)/);
    expect(bar).toMatch(/border-top:\s*1px\s+solid/);
  });

  it("送出失敗：原因欄不收，失敗原因 role=alert", async () => {
    mount(vi.fn(async () => ({ ok: false, error: "連不到" }) as never));
    act(() => writeDraft(draftKey(scope, "a"), [mark("1")]));
    await act(async () => {
      press("送出退回");
    });
    expect(document.querySelector("textarea")).not.toBeNull();
    expect(document.querySelector('[role="alert"]')?.textContent).toContain("連不到");
    expect((document.querySelectorAll("button")[0] as HTMLButtonElement).disabled).toBe(false);
  });
});
