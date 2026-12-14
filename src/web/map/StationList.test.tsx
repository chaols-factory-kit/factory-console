// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import type { Task } from "../../shared/model.ts";
import type { BlockView } from "../../shared/waiting-on.ts";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { StationList } from "./StationList.tsx";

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
  cleanupTestRoots();
  document.body.innerHTML = "";
});

const task = (number: number): Task =>
  ({
    number,
    title: `任務 ${number}`,
    body: "",
    state: "open",
    status_labels: [],
    kind_labels: [],
    place: { box: "實作", state: "queued", since: null },
    pulls: [],
    severity: { level: null, labels: [], conflict: false },
  }) as unknown as Task;

async function mount(kinds: Map<number, BlockView> | undefined): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(
      <Providers>
        <StationList name="實作" tasks={[task(1), task(2)]} now="2026-01-10T12:00:00Z" {...(kinds ? { kinds } : {})} />
      </Providers>,
    );
  });
  return host;
}

describe("StationList 的狀態圖示", () => {
  const kinds = new Map<number, BlockView>([
    [1, { kind: "waiting", blockers: [] }],
    [2, { kind: "free" }],
  ]);

  it("等待中的一筆畫等待中，同一框的待派工仍是待派工", async () => {
    const host = await mount(kinds);
    const links = [...host.querySelectorAll("a.task-link")];
    expect(links).toHaveLength(2);
    expect(links[0]?.querySelector(".state-icon")?.className).toContain("holding");
    expect(links[0]?.textContent).toContain("等待中");
    expect(links[1]?.querySelector(".state-icon")?.className).toContain("queued");
    expect(links[1]?.textContent).toContain("待派工");
  });

  it("沒給 kinds 時全部照 place.state", async () => {
    const host = await mount(undefined);
    const links = [...host.querySelectorAll("a.task-link")];
    for (const l of links) {
      expect(l.querySelector(".state-icon")?.className).toContain("queued");
      expect(l.textContent).not.toContain("等待中");
    }
  });
});
