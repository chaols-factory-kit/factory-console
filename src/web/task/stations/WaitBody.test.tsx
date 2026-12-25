// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { cleanupTestRoots, createTestRoot } from "../../testRoots.ts";
import { WaitBody } from "./WaitBody.tsx";
import type { WaitLine } from "./waitLine.ts";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => {
  expect(cleanupTestRoots()).toBe(0);
  document.body.innerHTML = "";
});

async function mount(line: WaitLine): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(<WaitBody line={line} />);
  });
  return host;
}

describe("WaitBody", () => {
  it("等待中：在等 #編號，編號是連結指到那一筆", async () => {
    const host = await mount({ title: "等待中", numbers: [2602], more: 0, text: null });
    expect(host.textContent).toBe("等待 #2602");
    const a = host.querySelector("a");
    expect(a?.getAttribute("href")).toBe("#/task/2602");
    expect(a?.textContent).toBe("#2602");
  });

  it("待派工有編號：在等子任務，多筆用頓號", async () => {
    const host = await mount({ title: "待派工", numbers: [2646, 2647], more: 0, text: null });
    expect(host.textContent).toBe("等待子任務 #2646、#2647");
    expect([...host.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual(["#/task/2646", "#/task/2647"]);
  });

  it("more=2 寫「另 2 筆」", async () => {
    const host = await mount({ title: "等待中", numbers: [1, 2, 3], more: 2, text: null });
    expect(host.textContent).toContain("另 2 筆");
  });

  it("沒有編號有短句：寫短句，沒有連結", async () => {
    const host = await mount({ title: "待派工", numbers: [], more: 0, text: "等工人空出來" });
    expect(host.textContent).toBe("等工人空出來");
    expect(host.querySelector("a")).toBeNull();
  });

  it("兩者都沒有：不畫任何東西", async () => {
    const host = await mount({ title: "待派工", numbers: [], more: 0, text: null });
    expect(host.innerHTML).toBe("");
  });
});
