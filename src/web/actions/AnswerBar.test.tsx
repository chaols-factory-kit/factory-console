// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { TestShell } from "../testing.tsx";
import { AnswerBar } from "./AnswerBar.tsx";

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

let root: Root | null = null;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

function Harness({ hasOptions, initial }: { hasOptions: boolean; initial: string }) {
  const [note, setNote] = useState(initial);
  return (
    <TestShell>
      <AnswerBar
        hasOptions={hasOptions}
        note={note}
        onNote={setNote}
        submit={{ label: "送出回答", disabled: false, onClick: () => {} }}
        hints={null}
      />
    </TestShell>
  );
}

async function mount(hasOptions: boolean, initial = ""): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root?.render(<Harness hasOptions={hasOptions} initial={initial} />));
  return host;
}

const link = (host: HTMLElement): HTMLButtonElement | undefined =>
  [...host.querySelectorAll("button")].find((b) => b.textContent === "補充說明");
const box = (host: HTMLElement): HTMLTextAreaElement | null => host.querySelector("textarea");

describe("AnswerBar", () => {
  it("有選項沒字：只有連結，沒有輸入框", async () => {
    const host = await mount(true);
    expect(link(host)).toBeDefined();
    expect(box(host)).toBeNull();
  });

  it("點連結：輸入框出現、有 focus、連結消失，placeholder 是補充說明", async () => {
    const host = await mount(true);
    await act(async () => link(host)?.click());
    const ta = box(host);
    expect(ta).not.toBeNull();
    expect(document.activeElement).toBe(ta);
    expect(ta?.getAttribute("placeholder")).toBe("補充說明");
    expect(link(host)).toBeUndefined();
    expect(host.querySelector("label")).toBeNull();
  });

  it("一開始有字就展開", async () => {
    const host = await mount(true, "先寫了");
    expect(box(host)?.value).toBe("先寫了");
    expect(link(host)).toBeUndefined();
  });

  it("展開後清空仍展開", async () => {
    const host = await mount(true, "字");
    const ta = box(host);
    expect(ta).not.toBeNull();
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
      set?.call(ta, "");
      ta?.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(box(host)?.value).toBe("");
    expect(link(host)).toBeUndefined();
  });

  it("沒有選項：輸入框直接在、沒有連結、placeholder 是回答", async () => {
    const host = await mount(false);
    expect(box(host)?.getAttribute("placeholder")).toBe("回答");
    expect(link(host)).toBeUndefined();
  });

  it("送出鈕在輸入框後面（輸入框在送出鈕上面）", async () => {
    const host = await mount(false);
    const submit = [...host.querySelectorAll("button")].find((b) => b.textContent === "送出回答");
    const ta = box(host);
    expect(ta && submit && ta.compareDocumentPosition(submit) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe("底部列的樣式", () => {
  const ROOT = resolve(import.meta.dirname, "..", "..", "..");
  it("電腦：sticky 且 bottom: 0", () => {
    const css = readFileSync(join(ROOT, "src/web/styles.css"), "utf8");
    expect(css).toMatch(/\.answer-bar\s*\{[^}]*position:\s*sticky;[^}]*bottom:\s*0/);
  });
  it("手機：fixed 且 bottom 含 56px 與安全區", () => {
    const css = readFileSync(join(ROOT, "src/web/mobile/mobile.css"), "utf8");
    expect(css).toMatch(/\.m-shell \.answer-bar\s*\{[^}]*position:\s*fixed/);
    expect(css).toMatch(/\.m-shell \.answer-bar\s*\{[^}]*bottom:[^;]*56px[^;]*env\(safe-area-inset-bottom\)/);
    expect(css).toMatch(/\.m-shell \.answer-bar\s*\{[^}]*max-height:\s*50vh/);
  });
});
