// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Decision, Task } from "../../shared/model.ts";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { formatTime } from "../time.ts";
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
  it("自動、親自、判不出三種各一列，有結論的各兩行", async () => {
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

  it("第一行是圖示加站名、誰與動作、月日時分", async () => {
    const host = await mount();
    const row = host.querySelectorAll(".decision-row")[1]!;
    const station = row.querySelector(".decision-row-station")!;
    expect(station.querySelector(".station-name svg")).not.toBeNull();
    expect(station.textContent).toBe("審查");
    expect(row.querySelector(".decision-row-who")!.textContent).toBe("你決定");
    expect(row.querySelector(".decision-row-time")!.textContent).toBe(formatTime(decisions[1]!.at).slice(5));
  });

  it("照交進來的順序一個一列", async () => {
    const host = await mount();
    expect([...host.querySelectorAll(".decision-row-station")].map((s) => s.textContent)).toEqual(["規格", "審查", "驗證"]);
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
    result: "先做兩個畫面",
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

  it("哪一關寫需求、設計、拆單，第二行是結論，網址帶那一道", async () => {
    const want = { requirements: "需求", design: "設計", tasks: "拆單" } as const;
    for (const g of ["requirements", "design", "tasks"] as const) {
      const a = await mountOne(gated(g));
      expect(a.querySelector(".decision-row-station")!.textContent).toBe(want[g]);
      expect(a.querySelector(".decision-row-result")!.textContent).toBe("先做兩個畫面");
      expect(a.getAttribute("href")).toBe(`#/task/7/spec/${g}`);
      document.body.innerHTML = "";
    }
  });

  it("規格那一道沒有結論：只畫一行", async () => {
    const a = await mountOne({ ...gated("design"), result: "" });
    expect(a.querySelector(".decision-row-result")).toBeNull();
    expect(a.textContent).toContain("設計");
  });

  it("沒有 gate 的（含舊快取）寫站名，開規格站", async () => {
    const a = await mountOne({ ...gated("design"), gate: undefined } as unknown as Decision);
    expect(a.querySelector(".decision-row-station")!.textContent).toBe("規格");
    expect(a.querySelector(".decision-row-result")!.textContent).toBe("先做兩個畫面");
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
  const css = readFileSync(join(process.cwd(), "src/web/task/infoRail.module.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const bodyOf = (selector: string): string =>
    [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter((m) => m[1]!.split(",").map((s) => s.trim()).includes(selector))
      .map((m) => m[2])
      .join("\n");

  it("三欄：哪一關、誰、時間；站名與時間 nowrap，時間等寬數字", () => {
    expect(bodyOf(".row")).toMatch(/grid-template-columns:\s*5\.2em 1fr auto/);
    expect(bodyOf(".station")).toMatch(/white-space:\s*nowrap/);
    expect(bodyOf(".time")).toMatch(/white-space:\s*nowrap/);
    expect(bodyOf(".time")).toMatch(/tabular-nums/);
  });

  it("帶圖示的站名照字的基線對齊，不比同一列的字高", () => {
    expect(bodyOf(".station :global(.station-name)")).toMatch(/align-items:\s*baseline/);
    expect(bodyOf(".station :global(.station-name svg)")).toMatch(/align-self:\s*center/);
  });

  it("結論在誰那一欄下面，兩行刪節號，長字可斷", () => {
    const b = bodyOf(".result");
    expect(b).toMatch(/grid-column:\s*2 \/ -1/);
    expect(b).toMatch(/line-clamp:\s*2/);
    expect(b).toMatch(/overflow-wrap:\s*anywhere/);
  });

  it("決定區沒有 max-height、overflow-y 與粗體", () => {
    expect(css).not.toMatch(/max-height|overflow-y|font-weight:\s*(600|700|bold)/);
  });

  it("舊樣式從 styles.css 搬走了", () => {
    expect(readFileSync(join(process.cwd(), "src/web/styles.css"), "utf8")).not.toContain("decision-row");
  });
});
