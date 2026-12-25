// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { MantineProvider } from "@mantine/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// Tooltip 的 label 平常只在 hover 時才出現。換成把 label 寫進屬性的版本，才看得到。
vi.mock("@mantine/core", async (orig) => {
  const mod = await orig<typeof import("@mantine/core")>();
  return {
    ...mod,
    Tooltip: ({ label, children }: { label: string; children: unknown }) => (
      <span data-tip-label={label}>{children as never}</span>
    ),
  };
});
import type { Box, Task } from "../../shared/model.ts";
import { deriveSeverity, type SeverityLevel } from "../../shared/severity.ts";
import type { BlockView } from "../../shared/waiting-on.ts";
import { ageShort } from "../state/AgeBadge.tsx";
import { MapCard } from "./MapCard.tsx";
import { MapLegend } from "./MapLegend.tsx";

const NOW = "2026-12-04T12:00:00Z";
const HOURS_AGO = (h: number): string => new Date(Date.parse(NOW) - h * 3600_000).toISOString();

function task(
  number: number,
  level: SeverityLevel | null,
  extra: { state?: "running" | "waiting" | "queued"; since?: string | null; title?: string; box?: Box } = {},
): Task {
  return {
    number,
    title: extra.title ?? `任務 ${number}`,
    body: "",
    state: "open",
    status_labels: [],
    kind_labels: [],
    line: { waiting: [] },
    label_events: [],
    place: { box: extra.box ?? "審查關卡", state: extra.state ?? "waiting", since: extra.since ?? HOURS_AGO(9) },
    pulls: [],
    severity: level === null ? deriveSeverity([]) : deriveSeverity([`fac-sev-${level}`]),
  } as unknown as Task;
}

function card(t: Task): HTMLAnchorElement {
  const host = document.createElement("div");
  host.innerHTML = renderToStaticMarkup(
    <MantineProvider withCssVariables={false} withGlobalClasses={false}>
      <MapCard task={t} now={NOW} />
    </MantineProvider>,
  );
  return host.querySelector("a")!;
}

const css = readFileSync(join(import.meta.dirname, "..", "styles.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
function block(selector: string): string {
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m: RegExpExecArray | null;
  let out = "";
  while ((m = re.exec(css)) !== null) {
    if (m[1]!.split(",").map((s) => s.trim()).includes(selector)) out += m[2]!;
  }
  return out;
}

describe("ageShort", () => {
  it("332 天回「332天」、9 小時回「9時」、分鐘回「N分」、讀不懂回「?」", () => {
    const DAY = 24 * 3600_000;
    expect(ageShort(NOW, new Date(Date.parse(NOW) - 332 * DAY).toISOString())).toBe("332天");
    expect(ageShort(NOW, HOURS_AGO(9))).toBe("9時");
    expect(ageShort(NOW, HOURS_AGO(0.5))).toBe("30分");
    expect(ageShort(NOW, null)).toBe("?");
    expect(ageShort(NOW, "不是時間")).toBe("?");
  });
});

describe("MapCard 自動標記", () => {
  const html = (auto?: boolean): HTMLElement => {
    const host = document.createElement("div");
    host.innerHTML = renderToStaticMarkup(
      <MantineProvider withCssVariables={false} withGlobalClasses={false}>
        <MapCard task={task(1, "normal")} now={NOW} {...(auto === undefined ? {} : { auto })} />
      </MantineProvider>,
    );
    return host;
  };
  it("auto 時畫「自動」，沒有圖示", () => {
    const mark = html(true).querySelector("[data-auto-mark]")!;
    expect(mark.textContent).toBe("自動");
    expect(mark.querySelector("svg")).toBeNull();
  });
  it("沒給或 false 不畫", () => {
    expect(html().querySelector("[data-auto-mark]")).toBeNull();
    expect(html(false).querySelector("[data-auto-mark]")).toBeNull();
  });
});

describe("MapCard", () => {
  it("每張卡整張連到 #/task/<編號>，不帶站名，待決定的也一樣", () => {
    expect(card(task(42, "major")).getAttribute("href")).toBe("#/task/42");
    expect(card(task(43, "major", { state: "running" })).getAttribute("href")).toBe("#/task/43");
    expect(card(task(44, "major", { state: "queued" })).getAttribute("href")).toBe("#/task/44");
  });

  it("整張是連結，卡片上沒有 title 屬性，全文在 aria-label", () => {
    const long = "很長的標題".repeat(30);
    const a = card(task(42, "major", { title: long }));
    expect(a.hasAttribute("title")).toBe(false);
    expect(a.getAttribute("aria-label")).toBe(`#42 ${long}，重大`);
  });

  it("#編號是 Mantine Code；標題是 truncate 的 Text，miw 是 0，不再有 .mc-title", () => {
    const a = card(task(42, "major", { title: "短" }));
    const no = a.querySelector(".mc-head code");
    expect(no?.textContent).toBe("#42");
    expect(no?.className).toContain("mantine-Code-root");
    const title = a.querySelector("[data-title]")!;
    expect(title.textContent).toBe("短");
    expect(title.className).toContain("mantine-Text-root");
    expect(title.getAttribute("data-truncate")).toBe("end");
    expect(title.getAttribute("style") ?? "").toMatch(/min-width/);
    expect(a.querySelector(".mc-title")).toBeNull();
  });

  it("等待時間帶等寬數字 class", () => {
    expect(card(task(1, "normal", { state: "waiting" })).querySelector(".mc-age")!.classList.contains("tabular-nums")).toBe(true);
  });

  it("Tooltip 的 label 與 aria-label 同字串，含等級名；標題為空時是 #編號，等級名", () => {
    const labelOf = (t: Task): string | null => {
      const host = document.createElement("div");
      host.innerHTML = renderToStaticMarkup(
        <MantineProvider withCssVariables={false} withGlobalClasses={false}>
          <MapCard task={t} now={NOW} />
        </MantineProvider>,
      );
      return host.querySelector("[data-tip-label]")?.getAttribute("data-tip-label") ?? null;
    };
    const cases: [SeverityLevel | null, string][] = [
      ["major", "重大"],
      ["important", "重要"],
      ["notice", "留意"],
      ["normal", "一般"],
      [null, "還沒分級"],
    ];
    for (const [l, name] of cases) {
      const t = task(7, l, { title: "標題" });
      expect(labelOf(t)).toBe(`#7 標題，${name}`);
      expect(labelOf(t)).toBe(card(t).getAttribute("aria-label"));
      expect(labelOf(task(8, l, { title: "" }))).toBe(`#8，${name}`);
      expect(card(task(8, l, { title: "" })).getAttribute("aria-label")).toBe(`#8，${name}`);
    }
  });

  it("第一行依序是狀態圖示、#編號、等待時間", () => {
    const a = card(task(42, null));
    const head = a.querySelector(".mc-head")!;
    const kids = [...head.children];
    expect(kids).toHaveLength(3);
    expect(kids[0]!.classList.contains("state-icon")).toBe(true);
    expect(kids[1]!.textContent).toBe("#42");
    expect(kids[2]!.textContent).toBe("9時");
    expect(a.querySelector("[data-title]")!.textContent).toBe("任務 42");
  });

  it("任何等級（含還沒分級）都沒有 .mc-sev 圖示；還沒分級靠 bar-unrated 色條", () => {
    for (const l of ["major", "important", "notice", "normal", null] as const) {
      expect(card(task(1, l)).querySelector(".mc-sev")).toBeNull();
    }
    expect(card(task(1, null)).classList.contains("bar-unrated")).toBe(true);
  });

  it("等級名在 aria-label", () => {
    expect(card(task(1, "important")).getAttribute("aria-label")).toContain("重要");
    expect(card(task(1, null)).getAttribute("aria-label")).toContain("還沒分級");
  });

  it("只有 waiting 的卡片有等待時間，等待時間帶色階 class", () => {
    expect(card(task(1, "normal", { state: "running" })).querySelector(".mc-age")).toBeNull();
    expect(card(task(1, "normal", { state: "queued" })).querySelector(".mc-age")).toBeNull();
    expect(card(task(1, "normal", { state: "waiting", since: HOURS_AGO(30) })).querySelector(".mc-age.age-dark")).not.toBeNull();
    expect(card(task(1, "normal", { state: "waiting", since: HOURS_AGO(5) })).querySelector(".mc-age.age-orange")).not.toBeNull();
    expect(card(task(1, "normal", { state: "waiting", since: HOURS_AGO(1) })).querySelector(".mc-age.age-gray")).not.toBeNull();
  });

  it("異常框、等待中的卡片不畫等待時間，沒有「?」，標題與編號還在", () => {
    for (const since of [null, HOURS_AGO(9)]) {
      const el = card(task(7, "normal", { box: "異常", state: "waiting", since, title: "壞掉的任務" }));
      expect(el.querySelector(".mc-age")).toBeNull();
      expect(el.textContent).not.toContain("?");
      expect(el.textContent).not.toContain("？");
      expect(el.textContent).toContain("#7");
      expect(el.querySelector("[data-title]")!.textContent).toBe("壞掉的任務");
    }
  });

  it("非異常框、等待中的卡片照舊畫等待時間", () => {
    expect(card(task(1, "normal", { box: "審查關卡", state: "waiting" })).querySelector(".mc-age")).not.toBeNull();
  });

  it("五種等級的色條 class 各不相同", () => {
    const levels: (SeverityLevel | null)[] = ["major", "important", "notice", "normal", null];
    const bars = levels.map((l) => [...card(task(1, l)).classList].find((c) => c.startsWith("bar-")));
    expect(bars.every((b) => b !== undefined)).toBe(true);
    expect(new Set(bars).size).toBe(5);
  });

  it("色條 4px；樣式檔沒有 .mc-title 與兩行截斷", () => {
    expect(css).not.toContain(".mc-title");
    expect(css).not.toContain("line-clamp: 2");
    expect(block(".map-card")).toMatch(/border-left:\s*4px/);
  });

  it("舊的框內任務列規則與圖例規則已拿掉", () => {
    expect(css).not.toMatch(/\.map-box \.task-link/);
    expect(css).not.toMatch(/\.task-link\.compact/);
    expect(css).not.toMatch(/\.legend-(waiting|running|anomaly)/);
  });
});

describe("MapCard 左上角依分類挑圖示", () => {
  const cardWith = (t: Task, view?: BlockView): HTMLElement => {
    const host = document.createElement("div");
    host.innerHTML = renderToStaticMarkup(
      <MantineProvider withCssVariables={false} withGlobalClasses={false}>
        <MapCard task={t} now={NOW} view={view} />
      </MantineProvider>,
    );
    return host.firstElementChild as HTMLElement;
  };
  const queued = (n: number): Task => task(n, "normal", { state: "queued" });
  const WAITING: BlockView = { kind: "waiting", blockers: [{ number: 9, via: "blocked-by", state: "running", waitingFor: [] } as never] };
  const headFirst = (el: HTMLElement): Element => el.querySelector(".mc-head")!.children[0]!;

  it("等待中：左上角是沙漏、「等待中」那行沒有 svg、aria-label 結尾是「，等待中」", () => {
    const el = cardWith(queued(1), WAITING);
    expect(headFirst(el).classList.contains("holding")).toBe(true);
    // 「等待中」那行自己沒有圖示；svg 只在擋住者的狀態圖示裡。
    expect(el.querySelectorAll(".mc-block svg")).toHaveLength(el.querySelectorAll(".mc-blocker-item svg").length);
    expect(el.querySelector("a.mc-main")!.getAttribute("aria-label")!.endsWith("，等待中")).toBe(true);
  });

  it("關聯未知：左上角是斷開的連結、不是時鐘、aria-label 結尾是「，關聯未知」", () => {
    const el = cardWith(queued(2), { kind: "unknown", reason: "x" });
    expect(headFirst(el).classList.contains("unlinked")).toBe(true);
    expect(el.querySelector(".state-icon.queued")).toBeNull();
    expect(el.getAttribute("aria-label")!.endsWith("，關聯未知")).toBe(true);
  });

  it("一般待派工、關係還沒讀、沒給 view：是時鐘，整張卡沒有 holding，aria-label 不變", () => {
    for (const view of [{ kind: "free" } as BlockView, { kind: "pending" } as BlockView, undefined]) {
      const el = cardWith(queued(3), view);
      expect(headFirst(el).classList.contains("queued")).toBe(true);
      expect(el.querySelector(".holding")).toBeNull();
      expect(el.classList.contains("holding")).toBe(false);
      expect(el.getAttribute("aria-label")).toBe("#3 任務 3，一般");
    }
  });

  it("進行中與待決定不受 view 影響", () => {
    for (const s of ["running", "waiting"] as const) {
      const el = cardWith(task(4, "normal", { state: s }), { kind: "unknown", reason: "x" });
      expect(headFirst(el).classList.contains(s)).toBe(true);
      expect(el.getAttribute("aria-label")).toBe("#4 任務 4，一般");
    }
  });

  it("等待中的卡，第一行順序仍是狀態圖示、#編號", () => {
    const kids = [...cardWith(queued(5), WAITING).querySelector(".mc-head")!.children];
    expect(kids[0]!.classList.contains("state-icon")).toBe(true);
    expect(kids[1]!.textContent).toBe("#5");
  });
});

describe("MapCard 擋住者的狀態圖示", () => {
  const blk = (number: number, state: string, via = "blocked-by"): never => ({ number, via, state, waitingFor: [] }) as never;
  const render = (blockers: never[]): HTMLElement => {
    const host = document.createElement("div");
    host.innerHTML = renderToStaticMarkup(
      <MantineProvider withCssVariables={false} withGlobalClasses={false}>
        <MapCard task={task(1, "normal", { state: "queued" })} now={NOW} view={{ kind: "waiting", blockers }} />
      </MantineProvider>,
    );
    return host.firstElementChild as HTMLElement;
  };

  it("三個擋住者：每個 #N 前面有一個 role=img 的圖示，aria-label 與 title 是狀態字，連結不變", () => {
    const el = render([blk(10, "running"), blk(11, "waiting"), blk(12, "queued")]);
    const icons = [...el.querySelectorAll(".mc-block .state-icon")];
    expect(icons.map((i) => i.getAttribute("role"))).toEqual(["img", "img", "img"]);
    expect(icons.map((i) => i.getAttribute("aria-label"))).toEqual(["進行中", "待決定", "待派工"]);
    expect(icons.map((i) => i.getAttribute("title"))).toEqual(["進行中", "待決定", "待派工"]);
    const links = [...el.querySelectorAll("a.mc-blocker")];
    expect(links.map((a) => a.getAttribute("href"))).toEqual(["#/task/10", "#/task/11", "#/task/12"]);
    for (const [i, a] of links.entries()) expect(a.previousElementSibling).toBe(icons[i]);
  });

  it("unlinked 的圖示 aria-label 是「關聯未知」；holding 是「等待中」", () => {
    const el = render([blk(10, "unlinked"), blk(11, "holding")]);
    const labels = [...el.querySelectorAll(".mc-block .state-icon")].map((i) => i.getAttribute("aria-label"));
    expect(labels).toEqual(["關聯未知", "等待中"]);
  });

  it("四個以上：「＋N」的 title 逐筆列出編號與狀態字，圖示只畫前三個", () => {
    const el = render([blk(10, "running"), blk(11, "waiting"), blk(12, "queued"), blk(13, "holding"), blk(14, "unlinked")]);
    expect(el.querySelectorAll(".mc-block .state-icon")).toHaveLength(3);
    expect(el.querySelector(".mc-more")!.getAttribute("title")).toBe("#13 等待中 #14 關聯未知");
  });

  it("不發請求；行數不變（mc-head、標題、mc-block）", () => {
    const spy = vi.spyOn(globalThis, "fetch");
    const el = render([blk(10, "running"), blk(11, "waiting"), blk(12, "queued")]);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
    expect(el.querySelectorAll(".mc-head")).toHaveLength(1);
    expect(el.querySelectorAll("[data-title]")).toHaveLength(1);
    expect(el.querySelectorAll(".mc-block")).toHaveLength(1);
  });

  it("圖示與編號同一行：.mc-blocker-item 不換行內部，樣式檔有規則", () => {
    expect(block(".mc-blocker-item")).toMatch(/white-space:\s*nowrap/);
  });
});

describe("MapCard 母任務在等子任務", () => {
  const child = (number: number, state: string): never => ({ number, state, waitingFor: [] }) as never;
  const render = (view: BlockView): HTMLElement => {
    const host = document.createElement("div");
    host.innerHTML = renderToStaticMarkup(
      <MantineProvider withCssVariables={false} withGlobalClasses={false}>
        <MapCard task={task(1, "normal", { state: "queued", box: "規格" })} now={NOW} view={view} />
      </MantineProvider>,
    );
    return host.firstElementChild as HTMLElement;
  };
  const line = (el: HTMLElement): string => el.querySelector(".mc-block")!.textContent!.replace(/\s+/g, " ").trim();

  it("children：寫「等待子任務」加編號，每個編號是連結，前面有狀態圖示", () => {
    const el = render({ kind: "children", open: [child(10, "running"), child(11, "queued")], more: 0 });
    expect(line(el)).toBe("等待子任務 #10 #11");
    expect(el.querySelector(".mc-block")!.getAttribute("data-block")).toBe("children");
    const links = [...el.querySelectorAll("a.mc-blocker")];
    expect(links.map((a) => a.getAttribute("href"))).toEqual(["#/task/10", "#/task/11"]);
    const icons = [...el.querySelectorAll(".mc-block .state-icon")].map((i) => i.getAttribute("aria-label"));
    expect(icons).toEqual(["進行中", "待派工"]);
  });

  it("children：more 大於 0 寫「另 N 筆」", () => {
    const el = render({ kind: "children", open: [child(10, "running"), child(11, "queued"), child(12, "queued")], more: 7 });
    expect(el.querySelector(".mc-more")!.textContent!.trim()).toBe("另 7 筆");
    expect(render({ kind: "children", open: [child(10, "running")], more: 0 }).querySelector(".mc-more")).toBeNull();
  });

  it("children：停在待裁決的子任務旁邊不寫來源，只留圖示；連結的 title 仍寫狀態文字", () => {
    const el = render({ kind: "children", open: [child(11, "waiting")], more: 0 });
    expect(el.querySelector(".mc-owner")).toBeNull();
    expect(line(el)).toBe("等待子任務 #11");
    expect(el.querySelector(".mc-block .state-icon")).not.toBeNull();
    expect(el.querySelector("a.mc-blocker")!.getAttribute("title")).toBe("#11 待決定");
  });

  it("children：母任務自己的狀態是等待中，不是待決定", () => {
    const el = render({ kind: "children", open: [child(11, "waiting")], more: 0 });
    expect(el.classList.contains("holding")).toBe(true);
    expect(el.querySelector(".mc-head > .state-icon")!.classList.contains("holding")).toBe(true);
    expect(el.querySelector("a.mc-main")!.getAttribute("aria-label")!.endsWith("，等待中")).toBe(true);
    expect(el.querySelector(".mc-age")).toBeNull();
  });

  it("children：不發請求，行數與擋住者那一種一樣（mc-head、標題、mc-block 各一）", () => {
    const spy = vi.spyOn(globalThis, "fetch");
    const el = render({ kind: "children", open: [child(10, "running")], more: 0 });
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
    expect(el.querySelectorAll(".mc-head")).toHaveLength(1);
    expect(el.querySelectorAll(".mc-block")).toHaveLength(1);
  });

  it("spawning：寫「等待規格站補開子任務 N/M」，不寫「等待子任務」", () => {
    const el = render({ kind: "spawning", got: 2, blocks: 4 });
    expect(line(el)).toBe("等待規格站補開子任務 2/4");
    expect(line(el)).not.toContain("等待子任務");
  });

  it("merging：寫「子任務都關了，等合併」", () => {
    expect(line(render({ kind: "merging" }))).toBe("子任務都關了，等合併");
  });

  it("unknown 寫讀取失敗，不畫成沒有在等", () => {
    expect(line(render({ kind: "unknown", reason: "x" }))).toBe("關聯讀取失敗");
  });

  it("spawning 與 merging 的卡片左上角也是沙漏", () => {
    for (const v of [{ kind: "spawning", got: 1, blocks: 3 }, { kind: "merging" }] as BlockView[]) {
      expect(render(v).querySelector(".mc-head > .state-icon")!.classList.contains("holding")).toBe(true);
    }
  });
});

describe("MapLegend", () => {
  const host = document.createElement("div");
  host.innerHTML = renderToStaticMarkup(<MapLegend />);
  const text = host.textContent ?? "";

  it("三種狀態", () => {
    for (const s of ["進行中", "待決定", "待派工"]) expect(text).toContain(s);
  });

  it("五種色條，class 各不相同", () => {
    const bars = [...host.querySelectorAll(".legend-bar")].map((e) => [...e.classList].find((c) => c.startsWith("bar-")));
    expect(new Set(bars).size).toBe(5);
    for (const n of ["重大", "重要", "留意", "一般", "未分級"]) expect(text).toContain(n);
  });

  it("沒有天與時那一組", () => {
    expect(host.querySelector(".age-badge")).toBeNull();
    expect(text).not.toContain("≥1 天");
  });

  it("不含「異常」與「重大：紫色外框」", () => {
    expect(text).not.toContain("異常");
    expect(text).not.toContain("紫色外框");
  });
});

describe("家族 icon 與標記（card-family-highlight 3.1）", () => {
  function famHost(t: Task, props: Partial<Parameters<typeof MapCard>[0]> = {}): HTMLElement {
    const host = document.createElement("div");
    host.innerHTML = renderToStaticMarkup(
      <MantineProvider withCssVariables={false} withGlobalClasses={false}>
        <MapCard task={t} now={NOW} {...props} />
      </MantineProvider>,
    );
    return host;
  }

  it("沒有 hasFamily 不畫按鈕，卡片維持 <a>", () => {
    const host = famHost(task(7, "normal"));
    expect(host.querySelector("button")).toBeNull();
    expect(host.querySelector(".map-card")!.tagName).toBe("A");
  });

  it("hasFamily 才有按鈕，名稱是「標出 #N 的家族」，不在 <a> 裡，與 a.mc-main 是兄弟", () => {
    const host = famHost(task(7, "normal"), { hasFamily: true });
    const btn = host.querySelector("button.fam-btn")!;
    expect(btn.getAttribute("aria-label")).toBe("標出 #7 的家族");
    expect(btn.closest("a")).toBeNull();
    expect(host.querySelector(".map-card")!.tagName).toBe("DIV");
    expect(btn.previousElementSibling?.matches("a.mc-main")).toBe(true);
    expect(host.querySelector("a.mc-main")!.getAttribute("href")).toContain("7");
  });

  it("pressed 時 aria-pressed 是 true，否則 false", () => {
    expect(famHost(task(7, "normal"), { hasFamily: true, pressed: true }).querySelector(".fam-btn")!.getAttribute("aria-pressed")).toBe("true");
    expect(famHost(task(7, "normal"), { hasFamily: true }).querySelector(".fam-btn")!.getAttribute("aria-pressed")).toBe("false");
  });

  it("標記是文字父、子、兄，aria-label 有完整讀法", () => {
    const read = (m: "parent" | "child" | "sibling"): [string, string] => {
      const el = famHost(task(7, "normal"), { familyMark: m }).querySelector(".fam-mark")!;
      return [el.textContent ?? "", el.getAttribute("aria-label") ?? ""];
    };
    expect(read("parent")).toEqual(["父", "主任務"]);
    expect(read("child")).toEqual(["子", "子任務"]);
    expect(read("sibling")).toEqual(["兄", "同一個主任務的其他子任務"]);
    expect(famHost(task(7, "normal")).querySelector(".fam-mark")).toBeNull();
  });

  it("dimmed 帶 fam-dim，仍是連結", () => {
    const host = famHost(task(7, "normal"), { dimmed: true });
    expect(host.querySelector(".map-card")!.classList.contains("fam-dim")).toBe(true);
    expect(host.querySelector("a")).not.toBeNull();
  });

  it("閃爍中的卡片照樣有按鈕", () => {
    const host = famHost(task(7, "normal"), { hasFamily: true, flash: true });
    expect(host.querySelector(".map-card.flash button.fam-btn")).not.toBeNull();
  });

  it("等待中的卡片也有按鈕，擋住者仍在", () => {
    const view: BlockView = { kind: "waiting", blockers: [{ number: 3, via: "self", box: "實作", state: "running", waitingFor: [] }] };
    const host = famHost(task(7, "normal", { state: "queued" }), { hasFamily: true, view });
    expect(host.querySelector("button.fam-btn")).not.toBeNull();
    expect(host.querySelector(".mc-blocker")).not.toBeNull();
  });

  it("onFamily 被呼叫時帶編號（點按鈕）", async () => {
    const { createRoot } = await import("react-dom/client");
    const { act } = await import("react");
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
    }));
    const calls: number[] = [];
    const el = document.createElement("div");
    document.body.append(el);
    const root = createRoot(el);
    await act(async () => {
      root.render(
        <MantineProvider withCssVariables={false} withGlobalClasses={false}>
          <MapCard task={task(7, "normal")} now={NOW} hasFamily onFamily={(n) => calls.push(n)} />
        </MantineProvider>,
      );
    });
    await act(async () => {
      el.querySelector<HTMLButtonElement>(".fam-btn")!.click();
    });
    expect(calls).toEqual([7]);
    await act(async () => root.unmount());
    el.remove();
    vi.unstubAllGlobals();
  });

  it("三個新 class 的規則不含 background、border、box-shadow", () => {
    for (const sel of [".fam-btn", ".fam-mark", ".fam-dim"]) {
      const body = block(sel);
      expect(body, `${sel} 沒有規則`).not.toBe("");
      expect(body).not.toMatch(/background|border|box-shadow/);
    }
    expect(block(".fam-dim")).not.toMatch(/--flash/);
    expect(block(".fam-dim")).toMatch(/opacity:/);
    expect(block(".fam-dim")).not.toMatch(/pointer-events/);
  });
});

describe("MapCard 規格階段標籤（spec-stage-label 2.1）", () => {
  function stageTask(box: Box, stage: unknown, title = "任務 9"): Task {
    const t = task(9, "normal", { box, title });
    const place = { ...t.place!, ...(stage === undefined ? {} : { spec_stage: stage }) };
    return { ...t, place } as Task;
  }
  function stageHost(t: Task, props: Partial<Parameters<typeof MapCard>[0]> = {}): HTMLElement {
    const host = document.createElement("div");
    host.innerHTML = renderToStaticMarkup(
      <MantineProvider withCssVariables={false} withGlobalClasses={false}>
        <MapCard task={t} now={NOW} {...props} />
      </MantineProvider>,
    );
    return host;
  }
  const label = (host: HTMLElement): string => host.querySelector("[aria-label^='#']")!.getAttribute("aria-label")!;

  it("「規格」框有標籤：畫 span.mc-stage，畫面上只有「<標籤>」，aria-label 仍唸「規格：<標籤>」", () => {
    for (const s of ["需求", "設計", "拆任務"]) {
      const host = stageHost(stageTask("規格", s));
      const el = host.querySelector("span.mc-stage[data-stage]")!;
      expect(el.textContent).toBe(s);
      expect(label(host).endsWith(`，規格：${s}`)).toBe(true);
    }
  });

  it("規格關卡、其他框沒有標籤，aria-label 也沒有", () => {
    for (const box of ["規格關卡", "實作", "待裁決"] as Box[]) {
      const host = stageHost(stageTask(box, "設計"));
      expect(host.querySelector(".mc-stage"), box).toBeNull();
      expect(label(host), box).not.toContain("規格：");
    }
  });

  it("spec_stage 缺、null 都不畫、不出錯", () => {
    for (const s of [undefined, null]) {
      const host = stageHost(stageTask("規格", s));
      expect(host.querySelector(".mc-stage")).toBeNull();
      expect(label(host)).not.toContain("規格：");
    }
  });

  it("在等子任務的卡沒有標籤", () => {
    const view = { kind: "children", open: [{ number: 3, state: "running" }], more: 0 } as unknown as BlockView;
    const host = stageHost(stageTask("規格", null), { view });
    expect(host.querySelector(".mc-stage")).toBeNull();
  });

  it("有家族 icon 的卡也畫，按鈕與編號、等待時間、合併中、自動都在", () => {
    const host = stageHost(stageTask("規格", "需求"), { hasFamily: true, auto: true });
    expect(host.querySelector("div.map-card .mc-stage")!.textContent).toBe("需求");
    expect(host.querySelector("button.fam-btn")).not.toBeNull();
    expect(host.querySelector(".mc-no")!.textContent).toBe("#9");
    expect(host.querySelector(".mc-age")).not.toBeNull();
    expect(host.querySelector("[data-auto-mark]")).not.toBeNull();
  });

  it("沒有 hasFamily 時標籤在 <a> 裡，編號、等待時間仍在", () => {
    const host = stageHost(stageTask("規格", "設計", "很長的標題".repeat(20)));
    expect(host.querySelector("a.map-card .mc-stage")).not.toBeNull();
    expect(host.querySelector(".mc-no")).not.toBeNull();
    expect(host.querySelector(".mc-age")).not.toBeNull();
  });

  it(".mc-stage 有樣式，而且沒有 overflow: hidden 與 text-overflow", () => {
    const b = block(".mc-stage");
    expect(b).not.toBe("");
    expect(b).not.toMatch(/overflow\s*:\s*hidden/);
    expect(b).not.toMatch(/text-overflow/);
  });
});
