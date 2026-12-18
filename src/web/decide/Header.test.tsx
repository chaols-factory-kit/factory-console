// @vitest-environment jsdom
import { MantineProvider } from "@mantine/core";
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import type { Relations, Task } from "../../shared/model.ts";
import { SubtaskProvider } from "../relations/SubtaskContext.tsx";
import type { RelationsState } from "../relations/useRelations.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { Header } from "./Header.tsx";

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

function task(number: number, title: string): Task {
  return {
    number,
    title,
    body: "",
    state: "open",
    status_labels: ["fac-in-pr"],
    kind_labels: [],
    line: { waiting: [], waiting_items: [], stations: [] },
    label_events: [],
    place: { box: "驗證關卡", state: "running", since: "2026-01-10T09:00:00Z" },
    pulls: [],
    severity: { level: null, labels: [], conflict: false },
  } as unknown as Task;
}

const rel = (parent: number | null): Relations => ({
  status: "ok",
  parent,
  children: [],
  blocked_by: [],
  blocked_by_unlisted: [],
  blocks: [],
  mentioned_by: [],
});

const parent = task(10, "主任務");
const child = task(11, "demo-x 第 2 塊：子任務");
const plain = task(12, "一般任務");
const all = [parent, child, plain];
const loaded: RelationsState = { phase: "loaded", status: "ok", relations: { 11: rel(10), 12: rel(null) } };

async function mount(ui: ReactNode): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(
      <MantineProvider>
        <SubtaskProvider tasks={all} relations={loaded}>
          {ui}
        </SubtaskProvider>
      </MantineProvider>,
    );
  });
  return host;
}

describe("決定頁頂端", () => {
  it("子任務：主任務編號、主任務標題、斜線、編號、標題；連到電腦版主任務；沒有 GitHub 圖示", async () => {
    const h = await mount(<Header task={child} now="2026-01-10T12:00:00Z" />);
    expect(h.querySelector(".crumb-text")!.textContent).toBe("10主任務/11子任務");
    expect(h.querySelector<HTMLAnchorElement>("a.crumb-parent")!.getAttribute("href")).toBe("#/task/10");
    expect(h.querySelector(".crumb-gh")).toBeNull();
    expect(h.querySelector(".title-line")).toBeNull();
  });
  it("非子任務：沒有斜線與主任務段；標籤列照舊", async () => {
    const h = await mount(<Header task={plain} now="2026-01-10T12:00:00Z" />);
    expect(h.querySelector(".crumb-text")!.textContent).toBe("12一般任務");
    expect(h.querySelector(".crumb-sep, .crumb-parent")).toBeNull();
    expect(h.querySelector(".labels .status")!.textContent).toBe("fac-in-pr");
  });
});
