// @vitest-environment jsdom
import { MantineProvider } from "@mantine/core";
import { readFileSync } from "node:fs";
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Decision, Task } from "../../shared/model.ts";
import { formatTime } from "../time.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { MobileDecisions } from "./MobileDecisions.tsx";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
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
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
});

async function render(node: ReactNode): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createTestRoot(host);
  await act(async () => root.render(<MantineProvider>{node}</MantineProvider>));
  return host;
}

const dec = (over: Partial<Decision>): Decision => ({ station: "verify", at: "2026-01-02T03:04:05Z", what: "問", result: "結果", who: "owner", ...over });
const mk = (decisions: Decision[]): Task => ({ number: 5, decisions }) as unknown as Task;
const rows = (host: HTMLElement): HTMLButtonElement[] => [...host.querySelectorAll<HTMLButtonElement>('button[data-part="decision"]')];
const part = (row: Element, cls: string): string => row.querySelector(`.${cls}`)!.textContent!;

async function show(decisions: Decision[], onDecision: (d: Decision, key: string) => void = () => {}): Promise<HTMLElement> {
  return render(<MobileDecisions task={mk(decisions)} onDecision={onDecision} />);
}

describe("手機任務頁：決定的每一筆", () => {
  it("新的在上面", async () => {
    const host = await show([
      dec({ result: "最舊", at: "2026-01-01T00:00:00Z" }),
      dec({ result: "最新", at: "2026-01-03T00:00:00Z" }),
      dec({ result: "中間", at: "2026-01-02T00:00:00Z" }),
    ]);
    expect(rows(host).map((r) => part(r, "m-decision-result"))).toEqual(["最新", "中間", "最舊"]);
  });

  it("第一行是站名標籤、誰與動作、時間", async () => {
    const at = "2026-01-02T03:04:05Z";
    const host = await show([dec({ station: "review", at })]);
    const head = rows(host)[0]!.querySelector(".m-decision-head")!;
    const chip = head.querySelector(".chip")!;
    expect(chip.textContent).toBe("審查");
    expect(chip.getAttribute("data-kind")).not.toBeNull();
    expect(chip.querySelector("svg")).not.toBeNull();
    expect(part(head, "m-decision-who")).toBe("你決定");
    expect(part(head, "m-decision-time")).toBe(formatTime(at).slice(5));
    expect([...head.children].map((c) => c.className)).toEqual(["chip", "m-decision-who", "m-decision-time"]);
  });

  it("自動合併寫自動合併", async () => {
    const host = await show([dec({ who: "auto" })]);
    expect(part(rows(host)[0]!, "m-decision-who")).toBe("自動合併");
  });

  it("看不出是誰決定的只寫動作", async () => {
    const host = await show([dec({ who: "unknown" })]);
    expect(part(rows(host)[0]!, "m-decision-who")).toBe("合併");
  });

  it("代決定寫代你合併、代你決定", async () => {
    const host = await show([
      dec({ who: "proxy", action: "合併", at: "2026-01-02T00:00:00Z" }),
      dec({ station: "review", who: "proxy", action: "決定", at: "2026-01-01T00:00:00Z" }),
    ]);
    expect(rows(host).map((r) => part(r, "m-decision-who"))).toEqual(["代你合併", "代你決定"]);
  });

  it("結論空的不畫那一行", async () => {
    const host = await show([dec({ result: "" })]);
    expect(rows(host)[0]!.querySelector(".m-decision-result")).toBeNull();
  });

  it("規格有 gate：第二行寫需求與畫面、設計、拆單", async () => {
    const host = await show([
      dec({ station: "spec", gate: "requirements", at: "2026-01-03T00:00:00Z" }),
      dec({ station: "spec", gate: "design", at: "2026-01-02T00:00:00Z" }),
      dec({ station: "spec", gate: "tasks", at: "2026-01-01T00:00:00Z" }),
    ]);
    expect(rows(host).map((r) => part(r, "m-decision-result"))).toEqual(["需求與畫面", "設計", "拆單"]);
  });

  it("規格沒有 gate、或別的站帶 gate：第二行寫結果", async () => {
    const host = await show([
      dec({ station: "spec", result: "核准了", at: "2026-01-02T00:00:00Z" }),
      dec({ station: "verify", gate: "design", result: "合併了", at: "2026-01-01T00:00:00Z" }),
    ]);
    expect(rows(host).map((r) => part(r, "m-decision-result"))).toEqual(["核准了", "合併了"]);
  });

  it("整筆是一顆 button；按了帶回那一筆與它原本的位置，排序不影響", async () => {
    const onDecision = vi.fn();
    const old = dec({ result: "舊", at: "2026-01-01T00:00:00Z" });
    const fresh = dec({ result: "新", at: "2026-01-02T00:00:00Z" });
    const host = await show([old, fresh], onDecision);
    expect(rows(host).every((r) => r.type === "button")).toBe(true);
    await act(async () => rows(host)[0]!.click());
    await act(async () => rows(host)[1]!.querySelector<HTMLElement>(".m-decision-result")!.click());
    expect(onDecision.mock.calls).toEqual([
      [fresh, "d-1"],
      [old, "d-0"],
    ]);
  });

  it("結果是文字節點，不當 HTML", async () => {
    const host = await show([dec({ result: "<script>x</script><img src=y>" })]);
    expect(host.querySelector("script, img")).toBeNull();
    expect(part(rows(host)[0]!, "m-decision-result")).toBe("<script>x</script><img src=y>");
  });
});

describe("手機任務頁：決定的樣式", () => {
  const css = (): string => readFileSync("src/web/mobile/mobile.css", "utf8");

  it("整筆至少 44px、直排、筆與筆之間一條線", () => {
    const rule = /\.m-task \.m-decision\s*\{([^}]*)\}/.exec(css())![1]!;
    expect(rule).toMatch(/min-height:\s*44px/);
    expect(rule).toMatch(/flex-direction:\s*column/);
    expect(rule).toMatch(/align-items:\s*stretch/);
    expect(rule).toMatch(/border-top:\s*1px solid var\(--mantine-color-default-border\)/);
  });

  it("結果最多兩行", () => {
    expect(css()).toMatch(/\.m-decision-result\s*\{[^}]*-webkit-line-clamp:\s*2/);
    expect(css()).toMatch(/\.m-decision-result\s*\{[^}]*overflow:\s*hidden/);
  });

  it("展開用的三角形：收著與展開只顯示對的那一個", () => {
    expect(css()).toMatch(
      /\.m-task-sec:not\(\[open\]\) \.m-decisions-arrow\[data-when="open"\],\s*\.m-task-sec\[open\] \.m-decisions-arrow\[data-when="closed"\]\s*\{[^}]*display:\s*none/,
    );
  });

  it("減少動態：亮的那一步不跑動畫、畫外框", () => {
    expect(css()).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.m-task \.stepper-step\[data-flash\]\s*\{[^}]*animation:\s*none;[^}]*outline:\s*2px solid/);
  });
});
