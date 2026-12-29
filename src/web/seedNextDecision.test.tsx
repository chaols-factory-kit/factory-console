// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "../server/app.ts";
import { createLineContext } from "../server/main.ts";
import { createSeedSource } from "../server/source/seed.ts";
import type { LoadEvent, Task } from "../shared/model.ts";
import { stoppedKind } from "../shared/stoppedKind.ts";
import { WithFeed } from "./feedback/WithFeed.tsx";
import { Providers } from "./Providers.tsx";
import { Triage } from "./task/stations/Triage.tsx";
import { cleanupTestRoots, createTestRoot } from "./testRoots.ts";

// next-decision-all-sends 子任務 1：後面幾筆驗證要用的預覽情境。
const ROOT = resolve(import.meta.dirname, "..", "..");
const HOST = "127.0.0.1:4877";

const app = (source: "seed" | "github" = "seed") =>
  createApp({
    port: 4877,
    repo: "a/b",
    source,
    hasCredential: () => false,
    webRoot: "/nonexistent",
    reader: createSeedSource(join(ROOT, "seed")),
    line: createLineContext({ source: "seed", local_path: ROOT }, ROOT),
  });

const get = (path: string, source?: "seed" | "github") => app(source).request(path, { headers: { Host: HOST } });

async function events(path: string, source?: "seed" | "github"): Promise<LoadEvent[]> {
  const text = await (await get(path, source)).text();
  return text.split("\n").filter((l) => l !== "").map((l) => JSON.parse(l) as LoadEvent);
}

async function task(number: number): Promise<Task> {
  const res = await get(`/api/tasks/${number}`);
  expect(res.status, `seed 沒有 #${number}`).toBe(200);
  return (await res.json()) as Task;
}

const json = <T,>(path: string): T => JSON.parse(readFileSync(join(ROOT, path), "utf8")) as T;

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

describe("seed 的 #9950、#9951", () => {
  it("#9950 是停下來的樣子，而且帶 fac-gate-rerun", async () => {
    const t = await task(9950);
    expect(t.place?.box).toBe("實作");
    expect(t.status_labels).toEqual(["fac-ready"]);
    expect(t.gate_labels).toContain("fac-gate-rerun");
    expect(t.waiting_note?.code).toBe("worker-failed");
    expect(stoppedKind(t)).toBe("failed");
  });

  it("#9951 在分辨站、工人失敗，中欄有「重新派工」與「判定不做」", async () => {
    const t = await task(9951);
    expect(t.place?.box).toBe("分辨");
    expect(t.status_labels).toEqual(["fac-triage"]);
    expect(t.waiting_note?.code).toBe("worker-failed");

    vi.stubGlobal("fetch", async () => new Response("{}"));
    const host = document.createElement("div");
    document.body.append(host);
    const root = createTestRoot(host);
    await act(async () => {
      root.render(
        <Providers>
          <WithFeed>
            <Triage task={t} />
          </WithFeed>
        </Providers>,
      );
    });
    const buttons = [...host.querySelectorAll('[data-part="triage-buttons"] button')].map((b) => b.textContent);
    expect(buttons).toEqual(["重新派工", "判定不做"]);
  });
});

describe("seed 的 gates.json", () => {
  it("預覽那一份有 rerun_label，名稱同工廠那一份", () => {
    const seed = json<{ rerun_label?: string }>("seed/factory/gates.json");
    expect(seed.rerun_label).toBe("fac-gate-rerun");
    expect(seed.rerun_label).toBe(json<{ rerun_label?: string }>(".factory/gates.json").rerun_label);
  });
});

describe("?seed-fail=tasks", () => {
  const MSG = "預覽模擬的讀取失敗";

  it("seed 模式：/api/load 的 tasks 那一類失敗，沒有 ready", async () => {
    const evs = await events("/api/load?seed-fail=tasks");
    expect(evs.filter((e) => e.type === "fail")).toEqual([{ type: "fail", key: "tasks", reason: MSG }]);
    expect(evs.some((e) => e.type === "ready")).toBe(false);
  });

  it("GitHub 模式不理它", async () => {
    const evs = await events("/api/load?seed-fail=tasks", "github");
    expect(evs.filter((e) => e.type === "fail" && e.reason === MSG)).toEqual([]);
    expect(evs.some((e) => e.type === "ready")).toBe(true);
  });

  it("單筆讀取照舊", async () => {
    const res = await get("/api/tasks/9200/load?seed-fail=tasks");
    const text = await res.text();
    expect(res.status).toBe(200);
    expect(text).not.toContain(MSG);
    expect(text).toContain("範例：工人失敗");
  });
});

describe("contract.json：next-decision-all-sends 的預覽情境", () => {
  it("登記四條，各自寫到網址", () => {
    const contract = json<{ preview: { scenarios: { how: string; from: string }[] } }>(".factory/contract.json");
    const mine = contract.preview.scenarios.filter((s) => s.from === "specs/next-decision-all-sends/").map((s) => s.how);
    expect(mine).toHaveLength(4);
    for (const [k, url] of ["#/task/9950", "#/task/9951", "?seed-fail=tasks#/task/9200", "#/m/wont-do/106"].entries()) expect(mine[k]).toContain(url);
  });
});
