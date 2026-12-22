// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { cleanupTestRoots, createTestRoot } from "../../testRoots.ts";
import { useOpenState, type OpenState } from "./useOpenState.ts";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => {
  expect(cleanupTestRoots()).toBe(0);
  document.body.innerHTML = "";
});

function setup(): { state: () => OpenState; render: (last: string | null) => Promise<void> } {
  let current: OpenState | null = null;
  function Probe({ last }: { last: string | null }): ReactNode {
    current = useOpenState(last);
    return null;
  }
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  return {
    state: () => current as OpenState,
    render: async (last) => {
      await act(async () => {
        root.render(<Probe last={last} />);
      });
    },
  };
}

describe("useOpenState", () => {
  it("預設只有最後一步展開", async () => {
    const s = setup();
    await s.render("1-pr");
    expect(s.state().isOpen("1-pr")).toBe(true);
    expect(s.state().isOpen("1-run")).toBe(false);
  });

  it("沒有最後一步時全部收合", async () => {
    const s = setup();
    await s.render(null);
    expect(s.state().isOpen("1-pr")).toBe(false);
  });

  it("toggle 只切換那一步", async () => {
    const s = setup();
    await s.render("1-pr");
    await act(async () => s.state().toggle("1-run"));
    expect(s.state().isOpen("1-run")).toBe(true);
    expect(s.state().isOpen("1-pr")).toBe(true);
    await act(async () => s.state().toggle("1-pr"));
    expect(s.state().isOpen("1-pr")).toBe(false);
    expect(s.state().isOpen("1-run")).toBe(true);
  });

  it("最後一步的 key 變了，展開新的；沒點過的舊最後一步收合", async () => {
    const s = setup();
    await s.render("1-run");
    await s.render("1-ask");
    expect(s.state().isOpen("1-ask")).toBe(true);
    expect(s.state().isOpen("1-run")).toBe(false);
  });

  it("廠主自己點開的不因最後一步改變而收合", async () => {
    const s = setup();
    await s.render("1-run");
    await act(async () => s.state().toggle("1-queue"));
    await s.render("1-ask");
    expect(s.state().isOpen("1-queue")).toBe(true);
    expect(s.state().isOpen("1-ask")).toBe(true);
  });

  it("廠主自己收起來的，最後一步不變就一直收著", async () => {
    const s = setup();
    await s.render("1-run");
    await act(async () => s.state().toggle("1-run"));
    await s.render("1-run");
    expect(s.state().isOpen("1-run")).toBe(false);
  });

  it("廠主收起來的舊最後一步，之後再點是展開", async () => {
    const s = setup();
    await s.render("1-run");
    await act(async () => s.state().toggle("1-run"));
    await s.render("1-ask");
    expect(s.state().isOpen("1-run")).toBe(false);
    await act(async () => s.state().toggle("1-run"));
    expect(s.state().isOpen("1-run")).toBe(true);
  });
});
