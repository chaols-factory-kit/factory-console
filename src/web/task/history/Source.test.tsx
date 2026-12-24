// @vitest-environment jsdom
import { MantineProvider } from "@mantine/core";
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { HistoryEntry, HistoryPart } from "../../../shared/history.ts";
import { cleanupTestRoots, createTestRoot } from "../../testRoots.ts";
import { HistoryRow } from "./HistoryRow.tsx";
import { NO_LOCAL_RUN, sedCommand } from "./Source.tsx";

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
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const AT = "2026-12-22T01:02:03Z";
const part = (text: string, ref: HistoryPart["ref"]): HistoryPart => ({ at: AT, text, ref });
const entry = (source: HistoryEntry["source"], parts: HistoryPart[], extra: Partial<HistoryEntry> = {}): HistoryEntry => ({
  at: AT,
  source,
  text: parts[0]?.text ?? "",
  parts,
  ...extra,
});

async function mount(e: HistoryEntry, runsDir?: string): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(
      <MantineProvider>
        <ul>
          <HistoryRow number={7} entry={e} raw={false} {...(runsDir !== undefined ? { runsDir } : {})} />
        </ul>
      </MantineProvider>,
    );
  });
  return host;
}

async function expand(host: HTMLElement): Promise<void> {
  await act(async () => {
    host.querySelector<HTMLElement>("[data-history-expand]")!.click();
  });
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

describe("出處標記", () => {
  it("github 的連結帶 href 且新分頁開", async () => {
    const host = await mount(entry("pr", [part("開了 PR", { kind: "github", href: "https://github.com/o/r/pull/9" })]));
    const a = host.querySelector<HTMLAnchorElement>('a[data-source-kind="github"]')!;
    expect(a.getAttribute("href")).toBe("https://github.com/o/r/pull/9");
    expect(a.target).toBe("_blank");
    expect(a.textContent).toBe("PR ↗");
  });
  it("連結的字依指到哪裡", async () => {
    const hrefs: [string, string][] = [
      ["https://github.com/o/r/issues/7#issuecomment-1", "任務 ↗"],
      ["https://github.com/o/r/actions/runs/1/job/2", "CI ↗"],
      ["https://github.com/o/r/blob/main/a.test.ts", "測試檔 ↗"],
    ];
    for (const [href, label] of hrefs) {
      document.body.innerHTML = "";
      const host = await mount(entry("status", [part("x", { kind: "github", href })]));
      expect(host.querySelector('a[data-source-kind="github"]')!.textContent).toBe(label);
    }
  });
  it("不是 http 的 href 不畫成連結", async () => {
    const host = await mount(entry("status", [part("x", { kind: "github", href: "javascript:alert(1)" })]));
    expect(host.querySelector("a[href^='javascript']")).toBeNull();
  });
  it("local 畫本機紀錄、第 N 行與只有 sed 的複製", async () => {
    const host = await mount(entry("run", [part("跑", { kind: "local", file: "r.jsonl", lines: [25, 27] })]), "/home/x/.factory/runs");
    const copy = host.querySelector<HTMLElement>("[data-source-copy]")!;
    expect(copy.getAttribute("data-source-copy")).toBe("sed -n '25p;27p' /home/x/.factory/runs/r.jsonl");
    expect(host.textContent).toContain("本機紀錄");
    expect(host.textContent).toContain("第 25、27 行");
  });
  it("local 行號含非數字時沒有複製鈕", async () => {
    const host = await mount(entry("run", [part("跑", { kind: "local", file: "r.jsonl", lines: [25, "x" as unknown as number] })]), "/d");
    expect(host.querySelector("[data-source-copy]")).toBeNull();
  });
  it("本機沒有那份紀錄時寫指定那句", async () => {
    const host = await mount(entry("run", [part("跑", { kind: "local", file: "r.jsonl", lines: [1] })]));
    expect(host.textContent).toContain(NO_LOCAL_RUN);
    expect(host.querySelector("[data-source-copy]")).toBeNull();
  });
  it("每一行都有出處標記，沒有出處的也有", async () => {
    const host = await mount(entry("status", [part("x", { kind: "none" })]));
    expect(host.querySelector("[data-source-kind]")).not.toBeNull();
  });
  it("展開後每一筆原始紀錄帶秒，各有出處標記", async () => {
    const host = await mount(
      entry("pr", [part("a", { kind: "github", href: "https://github.com/o/r/pull/1" }), part("b", { kind: "none" })]),
    );
    await expand(host);
    const parts = host.querySelectorAll("[data-history-part]");
    expect(parts).toHaveLength(2);
    for (const p of parts) {
      expect(p.querySelector("[data-source-kind]")).not.toBeNull();
      expect(p.textContent).toMatch(/\d{2}:\d{2}:\d{2}/);
    }
  });
});

describe("失敗的 CI", () => {
  const failed = entry("ci", [part("test：失敗，紅在「單元測試」", { kind: "github", href: "https://github.com/o/r/actions/runs/1/job/555" })]);

  it("沒有展開時不呼叫失敗 log 路由", async () => {
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    await mount(failed);
    expect(f).not.toHaveBeenCalled();
  });
  it("展開失敗的 CI 才呼叫一次", async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ lines: ["FAIL a.test.ts"] }), { status: 200 }));
    vi.stubGlobal("fetch", f);
    const host = await mount(failed);
    await expand(host);
    await act(async () => {});
    expect(f).toHaveBeenCalledTimes(1);
    expect(f).toHaveBeenCalledWith("/api/ci/jobs/555/failure");
    expect(host.querySelector('[data-history-failure="ok"]')!.textContent).toBe("FAIL a.test.ts");
  });
  it("成功的 CI 展開也不呼叫", async () => {
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    const ok = entry("ci", [part("test：成功", { kind: "github", href: "https://github.com/o/r/actions/runs/1/job/9" })]);
    const host = await mount(ok);
    await expand(host);
    expect(f).not.toHaveBeenCalled();
  });
});
