// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { SpecFeature, Task } from "../../../shared/model.ts";
import type { SpecState } from "../../detail/Now.tsx";
import { Providers } from "../../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../../testRoots.ts";
import { Spec } from "./Spec.tsx";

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
  vi.unstubAllGlobals();
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
});

const f = (content: string) => ({ content, sha: "s" });
function feature(approvals: Record<string, { generated: boolean; approved: boolean }>): SpecFeature {
  return {
    name: "demo",
    issue: 7,
    spec_json: { content: JSON.stringify({ approvals }), sha: "x" },
    files: {
      "requirements.md": f("## Overview\n\n### Requirement 1: 甲\n"),
      "design.md": f("## Architecture\n"),
      "ui/a.html": f("<p>"),
    },
  };
}
const NO_TASKS = {
  requirements: { generated: true, approved: true },
  design: { generated: true, approved: false },
  tasks: { generated: false, approved: false },
};

const task = {
  number: 7,
  title: "一筆任務",
  decisions: [],
  pulls: [],
  status_labels: [],
  line: { stations: [] },
  place: { box: "規格關卡", state: "waiting" },
} as unknown as Task;

async function mount(spec: SpecState, waiting: boolean): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(
      <Providers>
        <Spec task={task} tasks={[]} spec={spec} relation={undefined} waiting={waiting} login="seed-owner" onSpecDone={() => {}} />
      </Providers>,
    );
  });
  return host;
}
const tabs = (h: HTMLElement): HTMLElement[] => [...h.querySelectorAll<HTMLElement>('[role="tab"]')];

describe("Spec 非 waiting", () => {
  it("loaded：畫文件區，沒有核准與退回，沒有「規格文件沒有讀」", async () => {
    const h = await mount({ phase: "loaded", feature: feature(NO_TASKS) }, false);
    expect(tabs(h).length).toBeGreaterThan(0);
    expect(h.querySelector('[data-block="spec-bar"]')).toBeNull();
    expect(h.textContent).not.toContain("規格文件沒有讀");
  });

  it("loaded：畫面分頁不畫標註入口，只留檔名", async () => {
    const h = await mount({ phase: "loaded", feature: feature(NO_TASKS) }, false);
    const screen = tabs(h).find((t) => (t.textContent ?? "").startsWith("畫面"))!;
    await act(async () => screen.click());
    expect(h.querySelector('[data-block="spec-ui"]')?.textContent).toContain("ui/a.html");
    expect(h.querySelector('[data-block="spec-ui"] button')).toBeNull();
  });

  it("loading 與 idle：畫占位，不寫讀取規格中", async () => {
    for (const phase of ["loading", "idle"] as const) {
      const h = await mount({ phase }, false);
      expect(h.textContent).not.toContain("讀取規格中");
      expect(h.querySelector('[role="status"][aria-label="讀取中"] .skel')).not.toBeNull();
      document.body.innerHTML = "";
    }
  });

  it("failed：讀不到與原因，是 alert", async () => {
    const h = await mount({ phase: "failed", reason: "HTTP 500" }, false);
    expect(h.querySelector('[role="alert"]')?.textContent).toBe("讀不到規格：HTTP 500");
    expect(h.textContent).not.toContain("規格文件沒有讀");
  });

  it("none：這筆任務沒有規格，不是 alert", async () => {
    const h = await mount({ phase: "none" }, false);
    expect(h.textContent).toContain("這筆任務沒有規格。");
    expect(h.querySelector('[role="alert"]')).toBeNull();
    expect(h.textContent).not.toContain("規格文件沒有讀");
  });

  it("未寫的文件不能點", async () => {
    const h = await mount({ phase: "loaded", feature: feature(NO_TASKS) }, false);
    const unwritten = tabs(h).find((t) => (t.textContent ?? "").includes("還沒寫"))!;
    expect(unwritten).toBeDefined();
    expect(unwritten.hasAttribute("disabled") || unwritten.getAttribute("aria-disabled") === "true" || (unwritten as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("Spec waiting", () => {
  it("預設開等你核准的那一道，核准列在", async () => {
    const h = await mount({ phase: "loaded", feature: feature(NO_TASKS) }, true);
    const selected = tabs(h).find((t) => t.getAttribute("aria-selected") === "true")!;
    expect(selected.textContent).toContain("設計");
    expect(h.querySelector('[data-block="spec-bar"]')).not.toBeNull();
  });

  it("waiting 讀不到：照舊寫讀不到", async () => {
    const h = await mount({ phase: "failed", reason: "HTTP 500" }, true);
    expect(h.textContent).toContain("讀不到規格：HTTP 500");
  });
});
