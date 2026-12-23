// @vitest-environment jsdom
import { MantineProvider } from "@mantine/core";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ActionButton, type ActionButtonState } from "./ActionButton.tsx";

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
  }));
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

function render(state: ActionButtonState, onClick?: () => void): HTMLButtonElement {
  act(() => {
    root.render(
      <MantineProvider>
        <ActionButton state={state} label="核准" doneLabel="已核准" onClick={onClick} />
      </MantineProvider>,
    );
  });
  return host.querySelector("button") as HTMLButtonElement;
}

describe("ActionButton 四個 state", () => {
  it("idle：標籤、可按", () => {
    const b = render("idle");
    expect(b.textContent).toBe("核准");
    expect(b.disabled).toBe(false);
  });

  it("sent：✓ 已送出，不可按，沒有送出中也沒有轉圈", () => {
    const b = render("sent");
    expect(b.textContent).toBe(" 已送出");
    expect(b.querySelector("svg")).not.toBeNull();
    expect(b.disabled).toBe(true);
    expect(b.textContent).not.toContain("送出中");
    expect(host.querySelector("[data-loading], .mantine-Loader-root")).toBeNull();
  });

  it("ok：才有結果字樣，不可按", () => {
    const b = render("ok");
    expect(b.textContent).toBe(" 已核准");
    expect(b.querySelector("svg")).not.toBeNull();
    expect(b.disabled).toBe(true);
  });

  it("locked：原標籤，不可按", () => {
    const b = render("locked");
    expect(b.textContent).toBe("核准");
    expect(b.disabled).toBe(true);
  });

  it("帶 actionKey 就有 data-action-key，不帶就沒有", () => {
    expect(render("idle").hasAttribute("data-action-key")).toBe(false);
    act(() => {
      root.render(
        <MantineProvider>
          <ActionButton label="核准" actionKey="2598:approve-requirements" />
        </MantineProvider>,
      );
    });
    expect((host.querySelector("button") as HTMLButtonElement).getAttribute("data-action-key")).toBe("2598:approve-requirements");
  });

  it("只有 idle 的點擊會呼叫 onClick", () => {
    const onClick = vi.fn();
    const idle = render("idle", onClick);
    act(() => idle.click());
    expect(onClick).toHaveBeenCalledTimes(1);
    const sent = render("sent", onClick);
    act(() => sent.click());
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
