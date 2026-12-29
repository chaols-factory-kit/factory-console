// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Decision, Task } from "../../shared/model.ts";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { DecisionRow } from "./DecisionRow.tsx";
import { decisionKey } from "./decisionKey.ts";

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

let root: Root;

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
});

const decisions: Decision[] = [
  { station: "spec", at: "2026-12-20T00:19:00Z", what: "要不要核准", result: "自動核准這一份需求", who: "auto" },
  { station: "review", at: "2026-12-20T01:00:00Z", what: "風險說明", result: "我看過了，照做", who: "owner" },
  { station: "verify", at: "2026-12-20T02:00:00Z", what: "證據", result: "合併了", who: "unknown" },
];
const task = { number: 7, decisions } as unknown as Task;

async function mount(onJump: (key: string) => void = () => {}): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  root = createTestRoot(host);
  await act(async () => {
    root.render(
      <Providers>
        {decisions.map((d) => (
          <DecisionRow key={decisionKey(task, d)} task={task} decision={d} onJump={onJump} />
        ))}
      </Providers>,
    );
  });
  return host;
}

describe("DecisionRow", () => {
  it("自動、親自、判不出三種各一列，各兩行", async () => {
    const host = await mount();
    const rows = host.querySelectorAll<HTMLAnchorElement>("a.decision-row");
    expect(rows).toHaveLength(3);
    for (const r of Array.from(rows)) {
      expect(r.querySelectorAll(".decision-row-head")).toHaveLength(1);
      expect(r.querySelectorAll(".decision-row-result")).toHaveLength(1);
    }
    expect(rows[0]!.querySelector(".decision-row-head")!.textContent).toContain("自動");
    expect(rows[1]!.querySelector(".decision-row-head")!.textContent).toContain("你");
  });

  it("判不出的第一行沒有「你」「自動」", async () => {
    const host = await mount();
    const head = host.querySelectorAll(".decision-row")[2]!.querySelector(".decision-row-head")!.textContent ?? "";
    expect(head).toContain("驗證");
    expect(head).toContain("合併");
    expect(head).not.toContain("你");
    expect(head).not.toContain("自動");
  });

  it("每一列的 href 對到那一站，title 是 result 全文", async () => {
    const host = await mount();
    const rows = Array.from(host.querySelectorAll<HTMLAnchorElement>("a.decision-row"));
    expect(rows.map((r) => r.getAttribute("href"))).toEqual(["#/task/7/spec", "#/task/7/review", "#/task/7/verify"]);
    expect(rows.map((r) => r.querySelector(".decision-row-result")!.getAttribute("title"))).toEqual(decisions.map((d) => d.result));
  });

  it("站名 chip 與時間帶不換行的 class", async () => {
    const host = await mount();
    const row = host.querySelector(".decision-row")!;
    expect(row.querySelector(".decision-row-station .chip")).not.toBeNull();
    expect(row.querySelector(".decision-row-station .chip")!.getAttribute("data-kind")).toBe("station");
    expect(row.querySelector(".decision-row-time")).not.toBeNull();
  });

  it("點了呼叫 onJump，帶那一筆的 key", async () => {
    const onJump = vi.fn();
    const host = await mount(onJump);
    await act(async () => {
      host.querySelectorAll<HTMLAnchorElement>("a.decision-row")[1]!.click();
    });
    expect(onJump).toHaveBeenCalledTimes(1);
    expect(onJump).toHaveBeenCalledWith(decisionKey(task, decisions[1]!));
  });
});

describe("DecisionRow 有 gate", () => {
  const gated = (gate: "requirements" | "design" | "tasks"): Decision => ({
    station: "spec",
    at: "2026-12-20T00:19:00Z",
    what: "核准",
    result: "代設核准：design",
    who: "owner",
    gate,
  });

  async function mountOne(d: Decision): Promise<HTMLAnchorElement> {
    const host = document.createElement("div");
    document.body.append(host);
    root = createTestRoot(host);
    await act(async () => {
      root.render(
        <Providers>
          <DecisionRow task={task} decision={d} onJump={() => {}} />
        </Providers>,
      );
    });
    return host.querySelector<HTMLAnchorElement>("a.decision-row")!;
  }

  it("第二行是白話，網址帶那一道", async () => {
    const want = { requirements: "需求與畫面", design: "設計", tasks: "拆單" } as const;
    for (const g of ["requirements", "design", "tasks"] as const) {
      const a = await mountOne(gated(g));
      expect(a.querySelector(".decision-row-result")!.textContent).toBe(want[g]);
      expect(a.getAttribute("href")).toBe(`#/task/7/spec/${g}`);
      document.body.innerHTML = "";
    }
  });

  it("沒有 gate 的（含舊快取）照舊", async () => {
    const a = await mountOne({ ...gated("design"), gate: undefined } as unknown as Decision);
    expect(a.querySelector(".decision-row-result")!.textContent).toBe("代設核准：design");
    expect(a.getAttribute("href")).toBe("#/task/7/spec");
  });
});

describe("DecisionRow 的誰與動作", () => {
  async function mountOne(over: Partial<Decision>): Promise<HTMLAnchorElement> {
    const d: Decision = { station: "verify", at: "2026-12-20T00:19:00Z", what: "決定", result: "先合併", who: "proxy", action: "合併", ...over };
    const host = document.createElement("div");
    document.body.append(host);
    root = createTestRoot(host);
    await act(async () => {
      root.render(
        <Providers>
          <DecisionRow task={task} decision={d} onJump={() => {}} />
        </Providers>,
      );
    });
    return host.querySelector<HTMLAnchorElement>("a.decision-row")!;
  }
  const who = (a: Element): string => a.querySelector(".decision-row-who")!.textContent!;

  it("代決定寫代你合併、代你決定", async () => {
    expect(who(await mountOne({}))).toBe("代你合併");
    document.body.innerHTML = "";
    expect(who(await mountOne({ station: "review", action: "決定" }))).toBe("代你決定");
  });

  it("退回寫你決定，不寫合併", async () => {
    expect(who(await mountOne({ who: "owner", action: "決定" }))).toBe("你決定");
  });

  it("看不出是誰只寫動作", async () => {
    expect(who(await mountOne({ who: "unknown" }))).toBe("合併");
  });

  it("結論空的不畫那一行", async () => {
    const a = await mountOne({ result: "" });
    expect(a.querySelector(".decision-row-result")).toBeNull();
  });
});

describe("決定列的樣式", () => {
  const css = readFileSync(join(process.cwd(), "src/web/styles.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const bodyOf = (selector: string): string =>
    [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter((m) => m[1]!.split(",").map((s) => s.trim()).includes(selector))
      .map((m) => m[2])
      .join("\n");

  it("站名與時間 nowrap，時間等寬數字", () => {
    expect(bodyOf(".decision-row-station")).toMatch(/white-space:\s*nowrap/);
    expect(bodyOf(".decision-row-time")).toMatch(/white-space:\s*nowrap/);
    expect(bodyOf(".decision-row-time")).toMatch(/tabular-nums/);
  });

  it("第二行兩行刪節號，長字可斷", () => {
    const b = bodyOf(".decision-row-result");
    expect(b).toMatch(/line-clamp:\s*2/);
    expect(b).toMatch(/overflow-wrap:\s*anywhere/);
  });

  it("決定區沒有 max-height 與 overflow-y", () => {
    const all = [".decision-row", ".decision-row-head", ".decision-row-result", ".decision-rows"].map(bodyOf).join("\n");
    expect(all).not.toMatch(/max-height/);
    expect(all).not.toMatch(/overflow-y/);
    expect(all).not.toMatch(/font-weight:\s*(600|700|bold)/);
  });
});
