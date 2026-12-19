// @vitest-environment jsdom
import { act } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import type { Task } from "../../../shared/model.ts";
import type { RelationView } from "../../relations/useRelations.ts";
import { cleanupTestRoots, createTestRoot } from "../../testRoots.ts";
import { Body } from "./Body.tsx";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

let root: Root;

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
});

const task = (body: string): Task => ({ number: 7, title: "任務7", body }) as unknown as Task;
const relation = (parent: number | null): RelationView =>
  ({ status: "ok", parent, children: [], blocked_by: [], blocked_by_unlisted: [], blocks: [], mentioned_by: [] }) as unknown as RelationView;

async function mount(node: React.ReactNode): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  root = createTestRoot(host);
  await act(async () => {
    root.render(node);
  });
  return host;
}

describe("內文那一步", () => {
  it("內文裡的 #123 是連結", async () => {
    const host = await mount(<Body task={task("接著 #123 做")} relation={undefined} />);
    expect(host.querySelector('a[href="#/task/123"]')?.textContent).toBe("#123");
  });

  it("子任務：內文上面有連到主任務需求的連結", async () => {
    const host = await mount(<Body task={task("內文")} relation={relation(5)} />);
    const link = host.querySelector('[data-block="parent-spec"] a');
    expect(link?.getAttribute("href")).toBe("#/task/5/spec/requirements");
    expect(link?.textContent).toContain("看主任務的規格");
    const body = host.querySelector('[data-block="task-body"]')!;
    expect(link!.compareDocumentPosition(body) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("主任務沒有這一行；關係還沒讀到也沒有", async () => {
    const a = await mount(<Body task={task("內文")} relation={relation(null)} />);
    expect(a.querySelector('[data-block="parent-spec"]')).toBeNull();
    const b = await mount(<Body task={task("內文")} relation={{ status: "loading" }} />);
    expect(b.querySelector('[data-block="parent-spec"]')).toBeNull();
  });

  it("內文是空的：沒有內文區塊", async () => {
    const host = await mount(<Body task={task("  ")} relation={undefined} />);
    expect(host.querySelector('[data-block="task-body"]')).toBeNull();
  });
});
