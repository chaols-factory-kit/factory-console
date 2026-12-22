// @vitest-environment jsdom
import { MantineProvider } from "@mantine/core";
import { act } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Task } from "../../../shared/model.ts";
import type { RunEntry } from "../../../shared/run-log.ts";
import { cleanupTestRoots, createTestRoot } from "../../testRoots.ts";
import { KeptRuns } from "./KeptRuns.tsx";
import { RunRail } from "./RunRail.tsx";
import type { RunShare } from "./RunRail.tsx";
import { useState } from "react";

// 請求預算（specs/station-run-keep design 9）：這一塊不多發請求。上限寫死，多一次就紅。
const MAX_TOTAL_IN_60S = 3;

let urls: string[] = [];
let root: Root;
let host: HTMLElement;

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
beforeEach(() => {
  urls = [];
  const runs: RunEntry[] = Array.from({ length: 14 }, (_, i) => ({
    n: 14 - i,
    station: "實作",
    started_at: "2026-12-01T01:00:00Z",
    result: "success",
    log: "saved",
  }));
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      urls.push(url);
      const body = url.endsWith("/record")
        ? { status: "no-record", reason: "測試" }
        : { status: "ok", runs, more: false };
      return { ok: true, status: 200, json: async () => body };
    }),
  );
  host = document.createElement("div");
  document.body.append(host);
  root = createTestRoot(host);
});
afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

const task = { number: 9, line: { stations: [] }, place: { state: "waiting" } } as unknown as Task;

// 右欄讀清單、中欄用同一份，跟任務頁的接法一樣。
function Page(): React.ReactNode {
  const [share, setShare] = useState<RunShare | null>(null);
  return (
    <MantineProvider>
      <RunRail task={task} stations={[]} selectedStation="implement" onShare={setShare} />
      <KeptRuns key="9-implement" task={task} station="implement" share={share} />
    </MantineProvider>
  );
}

const count = (suffix: string): number => urls.filter((u) => u.endsWith(suffix)).length;
const lists = (): number => urls.filter((u) => /\/runs$/.test(u)).length;

describe("這一站跑過的輪：請求預算", () => {
  it("14 輪不展開：record 0 次、GET runs 恰 1 次；展開兩輪 record 恰 2 次；60 秒總請求不超過上限", async () => {
    vi.useFakeTimers();
    await act(async () => {
      root.render(<Page />);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(host.querySelectorAll(".kept-runs button.run-row")).toHaveLength(14);
    expect(count("/record")).toBe(0);
    expect(lists()).toBe(1);
    const rows = host.querySelectorAll<HTMLButtonElement>(".kept-runs button.run-row");
    for (const b of [rows[0]!, rows[1]!]) {
      await act(async () => {
        b.click();
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0);
      });
    }
    expect(count("/record")).toBe(2);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(urls.length).toBeLessThanOrEqual(MAX_TOTAL_IN_60S);
  });
});
