// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanupTestRoots, createTestRoot } from "../../testRoots.ts";
import { newSpecVersionsCache, type SpecVersionsState, useSpecVersions } from "./useSpecVersions.ts";

let urls: string[] = [];
const okBody = { versions: [{ at: "2026-12-01T00:00:00Z", sha: "a", content: "第 1 版" }] };
let reply: () => Promise<unknown> = async () => ({ ok: true, status: 200, json: async () => okBody });

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
beforeEach(() => {
  vi.useFakeTimers();
  urls = [];
  reply = async () => ({ ok: true, status: 200, json: async () => okBody });
  vi.stubGlobal("fetch", vi.fn(async (url: string) => (urls.push(url), reply())));
});
afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

let latest: SpecVersionsState = { phase: "idle" };
function Probe({ feature, file, enabled }: { feature: string; file: string; enabled: boolean }): ReactNode {
  latest = useSpecVersions(feature, file, enabled);
  return null;
}
function mount(feature: string, file: string, enabled: boolean) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  const render = async (f: string, fl: string, en: boolean) => {
    await act(async () => {
      root.render(<Probe feature={f} file={fl} enabled={en} />);
    });
  };
  return { render, root, ready: render(feature, file, enabled) };
}

describe("useSpecVersions", () => {
  it("enabled 是 false：過再久也打 0 次請求", async () => {
    await mount("f", "design.md", false).ready;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10 * 60_000);
    });
    expect(urls).toHaveLength(0);
    expect(latest.phase).toBe("idle");
  });

  it("展開後讀一次，之後收合再展開、過再久都不再讀", async () => {
    const m = mount("f", "design.md", false);
    await m.ready;
    await m.render("f", "design.md", true);
    expect(urls).toEqual(["/api/specs/f/versions/design.md"]);
    expect(latest.phase).toBe("loaded");
    await m.render("f", "design.md", false);
    await m.render("f", "design.md", true);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10 * 60_000);
    });
    expect(urls).toHaveLength(1);
  });

  it("換一份檔案各讀一次", async () => {
    const m = mount("f", "design.md", true);
    await m.ready;
    await m.render("f", "tasks.md", true);
    await m.render("f", "design.md", true);
    expect(urls).toEqual(["/api/specs/f/versions/design.md", "/api/specs/f/versions/tasks.md"]);
  });

  it("請求預算：快取由外面持有時，卸載再掛回來（切站再切回）立刻是 loaded，不再打請求，上限 1 次", async () => {
    const cache = newSpecVersionsCache();
    const CachedProbe = ({ show }: { show: boolean }): ReactNode => {
      latest = useSpecVersions("f", "spec.json", show, cache);
      return null;
    };
    const host = document.createElement("div");
    document.body.append(host);
    const root = createTestRoot(host);
    await act(async () => root.render(<CachedProbe show />));
    expect(latest.phase).toBe("loaded");
    await act(async () => root.render(<div />));
    latest = { phase: "idle" };
    await act(async () => root.render(<CachedProbe show />));
    expect(latest.phase).toBe("loaded");
    expect(urls).toHaveLength(1);
  });

  it("沒給快取時各元件各自讀：換一個快取就重讀", async () => {
    const a = newSpecVersionsCache();
    const b = newSpecVersionsCache();
    const P = ({ c }: { c: ReturnType<typeof newSpecVersionsCache> }): ReactNode => {
      latest = useSpecVersions("f", "spec.json", true, c);
      return null;
    };
    const host = document.createElement("div");
    document.body.append(host);
    const root = createTestRoot(host);
    await act(async () => root.render(<P c={a} />));
    await act(async () => root.render(<P c={b} />));
    expect(urls).toHaveLength(2);
  });

  it("server 回空清單與原因：phase 是 unavailable，帶原因", async () => {
    reply = async () => ({ ok: true, status: 200, json: async () => ({ versions: [], reason: "找不到" }) });
    await mount("f", "design.md", true).ready;
    expect(latest).toEqual({ phase: "unavailable", reason: "找不到" });
  });

  it("網路錯與 HTTP 錯也是 unavailable，不丟例外", async () => {
    reply = async () => {
      throw new Error("斷線");
    };
    await mount("f", "design.md", true).ready;
    expect(latest).toEqual({ phase: "unavailable", reason: "斷線" });
  });

  describe("版本換了就重讀（rev 是 spec.json 的 sha）", () => {
    const body = (content: string) => ({ ok: true, status: 200, json: async () => ({ versions: [{ at: "2026-12-01T00:00:00Z", sha: content, content }] }) });
    const content = (): string | null => (latest.phase === "loaded" ? (latest.versions[0]?.content ?? null) : null);
    // 每一個請求停著，測試自己決定回哪一個。
    let pending: ((content: string) => Promise<void>)[] = [];
    const hold = (): void => {
      pending = [];
      reply = () =>
        new Promise((r) =>
          pending.push(async (c) => {
            await act(async () => r(body(c)));
          }),
        );
    };
    async function mountRev() {
      const cache = newSpecVersionsCache();
      const P = ({ rev }: { rev: string }): ReactNode => {
        latest = useSpecVersions("f", "spec.json", true, cache, rev);
        return null;
      };
      const host = document.createElement("div");
      document.body.append(host);
      const root = createTestRoot(host);
      const render = async (rev: string): Promise<void> => {
        await act(async () => root.render(<P rev={rev} />));
      };
      hold();
      await render("s1");
      return render;
    }

    it("讀回來之前先留舊的，讀回來換成新的", async () => {
      const render = await mountRev();
      await pending[0]!("第 1 版");
      await render("s2");
      expect(urls).toHaveLength(2);
      expect(latest).toMatchObject({ phase: "loading", previous: [{ content: "第 1 版" }] });
      await pending[1]!("第 2 版");
      expect(content()).toBe("第 2 版");
    });

    it("舊版本的請求晚回來：不蓋掉新的", async () => {
      const render = await mountRev();
      await render("s2");
      expect(pending).toHaveLength(2);
      await pending[1]!("第 2 版");
      await pending[0]!("第 1 版");
      expect(content()).toBe("第 2 版");
    });

    it("請求預算：版本沒變時重畫 10 次都不再讀，換一次只多讀 1 次", async () => {
      const render = await mountRev();
      await pending[0]!("第 1 版");
      for (let i = 0; i < 10; i++) await render("s1");
      expect(urls).toHaveLength(1);
      for (let i = 0; i < 10; i++) await render("s2");
      expect(urls).toHaveLength(2);
    });
  });

  it("卸載後晚到的回應丟掉", async () => {
    let release: () => void = () => {};
    reply = () => new Promise((r) => (release = () => r({ ok: true, status: 200, json: async () => okBody })));
    const m = mount("f", "design.md", true);
    await m.ready;
    await act(async () => {
      m.root.unmount();
    });
    await act(async () => {
      release();
    });
    expect(urls).toHaveLength(1);
  });
});
