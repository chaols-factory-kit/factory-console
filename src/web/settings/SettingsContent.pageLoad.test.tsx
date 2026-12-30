// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { GateSettings, PageLoadEvent } from "../../shared/model.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { Providers } from "../Providers.tsx";
import { SettingsContent, settingsLoadUrl } from "./SettingsContent.tsx";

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

const IDS = ["requirements", "design", "tasks", "review", "verify"];
const stopAll = Object.fromEntries(IDS.map((i) => [i, "stop" as const]));
const SETTINGS: GateSettings = {
  status: "ok",
  gates: IDS.map((id) => ({ id, name: `格-${id}` })),
  presets: [{ id: "engineer", name: "工程師", label: "fac-gate-engineer", gates: stopAll }],
  cells: stopAll,
  task_default: stopAll,
  gate_label: "fac-gate-{gate}-{value}",
  preset: "engineer",
  parallel: 3,
  helpers: [],
  legacy: null,
  factory_sha: "sha1",
  always_stop: [],
  reviewed_label: "fac-gate-reviewed",
  rerun_label: "fac-gate-rerun",
  saveable: true,
};

type Ev = PageLoadEvent<GateSettings>;

function pipe(): { send: (e: Ev) => void; end: () => void; res: Response } {
  const enc = new TextEncoder();
  let ctl!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({ start: (c) => (ctl = c) });
  return {
    send: (e) => ctl.enqueue(enc.encode(`${JSON.stringify(e)}\n`)),
    end: () => ctl.close(),
    res: new Response(body),
  };
}

let calls: string[];
let loadRes: () => Response;
let settingsRes: () => Response;

beforeEach(() => {
  vi.useFakeTimers();
  calls = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      if (url === "/api/glossary") {
        return new Response(
          JSON.stringify({ status: "ok", missing: [], entries: [{ term: "關卡", definition: "d", source: "CONTEXT.md" }] }),
        );
      }
      if (url.startsWith("/api/settings/load")) return loadRes();
      if (url.startsWith("/api/settings")) return settingsRes();
      return new Response("{}", { status: 404 });
    }),
  );
  settingsRes = () => new Response(JSON.stringify(SETTINGS));
});
afterEach(() => {
  expect(cleanupTestRoots()).toBe(0);
  document.body.innerHTML = "";
  vi.useRealTimers();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

async function mount(): Promise<void> {
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(
      <Providers>
        <SettingsContent />
      </Providers>,
    );
  });
}
const tick = (ms: number): Promise<void> =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
const text = (): string => document.body.textContent ?? "";
const screen = (): Element | null => document.querySelector(".loading-screen");

describe("SettingsContent 第一次讀走 /api/settings/load", () => {
  it("visible 前畫占位，超過 1 秒畫讀取畫面（兩項細節、沒有關鍵詞說明），ready 換成內容", async () => {
    const p = pipe();
    loadRes = () => p.res;
    await mount();
    await tick(500);
    expect(document.querySelector(".skel")).not.toBeNull();
    expect(screen()).toBeNull();
    p.send({ type: "run", key: "gates" });
    p.send({ type: "run", key: "factory" });
    await tick(600);
    expect(screen()).not.toBeNull();
    expect(screen()!.classList.contains("compact")).toBe(true);
    expect(document.querySelector(".skel")).toBeNull();
    expect(text()).toContain("正在讀取設定");
    expect(text()).toContain("詳細　0／2");
    await act(async () => document.querySelector<HTMLElement>(".details-toggle")!.click());
    const rows = [...document.querySelectorAll("[data-group=all] [data-key]")].map((r) => r.getAttribute("data-key"));
    expect(rows).toEqual(["gates", "factory"]);
    expect(text()).toContain("關卡設定");
    expect(text()).toContain("工廠設定");
    expect(document.querySelector(".tip")).toBeNull();
    p.send({ type: "done", key: "gates", total: null });
    p.send({ type: "done", key: "factory", total: null });
    p.send({ type: "result", body: SETTINGS });
    p.end();
    await tick(10);
    expect(screen()).toBeNull();
    expect(document.querySelector('input[aria-label="工人數"]')).not.toBeNull();
  });

  it("1 秒內讀完：沒出現過讀取畫面", async () => {
    const p = pipe();
    loadRes = () => p.res;
    await mount();
    p.send({ type: "result", body: SETTINGS });
    p.end();
    await tick(10);
    expect(screen()).toBeNull();
    expect(document.querySelector('input[aria-label="工人數"]')).not.toBeNull();
  });

  it("失敗畫原文，不等 1 秒", async () => {
    const p = pipe();
    loadRes = () => p.res;
    await mount();
    p.send({ type: "run", key: "gates" });
    p.send({ type: "fail", key: "gates", reason: "預覽模擬的讀取失敗" });
    p.end();
    await tick(10);
    expect(screen()!.className).toContain("failed-state");
    expect(text()).toContain("預覽模擬的讀取失敗");
  });

  it("第一次讀只打 /api/settings/load，不打 /api/settings", async () => {
    const p = pipe();
    loadRes = () => p.res;
    await mount();
    p.send({ type: "result", body: SETTINGS });
    p.end();
    await tick(10);
    expect(calls).toEqual(["/api/settings/load"]);
  });

  it("儲存後的重讀走 /api/settings，不回到讀取畫面", async () => {
    const p = pipe();
    loadRes = () => p.res;
    await mount();
    p.send({ type: "result", body: SETTINGS });
    p.end();
    await tick(10);
    // 重讀走原路由
    const { fetchSettings } = await import("./SettingsContent.tsx");
    await act(async () => {
      await fetchSettings();
    });
    expect(calls).toEqual(["/api/settings/load", "/api/settings"]);
    expect(screen()).toBeNull();
  });

  it("手機窄螢幕：讀取畫面沒有橫向捲動寬度的固定寬", async () => {
    const p = pipe();
    loadRes = () => p.res;
    window.innerWidth = 360;
    await mount();
    p.send({ type: "run", key: "gates" });
    await tick(1100);
    const box = document.querySelector<HTMLElement>(".loading-screen .load-box")!;
    expect(box.style.width).toBe("");
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(360);
  });
});

describe("settingsLoadUrl", () => {
  it("只帶三個預覽參數", () => {
    expect(settingsLoadUrl("")).toBe("/api/settings/load");
    expect(settingsLoadUrl("?seed-page-slow=1500&x=1&seed-factory=custom&seed-page-fail=factory")).toBe(
      "/api/settings/load?seed-factory=custom&seed-page-slow=1500&seed-page-fail=factory",
    );
  });
});
