// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Task } from "../../../shared/model.ts";
import { clearSentDecisions } from "../../actions/sentDecision.ts";
import { WithFeed } from "../../feedback/WithFeed.tsx";
import { Providers } from "../../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../../testRoots.ts";
import { RerunButton } from "./RerunButton.tsx";

const task = { number: 7, status_labels: ["fac-ready"] } as unknown as Task;

beforeAll(() => {
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false })) as typeof window.matchMedia;
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  globalThis.ResizeObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
});

afterEach(() => {
  // 已送出的決定與按鈕鎖是模組層級的：上一條送出的不帶到下一條。
  clearSentDecisions();
  vi.unstubAllGlobals();
  cleanupTestRoots();
  document.body.innerHTML = "";
});

async function mount(node: ReactNode): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(
      <Providers>
        <WithFeed>{node}</WithFeed>
      </Providers>,
    );
  });
  return host;
}

const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe("RerunButton", () => {
  it("一顆按鈕，寫重新派工，說明裡有站名", async () => {
    const host = await mount(<RerunButton task={task} station="審查" />);
    const buttons = host.querySelectorAll("button");
    expect(buttons.length).toBe(1);
    expect(buttons[0]!.textContent).toContain("重新派工");
    expect(host.querySelector("[data-part=rerun-note] .station-name")!.textContent).toContain("審查");
  });

  it("按下去打 rerun 路由一次，帶 seen", async () => {
    const f = vi.fn(async () => reply({ ok: true }));
    vi.stubGlobal("fetch", f);
    const host = await mount(<RerunButton task={task} station="實作" />);
    await act(async () => {
      host.querySelector("button")!.click();
    });
    const calls = f.mock.calls as unknown as [string, RequestInit][];
    const reruns = calls.filter(([u]) => u.startsWith("/api/tasks/7/rerun"));
    expect(reruns.length).toBe(1);
    expect(JSON.parse(String(reruns[0]![1].body))).toEqual({ seen: ["fac-ready"] });
  });

  it("已重新派工（讀到標籤）：按鈕停用寫「已重新派工」，說明改寫「已送出，等派工接走」", async () => {
    const f = vi.fn(async () => reply({ ok: true }));
    vi.stubGlobal("fetch", f);
    for (const station of ["實作", ""]) {
      const host = await mount(<RerunButton task={{ ...task, rerun_queued: true }} station={station} />);
      const b = host.querySelector("button")!;
      expect(b.disabled).toBe(true);
      expect(b.textContent!.trim()).toBe("已重新派工");
      expect(host.querySelector("[data-part=rerun-note]")!.textContent).toBe("已送出，等派工接走");
      await act(async () => {
        b.click();
      });
      document.body.innerHTML = "";
    }
    expect(f).not.toHaveBeenCalled();
  });

  it("送出中停用", async () => {
    let release: (r: Response) => void = () => {};
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>((res) => (release = res))));
    const host = await mount(<RerunButton task={task} station="實作" />);
    await act(async () => {
      host.querySelector("button")!.click();
    });
    expect(host.querySelector("button")!.disabled).toBe(true);
    await act(async () => {
      release(reply({ ok: true }));
    });
  });

  it("失敗與沒有憑證：按鈕下面寫路由回的原因", async () => {
    for (const reason of ["沒有憑證，按鈕不會送出", "送出失敗：GitHub 回 HTTP 502"]) {
      vi.stubGlobal("fetch", vi.fn(async () => reply({ ok: false, error: reason })));
      const host = await mount(<RerunButton task={task} station="實作" />);
      expect(host.querySelector("[data-part=rerun-error]")).toBeNull();
      await act(async () => {
        host.querySelector("button")!.click();
      });
      expect(host.querySelector("[data-part=rerun-error]")!.textContent).toBe(reason);
      expect(host.querySelector("button")!.disabled).toBe(false);
      document.body.innerHTML = "";
    }
  });
});
