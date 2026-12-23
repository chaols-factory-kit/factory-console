// @vitest-environment jsdom
import { MantineProvider } from "@mantine/core";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SendRows } from "./SendRows.tsx";
import type { SendEntry } from "./SendFeed.tsx";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const fail = (task: number | null): SendEntry => ({
  id: 1,
  task,
  actionKey: `${task ?? "-"}:merge:7`,
  label: "合併",
  status: "fail",
  reason: "壞了",
  at: 1,
});

let root: Root | null = null;
let host: HTMLElement;

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
  }));
});

function show(rows: SendEntry[]): void {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() =>
    root?.render(
      <MantineProvider>
        <SendRows rows={rows} onDismiss={() => {}} />
      </MantineProvider>,
    ),
  );
}

afterEach(() => {
  if (root) act(() => root?.unmount());
  root = null;
  window.location.hash = "";
  document.body.innerHTML = "";
});

describe("失敗列的連結", () => {
  it("有任務編號：「回到 #N 再按一次」指到帶 focus 的任務頁", () => {
    show([fail(2598)]);
    const a = host.querySelector("a") as HTMLAnchorElement;
    expect(a.textContent).toBe("回到 #2598 再按一次");
    expect(a.getAttribute("href")).toBe("#/task/2598?focus=2598%3Amerge%3A7");
  });
  it("在手機的路由上，連到手機的任務頁", () => {
    window.location.hash = "#/m/home";
    show([fail(2598)]);
    expect((host.querySelector("a") as HTMLAnchorElement).getAttribute("href")).toBe("#/m/task/2598?focus=2598%3Amerge%3A7");
  });
  it("沒有任務編號的動作不畫連結", () => {
    show([fail(null)]);
    expect(host.querySelector("a")).toBeNull();
    expect(host.textContent).toContain("壞了");
  });
});
