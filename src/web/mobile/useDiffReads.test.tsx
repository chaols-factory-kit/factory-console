// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PullRequest, Task } from "../../shared/model.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { useDiffReads, type DiffReads } from "./useDiffReads.ts";

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  window.sessionStorage.clear();
});

const DIFF = ["diff --git a/a.ts b/a.ts", "@@ -1 +1 @@", "-x", "+y", "diff --git a/b.ts b/b.ts", "@@ -1 +1 @@", "-p", "+q"].join("\n");

const pull = (number: number, sha = "sha-1"): PullRequest => ({ number, state: "open", head_sha: sha }) as PullRequest;
const task = (...pulls: PullRequest[]): Task => ({ number: 7, pulls }) as unknown as Task;

function stubFetch(map: Record<number, string | number> = {}): ReturnType<typeof vi.fn> {
  const f = vi.fn(async (url: string) => {
    const n = Number(/pulls\/(\d+)\/diff/.exec(url)![1]);
    const v = map[n] ?? DIFF;
    return typeof v === "number" ? new Response("boom", { status: v }) : new Response(v);
  });
  vi.stubGlobal("fetch", f);
  return f;
}

let last: DiffReads;
function Probe({ t, enabled = true }: { t: Task; enabled?: boolean }): ReactNode {
  last = useDiffReads(t, enabled);
  return null;
}

async function mount(t: Task, enabled = true): Promise<{ draw: (t: Task, enabled?: boolean) => Promise<void> }> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  const draw = async (x: Task, e = enabled): Promise<void> => {
    await act(async () => {
      root.render(<Probe t={x} enabled={e} />);
    });
  };
  await draw(t);
  return { draw };
}

describe("useDiffReads", () => {
  it("每個 PR 進畫面只請求一次；任務重讀不重打", async () => {
    const f = stubFetch();
    const { draw } = await mount(task(pull(1), pull(2)));
    expect(f).toHaveBeenCalledTimes(2);
    await draw(task(pull(1), pull(2)));
    await draw(task(pull(1), pull(2)));
    expect(f).toHaveBeenCalledTimes(2);
  });

  it("enabled 為假不請求，ready 為假", async () => {
    const f = stubFetch();
    await mount(task(pull(1)), false);
    expect(f).not.toHaveBeenCalled();
    expect(last.ready).toBe(false);
    expect(last.unreadTotal).toBeNull();
  });

  it("toggle 讀過再改回未讀；全部讀過 ready", async () => {
    stubFetch();
    await mount(task(pull(1)));
    expect(last.unreadTotal).toBe(2);
    expect(last.ready).toBe(false);
    await act(async () => last.pulls[1]!.toggle("a.ts"));
    expect(last.pulls[1]!.read("a.ts")).toBe(true);
    expect(last.unreadTotal).toBe(1);
    await act(async () => last.pulls[1]!.toggle("b.ts"));
    expect(last.ready).toBe(true);
    await act(async () => last.pulls[1]!.toggle("b.ts"));
    expect(last.pulls[1]!.read("b.ts")).toBe(false);
    expect(last.ready).toBe(false);
  });

  it("記號鍵是 mdg:<PR>:<sha>:<路徑>，值是 1，不含 token 字樣", async () => {
    stubFetch();
    await mount(task(pull(1)));
    await act(async () => last.pulls[1]!.toggle("a.ts"));
    expect(window.sessionStorage.length).toBe(1);
    const k = window.sessionStorage.key(0)!;
    expect(k).toBe("mdg:1:sha-1:a.ts");
    expect(window.sessionStorage.getItem(k)).toBe("1");
    expect(`${k}${window.sessionStorage.getItem(k)}`.toLowerCase()).not.toContain("token");
  });

  it("同 sha 重掛載保留記號", async () => {
    stubFetch();
    await mount(task(pull(1)));
    await act(async () => last.pulls[1]!.toggle("a.ts"));
    document.body.innerHTML = "";
    cleanupTestRoots();
    await mount(task(pull(1)));
    expect(last.pulls[1]!.read("a.ts")).toBe(true);
    expect(last.unreadTotal).toBe(1);
  });

  it("sha 變了：全部未讀、ready 為假、toggle 不動作", async () => {
    stubFetch();
    const { draw } = await mount(task(pull(1)));
    await act(async () => last.pulls[1]!.toggle("a.ts"));
    await act(async () => last.pulls[1]!.toggle("b.ts"));
    expect(last.ready).toBe(true);
    await draw(task(pull(1, "sha-2")));
    expect(last.pulls[1]!.headChanged).toBe(true);
    expect(last.unreadTotal).toBe(2);
    expect(last.ready).toBe(false);
    await act(async () => last.pulls[1]!.toggle("a.ts"));
    expect(last.unreadTotal).toBe(2);
  });

  it("sessionStorage 丟例外：不報錯、只在記憶體、不放行", async () => {
    stubFetch();
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("denied");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("denied");
    });
    await mount(task(pull(1)));
    expect(last.ready).toBe(false);
    await act(async () => last.pulls[1]!.toggle("a.ts"));
    expect(last.pulls[1]!.read("a.ts")).toBe(true);
    expect(last.ready).toBe(false);
    vi.restoreAllMocks();
  });

  it("0 個檔案：unread 為 0、ready 為真", async () => {
    stubFetch({ 1: "" });
    await mount(task(pull(1)));
    expect(last.pulls[1]!.unread).toBe(0);
    expect(last.ready).toBe(true);
  });

  it("任一 PR 讀不到：那個 PR 是 fail，unreadTotal 為 null，ready 為假", async () => {
    stubFetch({ 2: 500 });
    await mount(task(pull(1), pull(2)));
    expect(last.pulls[2]!.state.state).toBe("fail");
    expect(last.pulls[1]!.state.state).toBe("ok");
    expect(last.unreadTotal).toBeNull();
    await act(async () => {
      last.pulls[1]!.toggle("a.ts");
      last.pulls[1]!.toggle("b.ts");
    });
    expect(last.ready).toBe(false);
  });

  it("兩個 PR 各自算未讀", async () => {
    stubFetch();
    await mount(task(pull(1), pull(2)));
    await act(async () => last.pulls[1]!.toggle("a.ts"));
    expect(last.pulls[1]!.unread).toBe(1);
    expect(last.pulls[2]!.unread).toBe(2);
    expect(last.unreadTotal).toBe(3);
  });

  it("介面上沒有收陣列的函式，原始碼沒有 sendAction 與憑證", () => {
    stubFetch();
    const src = readFileSync(join(import.meta.dirname, "useDiffReads.ts"), "utf8");
    expect(src).not.toContain("sendAction");
    expect(src.toLowerCase()).not.toContain("token");
    expect(src).toMatch(/toggle: \(path: string\) => void/);
    expect(src).not.toMatch(/toggle[A-Za-z]*: \(paths/);
  });
});
