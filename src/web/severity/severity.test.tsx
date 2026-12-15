// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Box, Task } from "../../shared/model.ts";
import { deriveSeverity, type SeverityLevel, type SeverityView } from "../../shared/severity.ts";
import { Header } from "../decide/Header.tsx";
import { compareSince, PipelineMap, sortInBox } from "../map/PipelineMap.tsx";
import { TaskLink } from "../map/StationList.tsx";
import { Providers } from "../Providers.tsx";
import { computeCards } from "../standing/cells.ts";
import { StatusRow } from "../standing/StatusRow.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { SeverityBadge } from "./SeverityBadge.tsx";

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const NOW = "2026-01-10T12:00:00Z";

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
  vi.unstubAllGlobals();
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  document.head.innerHTML = "";
});

const sev = (level: SeverityLevel | null): SeverityView =>
  level === null ? deriveSeverity([]) : deriveSeverity([`fac-sev-${level}`]);

function task(
  number: number,
  level: SeverityLevel | null,
  extra: { box?: Box; state?: "running" | "waiting" | "queued"; since?: string | null; closed?: boolean; severity?: SeverityView; title?: string } = {},
): Task {
  return {
    number,
    title: extra.title ?? `任務 ${number}`,
    body: "",
    state: extra.closed ? "closed" : "open",
    status_labels: [],
    kind_labels: [],
    line: { waiting: [] },
    label_events: [],
    place: extra.closed ? null : { box: extra.box ?? "審查關卡", state: extra.state ?? "waiting", since: extra.since ?? null },
    pulls: [],
    severity: extra.severity ?? sev(level),
  } as unknown as Task;
}

async function mount(node: React.ReactNode): Promise<HTMLElement> {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(<Providers>{node}</Providers>);
  });
  return host;
}

describe("SeverityBadge", () => {
  it("五種輸入各渲染出不同的文字，每一種都有文字", async () => {
    const texts: string[] = [];
    for (const l of ["major", "important", "notice", "normal", null] as const) {
      const host = await mount(<SeverityBadge severity={sev(l)} />);
      texts.push(host.querySelector(".sev")?.textContent ?? "");
      document.body.innerHTML = "";
    }
    expect(new Set(texts).size).toBe(5);
    expect(texts.every((t) => t.length > 0)).toBe(true);
    expect(texts[0]).toContain("重大");
    expect(texts[4]).toContain("還沒分級");
  });

  it("重大、重要、留意、一般的徽章不含 svg，文字是等級名；還沒分級含問號 svg", async () => {
    const badge = async (l: SeverityLevel | null): Promise<Element> => {
      document.body.innerHTML = "";
      const host = await mount(<SeverityBadge severity={sev(l)} />);
      return host.querySelector(".sev")!;
    };
    for (const [l, name] of [["major", "重大"], ["important", "重要"], ["notice", "留意"], ["normal", "一般"]] as const) {
      const el = await badge(l);
      expect(el.querySelector("svg"), l).toBeNull();
      expect(el.textContent?.trim(), l).toBe(name);
    }
    const unrated = await badge(null);
    expect(unrated.querySelector("svg")).not.toBeNull();
    expect(unrated.textContent).toContain("還沒分級");
  });

  it("null 與 normal 的文字與 class 都不同", async () => {
    const a = (await mount(<SeverityBadge severity={sev("normal")} />)).querySelector(".sev")!;
    const an = { t: a.textContent, c: a.className };
    document.body.innerHTML = "";
    const b = (await mount(<SeverityBadge severity={sev(null)} />)).querySelector(".sev")!;
    expect(b.textContent).not.toBe(an.t);
    expect(b.className).not.toBe(an.c);
  });

  it("矛盾的任務也是還沒分級", async () => {
    const host = await mount(<SeverityBadge severity={deriveSeverity(["fac-sev-normal", "fac-sev-major"])} />);
    expect(host.textContent).toContain("還沒分級");
  });

  it("標籤名稱含 <script>：渲染成純文字，DOM 沒有 script 元素", async () => {
    const view: SeverityView = { level: null, labels: ["<script>alert(1)</script>", "fac-sev-major"], conflict: true };
    const t = task(1, null, { severity: view });
    const host = await mount(<Header task={t} now={NOW} />);
    expect(host.textContent).toContain("<script>alert(1)</script>");
    expect(host.querySelector("script")).toBeNull();
  });
});

describe("sortInBox", () => {
  it("重大排在一般前面，null 最後", () => {
    const list = [task(1, null), task(2, "normal"), task(3, "major"), task(4, "important"), task(5, "notice")];
    expect(list.sort(sortInBox).map((t) => t.number)).toEqual([3, 4, 5, 2, 1]);
  });

  it("同級照現有順序：跑中、等廠主由久到短、排隊、編號", () => {
    const list = [
      task(1, "major", { state: "queued" }),
      task(2, "major", { state: "waiting", since: "2026-01-10T10:00:00Z" }),
      task(3, "major", { state: "waiting", since: "2026-01-09T10:00:00Z" }),
      task(4, "major", { state: "running" }),
    ];
    expect(list.sort(sortInBox).map((t) => t.number)).toEqual([4, 3, 2, 1]);
  });

  it("全部 null 時與只看現有順序一樣", () => {
    const list = [
      task(1, null, { state: "queued" }),
      task(2, null, { since: "2026-01-10T10:00:00Z" }),
      task(3, null, { since: "2026-01-09T10:00:00Z" }),
      task(4, null, { state: "running" }),
    ];
    expect([...list].sort(sortInBox).map((t) => t.number)).toEqual([...list].sort(compareSince).map((t) => t.number));
  });

  it("compareSince 不看等級", () => {
    const a = task(1, "major", { since: "2026-01-10T10:00:00Z" });
    const b = task(2, "normal", { since: "2026-01-09T10:00:00Z" });
    expect([a, b].sort(compareSince).map((t) => t.number)).toEqual([2, 1]);
  });
});

describe("現況列", () => {
  const cell = (host: HTMLElement): HTMLElement => host.querySelector<HTMLElement>('[data-cell="major"]')!;
  const row = (tasks: Task[]): React.ReactNode => <StatusRow tasks={tasks} now={NOW} gaps={[]} />;

  it("待決定卡的下段與其他清單同序：同為要介入時，等級高的在前（decide-auto-mark R2）", async () => {
    const tasks = [
      task(1, "major", { since: "2026-01-10T11:00:00Z" }),
      task(2, "normal", { since: "2026-01-08T12:00:00Z" }),
    ];
    const host = await mount(row(tasks));
    // 沒有設定可用，全部當要介入；下段第一筆是等級最高的那一筆（編號 1，等了 1 時）。
    expect(host.querySelector('[data-cell="waiting"] .status-lower')?.textContent).toContain("1時");
    expect(host.querySelector('[data-cell="waiting"] .status-no')?.textContent).toBe("#1");
  });

  it("重大與重要卡：筆數與下段每一筆，重大在重要前，不含一般、null 與已關掉的", async () => {
    const tasks = [
      task(1, "important", { state: "waiting", since: NOW }),
      task(2, "major", { state: "running" }),
      task(3, null),
      task(4, "major", { closed: true }),
      task(5, "normal"),
      task(6, null, { severity: deriveSeverity(["fac-sev-major", "fac-sev-normal"]) }),
      task(7, "major", { state: "waiting", since: NOW }),
    ];
    const card = cell(await mount(row(tasks)));
    expect(card.textContent).toContain("重大與重要");
    expect(card.querySelector("[data-count]")?.textContent).toBe("3");
    // 第一筆是重大而且待決定的 #7，膠囊寫「決定」。
    expect(card.querySelector(".status-no")?.textContent).toBe("#7");
    expect(card.querySelector(".status-pill")?.textContent).toBe("決定");
    expect(card.querySelector(".status-pos")?.textContent).toBe("1–2/3");
  });

  it("computeCards 第二張卡：重大 2、重要 1、一般 1、沒等級 1、關掉的重大 1，筆數 3，順序正確", () => {
    const tasks = [
      task(1, "important", { state: "waiting", since: "2026-01-01T00:00:00Z" }),
      task(2, "major", { state: "running", since: "2026-01-02T00:00:00Z" }),
      task(3, "normal"),
      task(4, null),
      task(5, "major", { closed: true }),
      task(6, "major", { state: "waiting", since: "2026-01-09T00:00:00Z" }),
    ];
    const card = computeCards(tasks, NOW, null)[1]!;
    expect(card.key).toBe("major");
    expect(card.label).toBe("重大與重要");
    expect(card.count).toBe(3);
    // 重大在前（待決定的 6 在 2 前），重要的 1 最後，即使它等最久。
    expect(card.items.map((i) => i.number)).toEqual([6, 2, 1]);
  });

  it("computeCards 第二張卡：同級同狀態，等最久的在前，再編號小的在前", () => {
    const tasks = [
      task(9, "major", { state: "waiting", since: "2026-01-05T00:00:00Z" }),
      task(8, "major", { state: "waiting", since: "2026-01-05T00:00:00Z" }),
      task(7, "major", { state: "waiting", since: "2026-01-06T00:00:00Z" }),
      task(3, "important", { state: "waiting", since: "2026-01-04T00:00:00Z" }),
    ];
    const card = computeCards(tasks, NOW, null)[1]!;
    expect(card.items.map((i) => i.number)).toEqual([8, 9, 7, 3]);
  });

  it("沒有重大與重要、tasks 為空：數字是 0、下段寫「沒有任務」，卡還在", async () => {
    expect(computeCards([task(1, "normal")], NOW, null)[1]).toMatchObject({ count: 0, items: [] });
    for (const tasks of [[task(1, "normal")], []]) {
      const host = await mount(row(tasks));
      expect(cell(host).querySelector("[data-count]")?.textContent).toBe("0");
      expect(cell(host).querySelector(".status-lower")?.textContent).toBe("沒有任務");
      document.body.innerHTML = "";
    }
  });
});

describe("TaskLink 與產線圖", () => {
  it("任務卡上最高級有文字「重大」，仍是一個 <a>，沒有 button", async () => {
    const host = await mount(<TaskLink task={task(1, "major")} now={NOW} />);
    const links = host.querySelectorAll("a");
    expect(links).toHaveLength(1);
    expect(links[0]!.textContent).toContain("重大");
    expect(host.querySelector("button")).toBeNull();
  });

  it("TaskLink 的去向：待決定到決定頁，其他（進行中、排隊、關掉）到任務頁", async () => {
    const href = async (t: Task): Promise<string | null> => (await mount(<TaskLink task={t} now={NOW} />)).querySelector("a")!.getAttribute("href");
    expect(await href(task(1, "major"))).toBe("#/decide/1");
    expect(await href(task(2, "major", { state: "running" }))).toBe("#/task/2");
    expect(await href(task(3, "major", { state: "queued" }))).toBe("#/task/3");
    expect(await href(task(4, "major", { closed: true }))).toBe("#/task/4");
  });

  it("產線圖：任務卡都沒有等級圖示，還沒分級只靠色條", async () => {
    const host = await mount(<PipelineMap tasks={[task(1, "major", { box: "實作", state: "running" }), task(2, null, { box: "實作", state: "queued" })]} now={NOW} onPick={() => {}} />);
    const chips = [...host.querySelectorAll("[data-box='實作'] .map-card")];
    expect(chips.map((c) => c.querySelector(".mc-sev") !== null)).toEqual([false, false]);
    expect(chips[1]!.classList.contains("bar-unrated")).toBe(true);
  });

  it("styles.css：標示不縮，標題可縮", () => {
    const css = readFileSync(join(ROOT, "src/web/styles.css"), "utf8");
    expect(css).toMatch(/\.sev\s*\{[^}]*flex:\s*none/);
    expect(css).toMatch(/\.task-title\s*\{[^}]*min-width:\s*0/);
  });

  it("styles.css：亮暗兩組各有四個 --sev-*，重大紅、重要橘、留意黃、一般灰", () => {
    const css = readFileSync(join(ROOT, "src/web/styles.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const light = css.match(/:root\s*\{[^}]*--sev-s3:[^}]*\}/)![0];
    const dark = css.match(/:root\[data-mantine-color-scheme="dark"\]\s*\{[^}]*--sev-s3:[^}]*\}/)![0];
    expect(light).toMatch(/--sev-s3:\s*#b80f2e/);
    expect(light).toMatch(/--sev-s2:\s*#ff7a00/);
    expect(light).toMatch(/--sev-s1:\s*#ffcf1a/);
    expect(light).toMatch(/--sev-sub:\s*#59636e/);
    expect(dark).toMatch(/--sev-s3:\s*#f0324b/);
    expect(dark).toMatch(/--sev-s2:\s*#ffa033/);
    expect(dark).toMatch(/--sev-s1:\s*#ffe45c/);
    expect(dark).toMatch(/--sev-sub:\s*#a5adb5/);
  });

  it("styles.css：徽章字色。重大讀 --sev-s3-on，重要與留意是固定深色，留意是黃底", () => {
    const css = readFileSync(join(ROOT, "src/web/styles.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    expect(css).toMatch(/\.sev\.s3\s*\{[^}]*color:\s*var\(--sev-s3-on\)/);
    expect(css).toMatch(/\.sev\.s2\s*\{[^}]*color:\s*#2b1400/);
    expect(css).toMatch(/\.sev\.s1\s*\{[^}]*background:\s*var\(--sev-s1\)[^}]*color:\s*#2b1d00/);
  });
});

describe("詳細頁", () => {
  it("重大：寫出「大範圍」與「難撤銷」", async () => {
    const host = await mount(<Header task={task(1, "major")} now={NOW} />);
    const top = host.querySelector('[data-block="decide-header"]')!.textContent ?? "";
    expect(top).toContain("重大");
    expect(top).toContain("大範圍");
    expect(top).toContain("難撤銷");
  });

  it("矛盾：寫出矛盾的標籤名稱，顯示「還沒分級」", async () => {
    const t = task(1, null, { severity: deriveSeverity(["fac-sev-normal", "fac-sev-major"]) });
    const host = await mount(<Header task={t} now={NOW} />);
    const top = host.querySelector('[data-block="decide-header"]')!.textContent ?? "";
    expect(top).toContain("還沒分級");
    expect(top).toContain("fac-sev-normal");
    expect(top).toContain("fac-sev-major");
  });

  it("沒新增 button：SeverityBadge 原始碼沒有 <button>", () => {
    expect(readFileSync(join(ROOT, "src/web/severity/SeverityBadge.tsx"), "utf8")).not.toMatch(/<button[\s>/]|UnstyledButton/i);
  });
});
