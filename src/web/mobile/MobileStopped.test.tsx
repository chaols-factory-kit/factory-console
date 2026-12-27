// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Task } from "../../shared/model.ts";
import { stoppedKind, type StoppedKind } from "../../shared/stoppedKind.ts";
import type { StationKey } from "../../shared/task-stations.ts";
import { WithFeed } from "../feedback/WithFeed.tsx";
import { Providers } from "../Providers.tsx";
import { DraftProvider } from "../task/DraftStore.tsx";
import { StoppedScene } from "../task/stopped/StoppedScene.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { MobileStopped } from "./MobileStopped.tsx";

const flag = vi.hoisted(() => ({ showcase: false }));
vi.mock("../showcase/flag.ts", () => ({
  get SHOWCASE() {
    return flag.showcase;
  },
}));

const NOTE = "<!-- fac-station: dispatch -->";
const NOW = "2026-12-24T10:29:00Z";
const CODE: Record<string, string> = { failed: "worker-failed", stopped: "worker-stopped", stuck: "advanced-stuck" };
const KINDS: StoppedKind[] = ["failed", "stopped", "stuck", "cut"];
const LOOK_BACK = "回電腦看執行紀錄，確認工人有沒有做。";

function task(kind: StoppedKind, opts: { output?: string | null; running?: boolean } = {}): Task {
  const output = opts.output === undefined ? "Error: 無法讀取" : opts.output;
  const body =
    kind === "cut"
      ? [NOTE, "派工：實作站的工人連續 3 次跑到一半被砍掉，不再重派。"]
      : [NOTE, "派工：工人結束，結束碼 1。", ...(output === null ? [] : ["", "~~~~text", output, "~~~~"])];
  return {
    number: 7,
    title: "t",
    body: "內文",
    state: "open",
    status_labels: [kind === "cut" ? "fac-needs-decision" : "fac-ready"],
    line: {
      current: "實作",
      stations: [{ station: "實作", visited: true, comments: [{ body: body.join("\n"), at: "2026-12-24T09:12:00Z" }] }],
    },
    place: { box: kind === "cut" ? "待裁決" : "實作", state: opts.running === true ? "running" : "waiting", since: null, ...(kind === "cut" ? { stopped_from: "實作" } : {}) },
    waiting_note: kind === "cut" ? { code: "needs-decision", reason: "待裁決" } : { code: CODE[kind], reason: "工人結束" },
    pulls: [],
  } as unknown as Task;
}

beforeAll(() => {
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false })) as typeof window.matchMedia;
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  globalThis.ResizeObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
});

afterEach(() => {
  flag.showcase = false;
  vi.unstubAllGlobals();
  vi.useRealTimers();
  cleanupTestRoots();
  document.body.innerHTML = "";
});

async function mount(node: ReactNode): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(
      <Providers>
        <WithFeed>
          <DraftProvider>{node}</DraftProvider>
        </WithFeed>
      </Providers>,
    );
  });
  return host;
}

const draw = (t: Task, kind: StoppedKind, stationKey: StationKey = "implement"): Promise<HTMLElement> =>
  mount(<MobileStopped task={t} kind={kind} stationKey={stationKey} now={NOW} />);

const part = (host: HTMLElement, name: string): HTMLElement | null => host.querySelector<HTMLElement>(`[data-part="${name}"]`);
const steps = (host: HTMLElement): string[] => [...part(host, "stopped-todo")!.querySelectorAll("li")].map((li) => li.textContent!);
const rerunBtn = (host: HTMLElement): HTMLButtonElement => part(host, "rerun")!.querySelector("button")!;
const toggle = (host: HTMLElement): HTMLButtonElement => part(host, "stopped-output")!.querySelector("button")!;
const press = async (b: HTMLButtonElement): Promise<void> => {
  await act(async () => b.click());
};
const reply = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });

describe("MobileStopped：字跟電腦版一字不差", () => {
  for (const kind of KINDS) {
    it(`${kind}：字頭、標題、副標、要你做什麼`, async () => {
      const t = task(kind);
      expect(stoppedKind(t)).toBe(kind);
      const desktop = await mount(<StoppedScene task={t} kind={kind} now={NOW} history={undefined} />);
      const mobile = await draw(t, kind);
      for (const name of ["stopped-head", "stopped-title", "stopped-subtitle", "stopped-todo"]) {
        expect(part(mobile, name)!.textContent, name).toBe(part(desktop, name)!.textContent);
      }
      expect(part(mobile, "stopped-head")!.textContent).toContain("實作站 · ");
      expect(part(mobile, "stopped-head")!.textContent).toContain("貼上 · 等了 1 小時");
    });

    it(`${kind}：由上到下是字頭、標題、副標、最後的輸出、要你做什麼、重新派工`, async () => {
      const host = await draw(task(kind), kind);
      const names = ["stopped-head", "stopped-title", "stopped-subtitle", ...(kind === "cut" ? [] : ["stopped-output"]), "stopped-todo", "rerun"];
      const all = [...host.querySelectorAll("*")];
      const at = names.map((n) => all.indexOf(part(host, n)!));
      expect(at).not.toContain(-1);
      expect([...at].sort((a, b) => a - b)).toEqual(at);
    });
  }

  it("工人失敗與連續被砍掉畫紅線，另兩種黃線", async () => {
    for (const kind of KINDS) {
      const host = await draw(task(kind), kind);
      const red = part(host, "stopped-title")!.className.split(" ").length > 1;
      expect(red, kind).toBe(kind === "failed" || kind === "cut");
    }
  });
});

describe("MobileStopped：最後的輸出", () => {
  it("預設收起、按一次展開、再按收起", async () => {
    const host = await draw(task("failed"), "failed");
    expect(part(host, "stopped-output-text")).toBeNull();
    expect(toggle(host).textContent).toBe("最後的輸出（點開看全文）");
    await press(toggle(host));
    expect(part(host, "stopped-output-text")!.textContent).toBe("Error: 無法讀取");
    await press(toggle(host));
    expect(part(host, "stopped-output-text")).toBeNull();
  });

  it("沒有輸出整格不畫", async () => {
    const host = await draw(task("failed", { output: null }), "failed");
    expect(part(host, "stopped-output")).toBeNull();
  });

  it("輸出是文字節點，不當 Markdown 或 HTML", async () => {
    const raw = "<img src=x onerror=alert(1)> **粗** [連結](http://example.com)";
    const host = await draw(task("failed", { output: raw }), "failed");
    await press(toggle(host));
    const pre = part(host, "stopped-output-text")!;
    expect(pre.textContent).toBe(raw);
    expect(pre.children).toHaveLength(0);
    expect(host.querySelector("img, a, strong")).toBeNull();
  });
});

describe("MobileStopped：標籤沒變的第 1 步", () => {
  it("停在實作站照原字", async () => {
    const host = await draw(task("stuck"), "stuck", "implement");
    expect(steps(host)[0]).toBe("看執行紀錄，確認工人有沒有做。");
  });

  it("停在別的站，只換第 1 步", async () => {
    for (const key of ["spec", "review", "verify", "ship"] as const) {
      const host = await draw(task("stuck"), "stuck", key);
      expect(steps(host), key).toHaveLength(3);
      expect(steps(host)[0], key).toBe(LOOK_BACK);
      expect(steps(host)[1], key).toBe("有做：自己換標籤。");
    }
  });

  it("另外三種在別的站不換字", async () => {
    for (const kind of ["failed", "stopped", "cut"] as const) {
      const host = await draw(task(kind), kind, "review");
      expect(steps(host).join(""), kind).not.toContain(LOOK_BACK);
    }
  });
});

describe("MobileStopped：重新派工", () => {
  it("工人正在跑不畫", async () => {
    const host = await draw(task("failed", { running: true }), "failed");
    expect(part(host, "rerun")).toBeNull();
    expect(part(host, "stopped-todo")).not.toBeNull();
  });

  it("展示版不畫", async () => {
    flag.showcase = true;
    const host = await draw(task("failed"), "failed");
    expect(part(host, "rerun")).toBeNull();
    expect(part(host, "stopped-todo")).not.toBeNull();
  });

  it("按下去打 rerun 路由，帶畫面上的狀態標籤，送出中停用", async () => {
    let release: (r: Response) => void = () => {};
    const f = vi.fn((_url: string, _init?: RequestInit) => new Promise<Response>((res) => (release = res)));
    vi.stubGlobal("fetch", f);
    const host = await draw(task("cut"), "cut");
    await press(rerunBtn(host));
    expect(f).toHaveBeenCalledTimes(1);
    expect(f.mock.calls[0]![0]).toBe("/api/tasks/7/rerun");
    expect(f.mock.calls[0]![1]!.method).toBe("POST");
    expect(JSON.parse(String(f.mock.calls[0]![1]!.body))).toEqual({ seen: ["fac-needs-decision"] });
    expect(rerunBtn(host).disabled).toBe(true);
    await act(async () => release(reply({ ok: true })));
    expect(rerunBtn(host).textContent).toContain("已重新派工");
  });

  it("送出失敗：按鈕下面寫原因，不寫已重新派工", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply({ ok: false, error: "沒有憑證，按鈕不會送出" })));
    const host = await draw(task("failed"), "failed");
    await press(rerunBtn(host));
    expect(part(host, "rerun-error")!.textContent).toBe("沒有憑證，按鈕不會送出");
    expect(host.textContent).not.toContain("已重新派工");
    expect(rerunBtn(host).disabled).toBe(false);
  });

  it("請求預算：掛上再讓時鐘走 60 秒 0 次，按一次剛好 1 次", async () => {
    vi.useFakeTimers();
    const f = vi.fn(async () => reply({ ok: true }));
    vi.stubGlobal("fetch", f);
    const host = await draw(task("failed"), "failed");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(f).toHaveBeenCalledTimes(0);
    await press(rerunBtn(host));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(f).toHaveBeenCalledTimes(1);
  });
});

describe("MobileStopped：樣式表", () => {
  it("最後的輸出的開關高 44px，長的字折行", () => {
    const css = readFileSync("src/web/mobile/MobileStopped.module.css", "utf8");
    expect(css).toMatch(/\[data-part="stopped-output"\] button\s*\{[^}]*min-height:\s*44px/);
    expect(css).toMatch(/\.stopped\s*\{[^}]*overflow-wrap:\s*anywhere/);
  });
});
