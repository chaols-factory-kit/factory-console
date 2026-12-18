// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { LoadingScreen } from "./LoadingScreen.tsx";
import { initialLoad } from "./useLoad.ts";

vi.mock("./Tip.tsx", () => ({ Tip: () => <div className="tip">名詞說明</div> }));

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
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
});

async function show(noTip?: boolean): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(
      <Providers forceColorScheme="light">
        <LoadingScreen state={initialLoad(0, ["gates", "factory"])} compact noTip={noTip} />
      </Providers>,
    );
  });
  return host;
}

describe("LoadingScreen noTip", () => {
  it("給 noTip：沒有名詞說明，進度條與詳細還在", async () => {
    const host = await show(true);
    expect(host.querySelector(".tip")).toBeNull();
    expect(host.querySelector(".progress")).not.toBeNull();
    expect(host.querySelector("button[aria-expanded]")).not.toBeNull();
  });
  it("不給 noTip：照舊有名詞說明", async () => {
    const host = await show();
    expect(host.querySelector(".tip")).not.toBeNull();
  });
});
