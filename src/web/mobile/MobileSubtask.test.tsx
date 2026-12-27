// @vitest-environment jsdom
import { MantineProvider } from "@mantine/core";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import type { Relations, Task } from "../../shared/model.ts";
import { SubtaskProvider } from "../relations/SubtaskContext.tsx";
import type { RelationsState } from "../relations/useRelations.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { MobileAnswer } from "./MobileAnswer.tsx";
import { MobileHome } from "./MobileHome.tsx";
import { MobileTaskHead } from "./MobileTaskHead.tsx";

const NOW = "2026-01-10T12:00:00Z";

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

function task(number: number, title: string, waiting = true): Task {
  const items = waiting ? [{ kind: "other" as const, text: "看證據，然後合併或退回" }] : [];
  return {
    number,
    title,
    body: "",
    state: "open",
    status_labels: ["fac-needs-info"],
    kind_labels: [],
    line: { waiting: items.map((i) => i.text), waiting_items: items, stations: [] },
    label_events: [],
    // 沒有在等的任務不在待決定清單上（清單改用 decisionQueue，看 place）。
    place: { box: "驗證關卡", state: waiting ? "waiting" : "running", since: "2026-01-10T09:00:00Z" },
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

const parent = task(10, "主任務", false);
const child = task(11, "demo-x 第 2 塊：手機版");
const plain = task(12, "一般任務");
const all = [parent, child, plain];
const loaded: RelationsState = { phase: "loaded", status: "ok", relations: { 11: rel(10), 12: rel(null) } };
const loading: RelationsState = { phase: "loading" };

async function mount(relations: RelationsState, ui: ReactNode): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(
      <MantineProvider>
        <SubtaskProvider tasks={all} relations={relations}>
          {ui}
        </SubtaskProvider>
      </MantineProvider>,
    );
  });
  return host;
}

const home = <MobileHome tasks={all} now={NOW} failure={null} specs={[]} />;
const titles = (h: HTMLElement): string[] => [...h.querySelectorAll(".m-card-title")].map((e) => e.textContent ?? "");

describe("手機首頁：子任務", () => {
  it("子任務是 #N of #M、標題不含英文代號；非子任務照舊", async () => {
    const h = await mount(loaded, home);
    expect(titles(h)).toEqual(["#11 of #10手機版", "#12　一般任務"]);
    expect(h.querySelector(".m-card-title a")).toBeNull();
    expect(h.querySelector(".m-card-title span.of-parent")).not.toBeNull();
  });
  it("子任務卡：編號與 of #M 一行、標題另一行，沒有多的空格；非子任務不分行（#2965）", async () => {
    const h = await mount(loaded, home);
    const [sub, other] = [...h.querySelectorAll(".m-card-title")];
    expect([...sub!.children].map((e) => [e.className, e.textContent])).toEqual([
      ["m-card-no", "#11 of #10"],
      ["m-card-name", "手機版"],
    ]);
    expect(other!.querySelector(".m-card-no, .m-card-name")).toBeNull();
  });
  it("關係 loading：照原標題，卡片數量、「回電腦做」不變", async () => {
    const h = await mount(loading, home);
    expect(h.querySelector(".m-card-no")).toBeNull();
    expect(titles(h)).toEqual(["#11　demo-x 第 2 塊：手機版", "#12　一般任務"]);
    expect(h.querySelectorAll("article")).toHaveLength(2);
    expect(h.querySelectorAll(".m-card-desktop")).toHaveLength(2);
  });
});

describe("手機回答畫面：子任務", () => {
  const answer = (t: Task): ReactNode => <MobileAnswer task={t} failure={null} number={t.number} />;
  it("標題行是 #N of #M、不含英文代號", async () => {
    const h = await mount(loaded, answer(child));
    expect(h.querySelector("h2")!.textContent).toBe("#11 of #10　手機版");
  });
  it("關係 loading：照原標題", async () => {
    const h = await mount(loading, answer(child));
    expect(h.querySelector("h2")!.textContent).toBe("#11　demo-x 第 2 塊：手機版");
  });
});

describe("手機任務頁頂端：子任務", () => {
  const head = (t: Task): ReactNode => (
    <MobileTaskHead
      task={t}
      tasks={all}
      relation={undefined}
      relations={loaded}
      repo="acme/widgets"
      now={NOW}
      status="狀態"
      onStatus={() => {}}
      moved={null}
      specs={[]}
    />
  );
  it("子任務：主任務編號、主任務標題、斜線、編號、標題；連到手機版主任務", async () => {
    const h = await mount(loaded, head(child));
    const crumb = h.querySelector(".m-task-title .crumb-text")!;
    expect(crumb.textContent).toBe("10主任務/11手機版");
    expect(h.querySelector<HTMLAnchorElement>("a.crumb-parent")!.getAttribute("href")).toBe("#/m/task/10");
    expect(h.textContent).not.toContain("主任務：");
  });
  it("非子任務：沒有斜線與主任務段", async () => {
    const h = await mount(loaded, head(plain));
    expect(h.querySelector(".m-task-title .crumb-text")!.textContent).toBe("12一般任務");
  });
});

describe("手機版樣式", () => {
  // 規則字串：選擇器在行首，取它那一塊宣告。
  const rule = (selector: string): string => {
    const css = readFileSync(join(import.meta.dirname, "mobile.css"), "utf8");
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`^${escaped}\\s*\\{([^}]*)\\}`, "m").exec(css)?.[1] ?? "";
  };
  it("mobile.css 的 of #N 不從中間斷開（#2965）", () => {
    expect(rule(".m-shell .of-parent")).toContain("white-space: nowrap");
  });
  it("mobile.css：子任務卡的編號行不折行，標題另起一行、太長截斷（#2965）", () => {
    expect(rule(".m-card-no")).toContain("display: block");
    expect(rule(".m-card-no")).toContain("white-space: nowrap");
    expect(rule(".m-card-name")).toContain("display: block");
    expect(rule(".m-card-name")).toContain("overflow: hidden");
    expect(rule(".m-card-name")).toContain("text-overflow: ellipsis");
  });
  it("mobile.css：子任務卡的「有畫面」標籤留在標題那一行（#2965）", () => {
    expect(rule(".title-row:has(.m-card-name)")).toContain("align-items: last baseline");
  });
  it("mobile.css 沒有不限定 .m-shell 的 .of-parent（#1361：不蓋掉桌面版產線圖卡片）", () => {
    const css = readFileSync(join(import.meta.dirname, "mobile.css"), "utf8");
    expect(css).not.toMatch(/(^|[,}\s])(?<!\.m-shell )\.of-parent\s*[,{]/m);
  });
});
