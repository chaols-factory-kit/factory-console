// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { PullRequest } from "../../shared/model.ts";
import { stubMatchMedia } from "../settings/gateTestKit.tsx";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { parseDiff } from "./diffFiles.ts";
import { MobileDiffReader } from "./MobileDiffReader.tsx";
import type { DiffState, PullReads } from "./useDiffReads.ts";

beforeAll(stubMatchMedia);
afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
});

const pull = { number: 42 } as PullRequest;

function reads(state: DiffState, readSet: string[] = [], over: Partial<PullReads> = {}): PullReads & { toggled: string[] } {
  const toggled: string[] = [];
  const total = state.state === "ok" ? state.files.length : 0;
  return {
    state,
    read: (p) => readSet.includes(p),
    toggle: (p) => toggled.push(p),
    unread: state.state === "ok" ? total - readSet.length : null,
    headChanged: false,
    toggled,
    ...over,
  };
}

async function render(r: PullReads, repo = "o/r"): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(
      <Providers>
        <MobileDiffReader pull={pull} reads={r} repo={repo} />
      </Providers>,
    );
  });
  return host;
}

const ok = (text: string): DiffState => ({ state: "ok", files: parseDiff(text) });
const TWO = "diff --git a/a.ts b/a.ts\n@@ -1 +1 @@\n-old\n+new\ndiff --git a/i.png b/i.png\nBinary files a/i.png and b/i.png differ";

describe("MobileDiffReader", () => {
  it("預設全收起、進度寫已讀幾個共幾個，展開才看得到行", async () => {
    const host = await render(reads(ok(TWO), ["a.ts"]));
    const files = [...host.querySelectorAll("details.m-diff-file")] as HTMLDetailsElement[];
    expect(files).toHaveLength(2);
    expect(files.every((d) => !d.open)).toBe(true);
    expect(host.textContent).toContain("已讀 1／共 2");
    expect(files[0]!.textContent).toContain("已讀");
    expect(files[1]!.textContent).toContain("未讀");
    expect(files[0]!.querySelectorAll(".m-diff-line").length).toBeGreaterThan(0);
  });

  it("新增與刪除有 + 與 −", async () => {
    const host = await render(reads(ok(TWO)));
    const text = [...host.querySelectorAll(".m-diff-line-add, .m-diff-line-del")].map((e) => e.textContent);
    expect(text).toEqual(["−old", "+new"]);
  });

  it("惡意字串是文字，沒有 HTML 節點", async () => {
    const host = await render(reads(ok("diff --git a/x b/x\n@@ -0,0 +1 @@\n+<img src=x onerror=alert(1)><script>1</script>")));
    expect(host.querySelector("img, script")).toBeNull();
    expect(host.textContent).toContain("<img src=x onerror=alert(1)>");
  });

  it("沒有文字內容的檔案寫說明，仍可標記", async () => {
    const r = reads(ok(TWO));
    const host = await render(r);
    const bin = host.querySelectorAll("details.m-diff-file")[1]!;
    expect(bin.textContent).toContain("這個檔案沒有可讀的文字");
    const b = bin.querySelector("button")!;
    expect(b.textContent).toBe("標成讀過");
    await act(async () => b.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(r.toggled).toEqual(["i.png"]);
  });

  it("讀過的按鈕寫「改回未讀」", async () => {
    const host = await render(reads(ok(TWO), ["a.ts"]));
    expect(host.querySelector("details.m-diff-file button")!.textContent).toBe("改回未讀");
  });

  it("讀失敗：寫原因與連到 GitHub 的連結，不是空狀態", async () => {
    const host = await render(reads({ state: "fail", reason: "500 boom" }));
    expect(host.textContent).toContain("讀取失敗：500 boom");
    expect(host.querySelector("a")!.getAttribute("href")).toBe("https://github.com/o/r/pull/42/files");
    expect(host.textContent).not.toContain("沒有改動的檔案");
  });

  it("0 個檔案：寫「沒有改動的檔案」", async () => {
    const host = await render(reads(ok("")));
    expect(host.textContent).toContain("沒有改動的檔案");
  });

  it("讀取中不是空狀態", async () => {
    const host = await render(reads({ state: "loading" }));
    expect(host.querySelector('[role="status"]')).not.toBeNull();
    expect(host.textContent).not.toContain("沒有改動的檔案");
  });

  it("新 commit：寫要重讀，標記按鈕停用", async () => {
    const host = await render(reads(ok(TWO), [], { headChanged: true }));
    expect(host.textContent).toContain("PR 有新的 commit，要重讀");
    expect(host.querySelector("details.m-diff-file button")!.hasAttribute("disabled")).toBe(true);
  });

  it("沒有「全部標成讀過」", async () => {
    const host = await render(reads(ok(TWO)));
    expect([...host.querySelectorAll("button")].filter((b) => /全部/.test(b.textContent ?? ""))).toHaveLength(0);
    expect(host.querySelectorAll("button")).toHaveLength(2);
  });

  it("mobile.css：列與按鈕 min-height 不低於 48px", () => {
    const css = readFileSync(join(import.meta.dirname, "mobile.css"), "utf8");
    const rule = (sel: string): string => new RegExp(`${sel.replace(/[.>]/g, "\\$&")}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? "";
    for (const sel of [".m-diff-file > summary", ".m-diff-file button"]) {
      const m = /min-height:\s*(\d+)px/.exec(rule(sel));
      expect(Number(m?.[1]), sel).toBeGreaterThanOrEqual(48);
    }
  });
});
