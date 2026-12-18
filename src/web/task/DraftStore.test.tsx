// @vitest-environment jsdom
import { act, useState, type ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { DraftProvider, useDraft, useDraftFilled } from "./DraftStore.tsx";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

function Field({ name }: { name: string }): ReactNode {
  const [v, set] = useDraft(name);
  return <input aria-label={name} value={v} onChange={(e) => set(e.currentTarget.value)} />;
}

function Switcher({ provider }: { provider: boolean }): ReactNode {
  const [shown, setShown] = useState(true);
  const body = (
    <>
      <button type="button" onClick={() => setShown((s) => !s)}>切換</button>
      {shown ? <Field name="評論" /> : null}
    </>
  );
  return provider ? <DraftProvider>{body}</DraftProvider> : body;
}

async function mount(node: ReactNode): Promise<{ host: HTMLElement; root: ReturnType<typeof createTestRoot> }> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(node);
  });
  return { host, root };
}

async function type(el: HTMLInputElement, text: string): Promise<void> {
  await act(async () => {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    set.call(el, text);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
const input = (host: HTMLElement): HTMLInputElement | null => host.querySelector("input");
async function toggle(host: HTMLElement): Promise<void> {
  await act(async () => {
    host.querySelector("button")!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
}

describe("DraftStore", () => {
  it("有 provider：欄位卸載再掛載，字還在", async () => {
    const { host } = await mount(<Switcher provider />);
    await type(input(host)!, "打到一半");
    // 受控欄位：打字之後畫面上就是這個字，不是等到別的東西重畫才出現。
    expect(input(host)!.value).toBe("打到一半");
    await toggle(host);
    expect(input(host)).toBeNull();
    await toggle(host);
    expect(input(host)!.value).toBe("打到一半");
  });

  it("沒有 provider：退回 useState，卸載就清掉", async () => {
    const { host } = await mount(<Switcher provider={false} />);
    await type(input(host)!, "打到一半");
    expect(input(host)!.value).toBe("打到一半");
    await toggle(host);
    await toggle(host);
    expect(input(host)!.value).toBe("");
  });

  it("不同 key 互不干擾；provider 重掛就清空", async () => {
    const { host, root } = await mount(
      <DraftProvider key="1">
        <Field name="a" />
        <Field name="b" />
      </DraftProvider>,
    );
    const [a, b] = [...host.querySelectorAll("input")];
    await type(a!, "甲");
    expect(b!.value).toBe("");
    await act(async () => {
      root.render(
        <DraftProvider key="2">
          <Field name="a" />
        </DraftProvider>,
      );
    });
    expect(input(host)!.value).toBe("");
  });

  it("filled：沒有字、只有空白是 false，有字是 true，清空又變 false", async () => {
    function Probe(): ReactNode {
      return <output>{String(useDraftFilled())}</output>;
    }
    const { host } = await mount(
      <DraftProvider>
        <Field name="a" />
        <Field name="b" />
        <Probe />
      </DraftProvider>,
    );
    const out = (): string => host.querySelector("output")!.textContent ?? "";
    const [a, b] = [...host.querySelectorAll("input")];
    expect(out()).toBe("false");
    await type(a!, "   ");
    expect(out()).toBe("false");
    await type(b!, "字");
    expect(out()).toBe("true");
    await type(b!, "");
    expect(out()).toBe("false");
  });

  it("filled：沒有 provider 不報錯，回 false", async () => {
    function Probe(): ReactNode {
      return <output>{String(useDraftFilled())}</output>;
    }
    const { host } = await mount(<Probe />);
    expect(host.querySelector("output")!.textContent).toBe("false");
  });

  it("不寫 localStorage", async () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    const { host } = await mount(<Switcher provider />);
    await type(input(host)!, "字");
    expect(setItem).not.toHaveBeenCalled();
    expect(localStorage.length).toBe(0);
  });
});
