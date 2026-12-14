// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import type { Task, WaitingItem } from "../../shared/model.ts";
import { Providers } from "../Providers.tsx";
import { WaitingList } from "../standing/WaitingList.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";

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
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
});

const LONG = `很長的標題${"Supercalifragilistic".repeat(6)}`;

function task(number: number, items: WaitingItem[], title: string): Task {
  return {
    number,
    title,
    body: "",
    state: "open",
    status_labels: [],
    kind_labels: [],
    line: { waiting: items.map((i) => i.text), waiting_items: items },
    label_events: [],
    place: { box: "規格關卡", state: "waiting", since: "2026-01-10T09:00:00Z" },
    pulls: [],
    severity: { level: null, labels: [], conflict: false },
  } as unknown as Task;
}

describe("待決定卡片：有畫面標籤", () => {
  it("帶 has_ui 的有標籤，沒帶的沒有任何標籤；標題很長標籤仍在", async () => {
    const gate: WaitingItem = { kind: "spec-gate", text: "核准或退回 requirements", gate: "requirements" };
    const tasks = [task(1, [{ ...gate, has_ui: true }], LONG), task(2, [gate], "短")];
    const host = document.createElement("div");
    document.body.append(host);
    const root = createTestRoot(host);
    await act(async () => {
      root.render(
        <Providers>
          <WaitingList tasks={tasks} now="2026-01-10T12:00:00Z" />
        </Providers>,
      );
    });
    const cards = [...host.querySelectorAll<HTMLElement>("[data-card]")];
    const one = cards.find((c) => c.textContent!.includes("#1"))!;
    const two = cards.find((c) => c.textContent!.includes("#2"))!;
    expect(one.querySelector(".ui-tag")?.textContent).toBe("有畫面");
    expect(two.querySelector(".ui-tag")).toBeNull();
    expect(two.textContent).not.toContain("沒有畫面");
  });
});
