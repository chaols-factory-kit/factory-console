// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { SpecFeature, Task } from "../../../shared/model.ts";
import type { SpecState } from "../../detail/Now.tsx";
import { Providers } from "../../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../../testRoots.ts";
import type { PlansResponse } from "../../../shared/annotate.ts";
import type { DocTab } from "../../docs/SpecDocs.tsx";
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

const f = (content: string) => ({ content, sha: "s" });function feature(approvals: Record<string, { generated: boolean; approved: boolean }>): SpecFeature {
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

async function mount(spec: SpecState, waiting: boolean, doc: DocTab | null = null, fetchPlans?: () => Promise<PlansResponse>): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(
      <Providers>
        <Spec task={task} tasks={[]} spec={spec} relation={undefined} waiting={waiting} onSpecDone={() => {}} doc={doc} {...(fetchPlans ? { fetchPlans } : {})} />
      </Providers>,
    );
  });
  await act(async () => {});
  // 預設只展開最後一步（決定）；這幾個測試看的是文件本身，所以把收著的步驟都展開。
  for (const b of host.querySelectorAll<HTMLElement>('[data-stepper-title][aria-expanded="false"]')) {
    await act(async () => b.click());
  }
  return host;
}
const tabs = (h: HTMLElement): HTMLElement[] => [...h.querySelectorAll<HTMLElement>('[role="tab"]')];
const plansOf = (names: { name: string; ok?: boolean }[]) => async (): Promise<PlansResponse> => ({
  plans: names.map((n) => ({ name: n.name, ok: n.ok ?? true })),
  origin: "http://127.0.0.1:9999",
});

describe("Spec 非 waiting", () => {
  it("loaded：只放一份，不畫分頁，沒有核准與退回，沒有「問你什麼」與「規格文件沒有讀」", async () => {
    const h = await mount({ phase: "loaded", feature: feature(NO_TASKS) }, false);
    expect(tabs(h).length).toBe(0);
    expect(h.textContent).toContain("架構");
    expect(h.textContent).not.toContain("甲");
    expect(h.querySelector('[data-block="spec-bar"]')).toBeNull();
    expect(h.textContent).not.toContain("規格文件沒有讀");
    expect(h.textContent).not.toContain("問你什麼");
  });

  it("畫面：方案直接畫成框架，不只列檔名；核准之後（沒在等）也在", async () => {
    const h = await mount({ phase: "loaded", feature: feature(NO_TASKS) }, false, "screen", plansOf([{ name: "a" }]));
    const frame = h.querySelector<HTMLIFrameElement>('[data-block="spec-ui"] iframe')!;
    expect(frame.getAttribute("src")).toBe("http://127.0.0.1:9999/plan/demo/a");
    expect(frame.getAttribute("sandbox")).toBe("allow-scripts");
    // 一個方案沒有切換。
    expect(h.querySelector('[data-block="spec-plans"] [role="tab"]')).toBeNull();
    expect(h.querySelector('[data-block="spec-ui"] button')).toBeNull();
  });

  it("畫面：兩個以上方案有切換，點了換框架", async () => {
    const h = await mount({ phase: "loaded", feature: feature(NO_TASKS) }, false, "screen", plansOf([{ name: "a" }, { name: "b" }]));
    const sw = [...h.querySelectorAll<HTMLElement>('[data-block="spec-plans"] [role="tab"]')];
    expect(sw.map((b) => b.textContent)).toEqual(["a", "b"]);
    await act(async () => sw[1]!.click());
    expect(h.querySelector("iframe")!.getAttribute("src")).toBe("http://127.0.0.1:9999/plan/demo/b");
  });

  it("畫面：方案讀不到時寫原因", async () => {
    const h = await mount({ phase: "loaded", feature: feature(NO_TASKS) }, false, "screen", async () => {
      throw new Error("HTTP 502");
    });
    expect(h.querySelector('[role="alert"]')?.textContent).toContain("讀不到畫面方案：HTTP 502");
  });

  it("拆單：全文直接顯示，沒有要點開的段落，用文章排版", async () => {
    const f = feature({ requirements: { generated: true, approved: true }, design: { generated: true, approved: true }, tasks: { generated: true, approved: false } });
    f.files["tasks.md"] = { content: "# 大標題\n\n前面的話\n\n- [x] 1. 甲\n  - **粗體細項**\n\n## 後面的節\n", sha: "s" };
    const h = await mount({ phase: "loaded", feature: f }, false, "tasks");
    const doc = h.querySelector('[data-doc="tasks"]')!;
    expect(doc.querySelector("details, input, pre")).toBeNull();
    expect(doc.querySelector("h2")?.textContent).toBe("1. 甲");
    expect(doc.querySelector("strong")?.textContent).toBe("粗體細項");
    expect(doc.textContent).toContain("前面的話");
    expect(doc.textContent).toContain("後面的節");
    expect(doc.textContent).not.toContain("大標題");
  });

  it("loading 與 idle：畫占位，不寫讀取規格中", async () => {
    for (const phase of ["loading", "idle"] as const) {
      const h = await mount({ phase }, false);
      expect(h.textContent).not.toContain("讀取規格中");
      expect(h.querySelector('[role="status"][aria-label="讀取中"] .stepper-skel-bar')).not.toBeNull();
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

  it("點到還沒寫的那一份：寫還沒寫", async () => {
    const h = await mount({ phase: "loaded", feature: feature(NO_TASKS) }, false, "tasks");
    expect(h.querySelector('[data-doc-empty]')?.textContent).toBe("還沒寫");
  });
});

describe("Spec waiting", () => {
  it("沒指定就開等你核准的那一道，核准列在", async () => {
    const h = await mount({ phase: "loaded", feature: feature(NO_TASKS) }, true);
    expect(h.querySelector('[data-block="spec-docs"]')?.textContent).toContain("架構");
    expect(h.querySelector('[data-block="spec-bar"]')).not.toBeNull();
    expect(h.textContent).not.toContain("問你什麼");
  });

  it("等需求與畫面時，畫面方案也在，底部寫「需求與畫面：待核准」", async () => {
    const f = feature({ requirements: { generated: true, approved: false }, design: { generated: false, approved: false }, tasks: { generated: false, approved: false } });
    const h = await mount({ phase: "loaded", feature: f }, true, "screen", plansOf([{ name: "a" }]));
    expect(h.querySelector("iframe")).not.toBeNull();
    expect(h.querySelector('[data-block="spec-bar"]')?.textContent).toContain("需求與畫面：待核准");
  });

  it("規格歷史還在讀：只有骨架，沒有核准列", async () => {
    vi.stubGlobal("fetch", () => new Promise(() => {}));
    const h = await mount({ phase: "loaded", feature: feature(NO_TASKS) }, true);
    expect(h.querySelector('[data-block="spec-docs"]')).not.toBeNull();
    expect(h.querySelector('[data-block="spec-bar"]')).toBeNull();
  });

  it("waiting 讀不到：照舊寫讀不到", async () => {
    const h = await mount({ phase: "failed", reason: "HTTP 500" }, true);
    expect(h.textContent).toContain("讀不到規格：HTTP 500");
  });
});
