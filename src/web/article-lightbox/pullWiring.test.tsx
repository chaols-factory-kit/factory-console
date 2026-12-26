// @vitest-environment jsdom
// article-image-source 子任務 2：畫任務文字的各個外層都包上來源。
// 用預覽的初始資料：#9782 有 PR #9791，內文、留言、提問、規格都引用它的證據圖；#9783 還沒有 PR。
import { join, resolve } from "node:path";
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { SpecFeature, Task } from "../../shared/model.ts";
import { createApp } from "../../server/app.ts";
import { loadDispatchTable } from "../../server/line/table.ts";
import { dispatchStatePath, readDispatchState } from "../../server/local/dispatch-state.ts";
import { createSeedSource } from "../../server/source/seed.ts";
import { App } from "../App.tsx";
import { SpecDocs } from "../docs/SpecDocs.tsx";
import { MobileAnswer } from "../mobile/MobileAnswer.tsx";
import { MobileTask } from "../mobile/MobileTask.tsx";
import { Providers } from "../Providers.tsx";
import { DesignPreview } from "../task/design/DesignPreview.tsx";
import { TaskPage } from "../task/TaskPage.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { TestShell } from "../testing.tsx";
import { ArticlePullSource, TaskPullsProvider } from "./pullSource.tsx";

let mobile = false;

beforeAll(() => {
  window.matchMedia = ((query: string) => ({
    matches: mobile,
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

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const seedDir = join(ROOT, "seed");
const server = createApp({
  port: 4870,
  repo: "seed/example",
  source: "seed",
  hasCredential: () => false,
  webRoot: "/nonexistent",
  reader: createSeedSource(seedDir),
  line: {
    table: loadDispatchTable(ROOT),
    account: "seed-owner",
    dispatchRecords: () => readDispatchState(dispatchStatePath({ source: "seed", local_path: ROOT, seedDir })),
    traces: () => ({ get: () => [] }),
  },
});
const HOST = { Host: "127.0.0.1:4870" };
const getJson = async <T,>(url: string): Promise<T> => (await (await server.request(url, { headers: HOST })).json()) as T;
const tasks = (await getJson<{ tasks: Task[] }>("/api/tasks")).tasks;
const spec = await getJson<SpecFeature>("/api/specs/image-demo");
const byNumber = (n: number): Task => {
  const t = tasks.find((x) => x.number === n);
  if (t === undefined) throw new Error(`初始資料沒有 #${n}`);
  return t;
};

beforeEach(() => {
  mobile = false;
  window.history.replaceState(null, "", "/");
  window.location.hash = "";
  vi.stubGlobal("fetch", async (input: unknown, init?: RequestInit) => server.request(String(input), { ...init, headers: HOST }));
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  document.head.innerHTML = "";
  vi.unstubAllGlobals();
});

const wait = (ms = 30): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, ms))));

async function mount(node: ReactNode): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(<TestShell>{node}</TestShell>);
  });
  await wait();
  return host;
}

async function mountApp(hash: string): Promise<HTMLElement> {
  window.location.hash = hash;
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(
      <Providers forceColorScheme="light">
        <App />
      </Providers>,
    );
  });
  await wait(200);
  return host;
}

const click = async (el: Element): Promise<void> => {
  await act(async () => void el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })));
  await wait();
};
const img = (host: ParentNode, alt: string): HTMLImageElement | null => host.querySelector<HTMLImageElement>(`img[alt="${alt}"]`);
const srcOf = (host: ParentNode, alt: string): string | null | undefined => img(host, alt)?.getAttribute("src");
const A = "/api/pulls/9791/evidence/shots/list-a.png";
// 站裡收合的步驟全部打開。
const expandSteps = async (host: HTMLElement): Promise<void> => {
  for (const btn of host.querySelectorAll('[data-stepper-round] ~ * button[aria-expanded="false"], .stepper-round-item button[aria-expanded="false"]')) {
    await click(btn);
  }
};

describe("電腦版任務頁", () => {
  const page = (n: number, station: "body" | "triage" | null): ReactNode => <TaskPage number={n} raw={String(n)} tasks={tasks} now="2026-12-05T00:00:00Z" station={station} />;

  it("分辨站的留言載最新 PR 的圖", async () => {
    const host = await mount(page(9782, "triage"));
    await expandSteps(host);
    expect(srcOf(host, "留言的列表 A")).toBe(A);
  });

  it("任務內文載最新 PR 的圖，有放大鈕", async () => {
    const host = await mount(page(9782, "body"));
    expect(srcOf(host, "內文的列表 A")).toBe(A);
    expect(host.querySelectorAll('button[aria-label="放大"]').length).toBeGreaterThan(0);
  });

  it("待裁決的提問載最新 PR 的圖", async () => {
    const host = await mount(page(9782, null));
    expect(srcOf(host, "提問的列表 A")).toBe(A);
  });

  it("沒有 PR 的任務：內文寫圖片未載入，沒有放大鈕", async () => {
    const host = await mount(page(9783, "body"));
    expect(host.textContent).toContain("圖片未載入");
    expect(host.querySelectorAll('img[src^="/api/pulls/"]')).toHaveLength(0);
    expect(host.querySelectorAll('button[aria-label="放大"]')).toHaveLength(0);
  });

  it("設計稿的文件不是任務文字，不從 PR 的證據資料夾找圖", async () => {
    vi.stubGlobal("fetch", async (input: unknown) =>
      String(input).startsWith("/api/design-file") ? new Response("![稿裡的圖](a.png)") : Response.json({ origin: null }),
    );
    const host = await mount(
      <ArticlePullSource pulls={byNumber(9782).pulls}>
        <DesignPreview body={"## 廠主附的設計稿\n\n- 在哪：docs/design/x.md\n"} />
      </ArticlePullSource>,
    );
    await click(host.querySelector("button[aria-expanded]")!);
    expect(host.textContent).toContain("圖片未載入");
    expect(host.querySelectorAll("img")).toHaveLength(0);
  });
});

describe("手機版", () => {
  beforeEach(() => {
    mobile = true;
  });

  const mobileTask = (n: number): ReactNode => (
    <MobileTask
      tasks={tasks}
      number={n}
      raw={String(n)}
      failure={null}
      relations={{ phase: "loading" }}
      relation={undefined}
      repo="seed/example"
      specs={[]}
      now="2026-12-05T00:00:00Z"
      onRetry={() => {}}
    />
  );
  const openBody = async (host: HTMLElement): Promise<void> => {
    const btn = host.querySelector("#m-step-body");
    if (btn !== null && btn.getAttribute("aria-current") !== "true") await click(btn);
  };

  it("任務頁的內文載圖，點圖開光箱", async () => {
    const host = await mount(mobileTask(9782));
    await openBody(host);
    expect(srcOf(host, "內文的列表 A")).toBe(A);
    await click(img(host, "內文的列表 A")!);
    expect(document.querySelector(".ul-lb")).not.toBeNull();
  });

  it("沒有 PR 的任務：任務頁寫圖片未載入", async () => {
    const host = await mount(mobileTask(9783));
    await openBody(host);
    expect(host.textContent).toContain("圖片未載入");
    expect(host.querySelectorAll('button[aria-label="放大"]')).toHaveLength(0);
  });

  it("任務頁分辨站的留言載圖", async () => {
    const host = await mount(mobileTask(9782));
    await click(host.querySelector("#m-step-triage")!);
    expect(srcOf(host, "留言的列表 A")).toBe(A);
  });

  it("回答畫面的內文與提問載圖", async () => {
    const host = await mount(<MobileAnswer task={byNumber(9782)} failure={null} number={9782} />);
    expect(srcOf(host, "內文的列表 A")).toBe(A);
    expect(srcOf(host, "提問的列表 A")).toBe(A);
  });
});

describe("規格文件", () => {
  const docs = (issue: number | null): ReactNode => (
    <TaskPullsProvider tasks={tasks}>
      <SpecDocs feature={{ ...spec, issue }} />
    </TaskPullsProvider>
  );

  it("用規格對應任務的最新 PR", async () => {
    const host = await mount(docs(9782));
    expect(srcOf(host, "規格的列表 A")).toBe(A);
  });

  it.each([null, 123456])("issue 是 %s：圖片未載入", async (issue) => {
    const host = await mount(docs(issue));
    expect(host.textContent).toContain("圖片未載入");
    expect(host.querySelectorAll('img[src^="/api/pulls/"]')).toHaveLength(0);
  });

  it("外層任務的來源不會漏給對不到任務的規格", async () => {
    const host = await mount(
      <ArticlePullSource pulls={byNumber(9782).pulls}>
        <SpecDocs feature={{ ...spec, issue: null }} />
      </ArticlePullSource>,
    );
    expect(host.querySelectorAll('img[src^="/api/pulls/"]')).toHaveLength(0);
  });
});

describe("整個 App 提供任務清單，規格頁查得到任務", () => {
  const until = async (host: HTMLElement): Promise<void> => {
    for (let i = 0; i < 100 && img(host, "規格的列表 A") === null; i++) {
      await expandSteps(host);
      await wait(100);
    }
    expect(srcOf(host, "規格的列表 A"), host.textContent?.slice(0, 1500)).toBe(A);
  };

  it("電腦版任務頁的規格站", async () => {
    await until(await mountApp("#/task/9782/spec/requirements"));
  }, 30_000);

  // 手機的唯讀規格頁。#/m/spec/:name 只在有待核准時才畫文件，這一份三道都核准了。
  it("手機規格頁", async () => {
    mobile = true;
    await until(await mountApp("#/m/specs/image-demo"));
  }, 30_000);
});
