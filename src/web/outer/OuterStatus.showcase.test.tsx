// @vitest-environment jsdom
// 展示版不讀外迴圈的狀況，也不畫 icon。specs/outer-loop-entry 子任務 2.1。
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Console } from "../../shared/model.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { useOuterStatus, type OuterStatusStore } from "./OuterStatusContext.tsx";

vi.mock("../showcase/flag.ts", () => ({ SHOWCASE: true }));

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => {
  cleanupTestRoots();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const info: Console = { repo: "o/r", has_credential: true, source: "github", now: "2026-01-01T00:00:00Z", started_at: "2026-01-01T00:00:00Z" };
let store: OuterStatusStore;

function Probe(): ReactNode {
  store = useOuterStatus(info);
  return null;
}

describe("展示版", () => {
  it("不讀，永遠是 null", async () => {
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    const host = document.createElement("div");
    document.body.append(host);
    await act(async () => {
      createTestRoot(host).render(<Probe />);
    });
    await act(async () => store.refresh());
    expect(store.status).toBeNull();
    expect(f).not.toHaveBeenCalled();
  });
});
