// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { useFollow, type Follow, type FollowInput } from "./useFollow.ts";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  window.location.hash = "";
  vi.restoreAllMocks();
});

const base: FollowInput = {
  number: 7,
  station: null,
  run: undefined,
  current: "implement",
  filled: false,
  settled: true,
  closed: false,
  requestedOk: true,
};

// 沒有 renderHook：用一個元件把回傳值抓出來。
function setup(): { render: (input: FollowInput) => Promise<void>; out: () => Follow } {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  let last: Follow | null = null;
  function Probe({ input }: { input: FollowInput }): ReactNode {
    last = useFollow(input);
    return null;
  }
  return {
    render: async (input) => {
      await act(async () => {
        root.render(<Probe input={input} />);
      });
    },
    out: () => last!,
  };
}

describe("useFollow", () => {
  it("有 history 時 following 為 false，沒有時照舊", async () => {
    const { render, out } = setup();
    await render({ ...base, history: true });
    expect(out().following).toBe(false);
    await render(base);
    expect(out().following).toBe(true);
  });

  it("網址帶位置時 following 為 false", async () => {
    const { render, out } = setup();
    await render({ ...base, at: { key: "20261204-090000-fac-verify", pos: { kind: "total" } } });
    expect(out()).toMatchObject({ following: false, mode: "paused" });
  });

  it("跟隨中沒字：shown 跟上 current，mode 是 on", async () => {
    const { render, out } = setup();
    await render(base);
    expect(out()).toMatchObject({ following: true, shown: "implement", mode: "on", newsStation: null });
    await render({ ...base, current: "review" });
    expect(out()).toMatchObject({ shown: "review", mode: "on" });
  });

  it("跟隨中有字且站換了：凍住，mode 是 news", async () => {
    const { render, out } = setup();
    await render(base);
    await render({ ...base, filled: true, current: "review" });
    expect(out()).toMatchObject({ shown: "implement", mode: "news", newsStation: "review" });
  });

  it("字清掉後跟上", async () => {
    const { render, out } = setup();
    await render(base);
    await render({ ...base, filled: true, current: "review" });
    await render({ ...base, filled: false, current: "review" });
    expect(out()).toMatchObject({ shown: "review", mode: "on" });
  });

  it("有字時按 follow()：馬上換，網址不帶站", async () => {
    const { render, out } = setup();
    await render(base);
    await render({ ...base, filled: true, current: "review" });
    await act(async () => out().follow());
    await render({ ...base, filled: true, current: "review" });
    expect(out()).toMatchObject({ shown: "review", mode: "on" });
    expect(window.location.hash).toBe("#/task/7");
  });

  it("暫停沒換：paused", async () => {
    const { render, out } = setup();
    await render({ ...base, station: "spec", requestedOk: true });
    expect(out()).toMatchObject({ following: false, mode: "paused", newsStation: null });
  });

  it("暫停且站換了：news", async () => {
    const { render, out } = setup();
    await render({ ...base, station: "spec" });
    await render({ ...base, station: "spec", current: "review" });
    expect(out()).toMatchObject({ mode: "news", newsStation: "review" });
  });

  it("pause(key)：網址換成帶站，並記下基準", async () => {
    const { render, out } = setup();
    await render(base);
    await act(async () => out().pause("spec"));
    expect(window.location.hash).toBe("#/task/7/spec");
    await render({ ...base, station: "spec" });
    expect(out().mode).toBe("paused");
    await render({ ...base, station: "spec", current: "verify" });
    expect(out()).toMatchObject({ mode: "news", newsStation: "verify" });
  });

  it("follow()：網址換成不帶站，兩者都是 replace，不新增歷史", async () => {
    const { render, out } = setup();
    await render({ ...base, station: "spec" });
    const length = window.history.length;
    await act(async () => out().follow());
    expect(window.location.hash).toBe("#/task/7");
    await act(async () => out().pause("review"));
    expect(window.location.hash).toBe("#/task/7/review");
    expect(window.history.length).toBe(length);
  });

  it("任務已關掉：none", async () => {
    const { render, out } = setup();
    await render({ ...base, closed: true });
    expect(out().mode).toBe("none");
    await render({ ...base, closed: true, station: "spec" });
    expect(out().mode).toBe("none");
  });

  it("網址有 run 段：暫停", async () => {
    const { render, out } = setup();
    await render({ ...base, run: 3 });
    expect(out()).toMatchObject({ following: false, mode: "paused" });
    await render({ ...base, run: "latest", current: "review" });
    expect(out()).toMatchObject({ following: false, mode: "news" });
  });

  it("anchor 在 settled 之後才第一次記下", async () => {
    const { render, out } = setup();
    await render({ ...base, station: "spec", settled: false });
    // 還沒讀完，current 還會變：不算新進度。
    await render({ ...base, station: "spec", settled: false, current: "review" });
    expect(out().mode).toBe("paused");
    await render({ ...base, station: "spec", settled: true, current: "review" });
    expect(out().mode).toBe("paused");
    await render({ ...base, station: "spec", settled: true, current: "verify" });
    expect(out().mode).toBe("news");
  });

  it("網址帶了走不到的站：settled 之後補成不帶站，之前不補", async () => {
    window.location.hash = "#/task/7/ship";
    const { render } = setup();
    await render({ ...base, station: "ship", requestedOk: false, settled: false });
    expect(window.location.hash).toBe("#/task/7/ship");
    await render({ ...base, station: "ship", requestedOk: false, settled: true });
    expect(window.location.hash).toBe("#/task/7");
  });

  it("帶 run 段時不補網址", async () => {
    window.location.hash = "#/task/7/run";
    const { render } = setup();
    await render({ ...base, run: "latest", requestedOk: false });
    expect(window.location.hash).toBe("#/task/7/run");
  });
});
