// @vitest-environment jsdom
import { MantineProvider } from "@mantine/core";
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import type { HistoryRef } from "../../../shared/history.ts";
import { cleanupTestRoots, createTestRoot } from "../../testRoots.ts";
import { sedCommand, Source } from "./Source.tsx";

beforeAll(() => {
  window.matchMedia = ((query: string) => ({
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

async function mount(source: HistoryRef, runsDir?: string): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(
      <MantineProvider>
        <Source source={source} runsDir={runsDir} />
      </MantineProvider>,
    );
  });
  return host;
}

describe("sedCommand", () => {
  it("只拼 sed", () => {
    expect(sedCommand([25, 27], "/a/b.jsonl")).toBe("sed -n '25p;27p' /a/b.jsonl");
  });
  it("行號含非數字就不拼", () => {
    expect(sedCommand([25, "27;rm -rf /" as unknown as number], "/a/b.jsonl")).toBeNull();
    expect(sedCommand([1.5], "/a")).toBeNull();
    expect(sedCommand([0], "/a")).toBeNull();
    expect(sedCommand([], "/a")).toBeNull();
  });
  it("路徑有空白加單引號", () => {
    expect(sedCommand([1], "/a b/c.jsonl")).toBe("sed -n '1p' '/a b/c.jsonl'");
  });
});

describe("出處", () => {
  it("不是 http 的 href 不畫成連結", async () => {
    const host = await mount({ kind: "github", href: "javascript:alert(1)" });
    expect(host.querySelector("a")).toBeNull();
  });
  it("local 畫本機紀錄、第 N 行與只有 sed 的複製", async () => {
    const host = await mount({ kind: "local", file: "r.jsonl", lines: [25, 27] }, "/home/x/.factory/runs");
    const copy = host.querySelector<HTMLElement>("[data-source-copy]")!;
    expect(copy.getAttribute("data-source-copy")).toBe("sed -n '25p;27p' /home/x/.factory/runs/r.jsonl");
    expect(host.textContent).toContain("本機紀錄");
    expect(host.textContent).toContain("第 25、27 行");
  });
  it("local 行號含非數字時沒有複製鈕", async () => {
    const host = await mount({ kind: "local", file: "r.jsonl", lines: [25, "x" as unknown as number] }, "/d");
    expect(host.querySelector("[data-source-copy]")).toBeNull();
  });
  it("沒有 runsDir：只寫標籤與行號，不寫沒有紀錄那一句", async () => {
    const host = await mount({ kind: "local", file: "r.jsonl", lines: [1] });
    expect(host.querySelector('[data-source-kind="local"]')!.textContent).toBe("本機紀錄第 1 行");
    expect(host.querySelector("[data-source-copy]")).toBeNull();
  });
  it("沒有出處就什麼都不畫", async () => {
    const host = await mount({ kind: "none" });
    expect(host.querySelector("[data-source-kind]")).toBeNull();
    expect(host.textContent).not.toContain("無出處");
  });
});
