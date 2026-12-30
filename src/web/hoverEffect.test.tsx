// @vitest-environment jsdom
// 滑過去的效果（任務 #3267，原稿 docs/design/link-hover/）。亮的就是會點到的。
// jsdom 沒有滑鼠：把 hover.css 裡的 :hover 換成 [data-h]，在被滑的元素與它的祖先上掛 data-h，再問哪些規則對得到。
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { MantineProvider } from "@mantine/core";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import type { Task } from "../shared/model.ts";
import { deriveSeverity } from "../shared/severity.ts";
import type { BlockView } from "../shared/waiting-on.ts";
import { MapCard } from "./map/MapCard.tsx";
import { StationCard } from "./map/StationDrawer.tsx";

const read = (name: string): string => readFileSync(join(import.meta.dirname, name), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

interface Rule {
  selectors: string[];
  body: string;
}

// 選擇器清單只在最外層的逗號切，:not(a, b) 裡的逗號不切。
function splitSelectors(list: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < list.length; i++) {
    if (list[i] === "(") depth++;
    else if (list[i] === ")") depth--;
    else if (list[i] === "," && depth === 0) {
      out.push(list.slice(from, i));
      from = i + 1;
    }
  }
  out.push(list.slice(from));
  return out.map((s) => s.trim());
}

const parse = (css: string): Rule[] => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ selectors: splitSelectors(m[1]!), body: m[2]! }));

const hoverCss = read("hover.css");
const MEDIA = "@media (hover: hover) {";
const outside = hoverCss.slice(0, hoverCss.indexOf(MEDIA));
const inside = hoverCss.slice(hoverCss.indexOf(MEDIA) + MEDIA.length, hoverCss.lastIndexOf("}"));
const rules = parse(inside);

// 滑在 target 上時，el 吃到哪些宣告。
function lit(el: Element, target: Element): string {
  const chain: Element[] = [];
  for (let n: Element | null = target; n !== null; n = n.parentElement) chain.push(n);
  for (const n of chain) n.setAttribute("data-h", "");
  const out = rules.filter((r) => r.selectors.some((s) => el.matches(s.replaceAll(":hover", "[data-h]")))).map((r) => r.body);
  for (const n of chain) n.removeAttribute("data-h");
  return out.join("\n");
}

const CARD = /background-color:\s*var\(--hover-bg\)[\s\S]*border-top-color/;
const ROW = /background-color:\s*var\(--hover-bg\)/;
const LINK = /color:\s*var\(--hover-link\)[\s\S]*background-color:\s*var\(--hover-link-bg\)[\s\S]*text-decoration-thickness:\s*2px/;

function html(markup: string): HTMLElement {
  const host = document.createElement("div");
  host.innerHTML = markup;
  document.body.append(host);
  return host;
}

const draw = (node: ReactNode): HTMLElement =>
  html(
    renderToStaticMarkup(
      <MantineProvider withCssVariables={false} withGlobalClasses={false}>
        {node}
      </MantineProvider>,
    ),
  );

afterEach(() => {
  document.body.innerHTML = "";
});

const NOW = "2026-01-10T12:00:00Z";
const task = {
  number: 1,
  title: "任務 1",
  body: "",
  state: "open",
  status_labels: [],
  kind_labels: [],
  line: { waiting: [] },
  label_events: [],
  place: { box: "實作", state: "queued", since: null },
  pulls: [],
  severity: deriveSeverity([]),
} as unknown as Task;
const blockers = [9, 10, 11, 12, 13].map((number) => ({ number, via: "blocked-by", state: "running", waitingFor: [] }));
const waiting = { kind: "waiting", blockers } as unknown as BlockView;

const one = (host: HTMLElement, selector: string): Element => {
  const el = host.querySelector(selector);
  if (el === null) throw new Error(`找不到 ${selector}`);
  return el;
};

describe("滑過去的效果只給有滑鼠的裝置", () => {
  it("hover.css 的 :hover 全部在 @media (hover: hover) 裡，main.tsx 在最後匯入它", () => {
    expect(hoverCss).toContain(MEDIA);
    expect(outside).not.toContain(":hover");
    expect(hoverCss.slice(hoverCss.lastIndexOf("}") + 1).trim()).toBe("");
    const imports = [...readFileSync(join(import.meta.dirname, "main.tsx"), "utf8").matchAll(/^import "(\.\/[^"]+\.css)";$/gm)].map((m) => m[1]);
    expect(imports.at(-1)).toBe("./hover.css");
  });

  it("不碰鍵盤外框，也不改版面", () => {
    for (const r of rules) expect(r.body).not.toMatch(/(^|[\s;])(outline|padding|margin|border-width|width|height|font|display)[\w-]*\s*:/);
  });
});

describe("產線圖的卡", () => {
  const card = (): { host: HTMLElement; root: Element } => {
    const host = draw(<MapCard task={task} now={NOW} view={waiting} hasFamily />);
    return { host, root: one(host, ".map-card") };
  };

  it("滑在卡片上（不在連結上）整張亮：本體、「等待」那一行", () => {
    const { host, root } = card();
    for (const s of [".mc-main", "[data-title]", ".mc-block-text"]) expect(lit(root, one(host, s)), s).toMatch(CARD);
  });

  it("滑在編號上只有編號亮，卡片退回原樣", () => {
    const { host, root } = card();
    const link = one(host, ".mc-blocker");
    expect(lit(root, link)).toBe("");
    expect(lit(link, link)).toMatch(LINK);
  });

  it("滑在家族按鈕、「＋N」、擋住者的狀態圖示上，卡片不亮（點了不會進這一筆）", () => {
    const { host, root } = card();
    for (const s of [".fam-btn", ".mc-more", ".mc-blocker-item .state-icon"]) expect(lit(root, one(host, s)), s).toBe("");
  });

  it("沒有擋住者的卡整張是連結，滑上去整張亮", () => {
    const host = draw(<MapCard task={task} now={NOW} />);
    const root = one(host, "a.map-card");
    expect(lit(root, root)).toMatch(CARD);
    expect(lit(root, root)).not.toMatch(LINK);
  });

  it("灰掉的「已送出」卡滑上去不變", () => {
    const host = draw(<MapCard task={task} now={NOW} sent />);
    const root = one(host, ".map-card-sent");
    expect(lit(root, root)).toBe("");
  });

  it("整張卡都點得到：本體的連結鋪滿整張卡，別的能點的東西疊在上面", () => {
    const styles = parse(read("styles.css"));
    const body = (selector: string): string =>
      styles
        .filter((r) => r.selectors.includes(selector))
        .map((r) => r.body)
        .join("\n");
    expect(body(".mc-main::after")).toMatch(/position:\s*absolute/);
    // 手機沒有滑過，點得到的範圍照舊：鋪滿的那一層只給有滑鼠的裝置。
    expect(read("styles.css")).toMatch(/@media \(hover: hover\) \{\s*\.mc-main::after \{/);
    expect(body(".map-card.holding")).toMatch(/position:\s*relative/);
    expect(body(".mc-main > *")).toMatch(/z-index:\s*1/);
    expect(body(".mc-blocker-item")).toMatch(/z-index:\s*1/);
    expect(body(".mc-more[title]")).toMatch(/z-index:\s*1/);
    expect(body(".fam-btn")).toMatch(/z-index:\s*2/);
  });
});

describe("抽屜的卡", () => {
  const card = (): { host: HTMLElement; root: Element } => {
    const host = draw(<StationCard task={task} now={NOW} view={waiting} />);
    return { host, root: one(host, ".station-card") };
  };

  it("滑在卡片上整張亮，包含說明的字", () => {
    const { host, root } = card();
    for (const s of [".sc-main", ".sc-label"]) expect(lit(root, one(host, s)), s).toMatch(CARD);
  });

  it("滑在別的任務的編號上只有編號亮", () => {
    const { host, root } = card();
    const link = one(host, ".sc-ref");
    expect(lit(root, link)).toBe("");
    expect(lit(link, link)).toMatch(LINK);
  });

  it("「主任務」的編號同樣只有它亮；連到這一筆自己的說明那一行，卡片照亮", () => {
    const host = html(
      '<div class="station-card"><a class="sc-main" href="#/task/1">x</a><div class="sc-notes"><a class="sc-note" href="#/task/1"><span>原因</span></a><div class="sc-note"><span class="sc-value"><a class="sc-num" href="#/task/7">#7</a></span></div></div></div>',
    );
    const root = one(host, ".station-card");
    expect(lit(root, one(host, ".sc-num"))).toBe("");
    expect(lit(one(host, ".sc-num"), one(host, ".sc-num"))).toMatch(LINK);
    expect(lit(root, one(host, "a.sc-note span"))).toMatch(CARD);
    expect(lit(one(host, "a.sc-note"), one(host, "a.sc-note"))).toBe("");
  });

  it("灰卡滑上去不變", () => {
    const host = draw(<StationCard task={task} now={NOW} sent />);
    const root = one(host, ".station-card-sent");
    expect(lit(root, root)).toBe("");
  });
});

describe("整列、整格能點的地方只變底色", () => {
  it("待決定列表的卡整張變底色，灰卡不變", () => {
    const host = html('<a class="waiting-card bar-major" href="#/task/1"><p>x</p></a><div class="waiting-card waiting-card-sent"><p>y</p></div>');
    const link = one(host, "a.waiting-card");
    expect(lit(link, one(host, "a p"))).toMatch(CARD);
    const sent = one(host, "div.waiting-card");
    expect(lit(sent, sent)).toBe("");
  });

  it("首頁狀態卡下段的列、子任務清單的列、分批圖的格", () => {
    const host = html(
      '<a class="status-item" href="#/task/1"><span>a</span></a><div class="subtask-row"><a href="#/task/2"><span>b</span></a></div><div class="text"><a class="box" data-part="wave-box" data-tone="running" href="#/task/3"><span>c</span></a></div><div data-part="wave-box" data-tone="plain">d</div>',
    );
    for (const s of ["a.status-item", ".subtask-row a", 'a[data-part="wave-box"]']) {
      const el = one(host, s);
      expect(lit(el, el), s).toMatch(ROW);
      expect(lit(el, el), s).not.toMatch(LINK);
      expect(lit(el, el), s).not.toMatch(/border(-\w+)*-(color|style)/);
    }
    const plain = one(host, "div[data-tone]");
    expect(lit(plain, plain)).toBe("");
  });
});

describe("文字連結都是同一種效果", () => {
  it.each([
    ['沒有 class 的連結（清單、表格）', '<table><tr><td><a href="#/task/1">#1</a></td></tr></table>'],
    ["文章裡的連結", '<div class="text"><p><a href="https://example.com">日期元件</a></p></div>'],
    ["文章裡帶 class 的連結（註腳返回）", '<div class="text"><a class="data-footnote-backref" href="#a">↩</a></div>'],
    ["自己有 class 的文字連結", '<a class="text-link chip" href="#/task/1">#1</a>'],
  ])("%s", (_name, markup) => {
    const link = one(html(markup), "a");
    expect(lit(link, link)).toMatch(LINK);
  });

  it.each([
    ["導覽列", '<a class="main-nav-item" href="#/">產線</a>'],
    ["手機分頁列", '<nav class="m-tabs"><a href="#/m">待決定</a></nav>'],
    ["手機更多頁的清單", '<div class="m-more-item"><a href="#/m/new-task">新任務</a></div>'],
    ["長得像按鈕的連結", '<a role="button" href="#/m">回待決定</a>'],
    ["Mantine 的按鈕", '<a class="mantine-Button-root" href="#/task/1">決定下一筆</a>'],
    ["已經有滑過效果的決定列", '<a class="decision-row" href="#/task/1">x</a>'],
  ])("不改：%s", (_name, markup) => {
    const link = one(html(markup), "a");
    expect(lit(link, link)).toBe("");
  });

  it.each([
    ["map/PipelineMap.tsx", "map-done"],
    ["nav/RepoChip.tsx", "repo-popover-version"],
    ["task/InfoRail.tsx", "rail.link"],
    ["task/history/HistoryLink.tsx", "css.all"],
    ["task/design/DesignPreview.tsx", "css.path"],
    ["task/history/HistoryPage.tsx", "css.back"],
    ["task/history/HistoryRow.tsx", "css.runLink"],
    ["feedback/SendRows.tsx", 'css["back"]'],
    ["updatelog/UpdateLogDetail.tsx", "ul-back"],
  ])("%s 的文字連結（%s）掛著 text-link", (file, name) => {
    const line = readFileSync(join(import.meta.dirname, file), "utf8")
      .split("\n")
      .filter((l) => l.includes("text-link"));
    expect(line.some((l) => l.includes(name)), `${file} 沒有替 ${name} 掛 text-link`).toBe(true);
  });
});
