// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { HandlingCtx } from "../../shared/handling.ts";
import type { GateSettings, Task } from "../../shared/model.ts";
import { deriveSeverity } from "../../shared/severity.ts";
import { Providers } from "../Providers.tsx";
import { GateSettingsContext } from "../settings/GateSettingsContext.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { computeCards } from "./cells.ts";
import { StatusRow } from "./StatusRow.tsx";

const NOW = "2026-01-10T12:00:00Z";
const settings = {
  status: "ok",
  gates: [],
  presets: [],
  cells: { requirements: "stop", design: "auto", tasks: "stop", review: "stop", verify: "auto" },
  reviewed_label: "fac-gate-reviewed",
} as unknown as GateSettings;
const ctx: HandlingCtx = { settings, parent: () => null };

function task(n: number, cell: "design" | "requirements"): Task {
  return {
    number: n,
    title: `任務 ${n}`,
    body: "",
    state: "open",
    status_labels: [],
    gate_labels: [],
    kind_labels: [],
    line: { waiting: ["核准"], waiting_items: [{ kind: "spec-gate", text: "核准", gate: cell, cell }] },
    label_events: [],
    place: { box: "規格關卡", state: "waiting", since: "2026-01-09T00:00:00Z" },
    pulls: [],
    severity: deriveSeverity(["fac-sev-normal"]),
  } as unknown as Task;
}

const waiting = (ts: Task[]) => computeCards(ts, NOW, null, { phase: "loading" }, ctx).find((c) => c.key === "waiting")!;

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
  globalThis.ResizeObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
});

afterEach(() => {
  vi.unstubAllGlobals();
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
});

async function row(tasks: Task[]): Promise<HTMLElement> {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("[]", { status: 200 })));
  const host = document.createElement("div");
  document.body.append(host);
  const node: ReactNode = (
    <Providers>
      <GateSettingsContext.Provider value={settings}>
        <StatusRow tasks={tasks} now={NOW} gaps={[]} />
      </GateSettingsContext.Provider>
    </Providers>
  );
  await act(async () => {
    createTestRoot(host).render(node);
  });
  return host.querySelector<HTMLElement>('[data-cell="waiting"]')!;
}

const parked = (n: number): Task =>
  ({ ...task(n, "requirements"), body: "先放著，等廠主說開始。\n其他", status_labels: ["fac-needs-decision"] }) as Task;

describe("computeCards：待決定卡三種筆數", () => {
  it("混合：分開算，輪播清單是三種合計", () => {
    const c = waiting([task(1, "requirements"), task(2, "design"), task(3, "design"), parked(4)]);
    expect(c.handling).toEqual({ owner: 1, parked: 1, auto: 2 });
    expect(c.items).toHaveLength(4);
    expect(c.items.map((i) => i.auto)).toEqual([false, false, true, true]);
  });

  it("沒有給判斷用的東西：全當要介入", () => {
    const c = computeCards([task(2, "design")], NOW, null).find((x) => x.key === "waiting")!;
    expect(c.handling).toEqual({ owner: 1, parked: 0, auto: 0 });
  });

  it("其他卡沒有 handling", () => {
    const cards = computeCards([task(2, "design")], NOW, null, { phase: "loading" }, ctx);
    expect(cards.filter((c) => c.key !== "waiting").every((c) => c.handling === undefined)).toBe(true);
  });
});

describe("待決定卡的畫面", () => {
  it("一種是 0 時仍寫出 0", async () => {
    const card = await row([task(2, "design")]);
    const t = card.querySelector("[data-handling]")?.textContent ?? "";
    expect(t).toContain("親自決定");
    expect(t).toContain("待開工");
    expect(t).toContain("自動");
    expect(t).not.toContain("自動決定");
    expect(card.querySelector("[data-owner]")?.textContent).toBe("0");
    expect(card.querySelector("[data-parked]")?.textContent).toBe("0");
    expect(card.querySelector("[data-auto]")?.textContent).toBe("1");
  });

  it("混合：三個數字都在，順序親自決定、待開工、自動決定，「k/N」的 N 是合計", async () => {
    const card = await row([task(1, "requirements"), task(2, "design"), task(3, "design"), parked(4)]);
    expect(card.querySelector("[data-owner]")?.textContent).toBe("1");
    expect(card.querySelector("[data-parked]")?.textContent).toBe("1");
    expect(card.querySelector("[data-auto]")?.textContent).toBe("2");
    expect(card.querySelector("[data-handling]")?.textContent).toMatch(/親自決定.*待開工.*自動/);
    expect(card.querySelector(".status-pos")?.textContent).toBe("1–2/4");
  });

  it("三種合計 0：寫「沒有」並整張變淡", async () => {
    const card = await row([]);
    expect(card.textContent).toContain("沒有");
    expect(card.className).toContain("is-zero");
    expect(card.querySelector("[data-owner]")?.textContent).toBe("0");
    expect(card.querySelector("[data-parked]")?.textContent).toBe("0");
    expect(card.querySelector("[data-auto]")?.textContent).toBe("0");
  });
});
