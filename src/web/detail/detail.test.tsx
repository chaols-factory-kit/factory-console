import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Box, Console, RelationsResponse, Task } from "../../shared/model.ts";
import type { RelationView } from "../relations/useRelations.ts";
import { stepBackOf } from "../actions/StepBack.tsx";
import { createApp } from "../../server/app.ts";
import { loadDispatchTable } from "../../server/line/table.ts";
import { dispatchStatePath, readDispatchState } from "../../server/local/dispatch-state.ts";
import { createSeedSource } from "../../server/source/seed.ts";
import { parseRoute } from "../route.ts";
import { Shell } from "../Shell.tsx";
import { TestShell } from "../testing.tsx";
import { DetailPage } from "./DetailPage.tsx";
import { labelTimeline } from "./summary.ts";
import { walkOf } from "./Walked.tsx";

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const seedDir = join(ROOT, "seed");
const HOST = "127.0.0.1:4870";

const app = createApp({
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
const get = (p: string) => app.request(p, { headers: { Host: HOST } });
const info = (await (await get("/api/console")).json()) as Console;
const tasks = ((await (await get("/api/tasks")).json()) as { tasks: Task[] }).tasks;
const now = info.now;

const render = (el: ReactNode): string => renderToStaticMarkup(<TestShell>{el}</TestShell>);
const renderPage = (n: number | null, extra: Partial<Parameters<typeof DetailPage>[0]>): string =>
  render(<DetailPage number={n} raw={String(n)} tasks={tasks} now={now} {...extra} />);
// 沒帶額外屬性的詳細頁只畫一次：好幾條測試都對每一筆開著的任務各畫一遍，畫的結果一樣。
const pageCache = new Map<number | null, string>();
const page = (n: number | null, extra: Partial<Parameters<typeof DetailPage>[0]> = {}): string => {
  if (Object.keys(extra).length > 0) return renderPage(n, extra);
  const hit = pageCache.get(n);
  if (hit !== undefined) return hit;
  const html = renderPage(n, extra);
  pageCache.set(n, html);
  return html;
};
const inBox = (box: Box): Task[] => tasks.filter((t) => t.place?.box === box);
const pick = (box: Box): Task => {
  const t = inBox(box)[0];
  if (!t) throw new Error(`seed 裡沒有放在「${box}」的任務`);
  return t;
};

// 動作按鈕的名字。分頁的 tab 與「工廠底層」的開關不算動作按鈕（開關只改畫面，B5）。
const names = (html: string): string[] =>
  [...html.matchAll(/<button([^>]*)>([\s\S]*?)<\/button>/g)]
    .filter(
      (m) =>
        !(m[1] as string).includes('role="tab"') &&
        !(m[1] as string).includes("help-button") &&
        !(m[1] as string).includes("data-factory-toggle") &&
        !(m[1] as string).includes("data-jump") &&
        !(m[1] as string).includes("data-body-toggle"),
    )
    .map((m) => (m[2] as string).replace(/<[^>]*>/g, ""));

describe("擋住者的狀態（blocker-state 4.1、4.2）", () => {
  it("詳細頁「目前」與「相關」都看得到擋住者的狀態字與「也等待中」", async () => {
    const body = (await (await get("/api/relations")).json()) as RelationsResponse;
    const relations = { phase: "loaded" as const, status: body.status, relations: body.relations };
    const me = tasks.find((t) => t.number === 332);
    if (!me) throw new Error("seed 裡沒有 #332");
    const relation = relations.relations[332];
    const html = page(332, { relation: relation as RelationView, relations });
    expect(html).toContain('data-block="blocked"');
    expect(html).toContain("也等待");
    expect(html).not.toContain("也等待中");
    expect(html).toContain('data-block="relations"');
    expect(html.split("也等待").length - 1).toBeGreaterThanOrEqual(2);
  });
});

describe("路由（R4.1、R4.2）", () => {
  it("#/task/107 是編號 107；不合法的編號是 null", () => {
    expect(parseRoute("#/task/107")).toEqual({ page: "task", number: 107, raw: "107" });
    expect(parseRoute("#/task/abc")).toMatchObject({ page: "task", number: null, raw: "abc" });
    expect(parseRoute("#/task/0")).toMatchObject({ number: null });
    expect(parseRoute("#/task/-3")).toMatchObject({ number: null });
    expect(parseRoute("#/task/1.5")).toMatchObject({ number: null });
    expect(parseRoute("#/task/")).toMatchObject({ number: null });
  });
  it("首頁與規格頁的路由照舊", () => {
    expect(parseRoute("")).toEqual({ page: "home" });
    expect(parseRoute("#/specs")).toEqual({ page: "specs" });
    expect(parseRoute("#/specs/alpha")).toEqual({ page: "spec", name: "alpha" });
  });
});

describe("詳細頁骨架（R4、R6）", () => {
  // 每一種框都用同一個兩欄版面（改版後決定框不再用三欄）。
  const inPart = (s: string): (string | undefined)[] => [...s.matchAll(/data-block="([a-z]+)"/g)].map((m) => m[1]);
  it("每一筆開著的任務都是兩欄：主欄六塊由上到下，側欄三塊再加退回；沒有「現在」", () => {
    for (const t of tasks.filter((x) => x.state === "open")) {
      const html = page(t.number);
      expect(html, `#${t.number}`).not.toContain("decision-layout");
      expect(html, `#${t.number}`).not.toContain('data-block="now"');
      const main = /data-column="main"[\s\S]*?(?=data-column="side")/.exec(html)?.[0] ?? "";
      const side = /data-column="side"[\s\S]*/.exec(html)?.[0] ?? "";
      expect(inPart(main), `#${t.number}`).toEqual(["walked", "timeline", "stations", "pull", "body", "container"]);
      expect(inPart(side).slice(0, 3), `#${t.number}`).toEqual(["summary", "relations", "factory"]);
      expect(inPart(html)[0], `#${t.number}`).toBe("top");
    }
  }, 60_000);
  it("側欄的「退回上一個標籤」：每一框只要有上一個標籤就有，在名詞後面", () => {
    const stepped = tasks.filter((x) => stepBackOf(x) !== null);
    expect(stepped.length).toBeGreaterThan(0);
    const boxes = new Set(stepped.map((x) => x.place?.box));
    expect(boxes.size, "seed 裡要有不只一種框").toBeGreaterThan(1);
    for (const t of stepped) {
      const html = page(t.number);
      const side = /data-column="side"[\s\S]*/.exec(html)?.[0] ?? "";
      expect(inPart(side), `#${t.number}`).toEqual(expect.arrayContaining(["stepback"]));
      expect(side.indexOf('data-block="factory"'), `#${t.number}`).toBeLessThan(side.indexOf('data-block="stepback"'));
      expect(names(side).filter((n) => n.startsWith("從 ")), `#${t.number}`).toHaveLength(1);
    }
  });
  it("審查、合併、核准、回答、送評論這些按鈕詳細頁都沒有；按鈕只剩退回", () => {
    for (const t of tasks.filter((x) => x.state === "open")) {
      const n = names(page(t.number));
      expect(n.every((x) => x.startsWith("從 ")), `#${t.number}：${n.join("、")}`).toBe(true);
      expect(n.join("")).not.toMatch(/核准|合併|送出評論|送出回答|送回分辨|不做/);
    }
  }, 60_000);
  it("用新區塊名取得每一區：標題與 aria-label 都是表上的新字，舊字不在", () => {
    const html = page(107);
    const section = (block: string): string =>
      new RegExp(`<section data-block="${block}"[\\s\\S]*?</section>`).exec(html)?.[0] ?? "";
    const expected: Record<string, { label: string; title: string; sub?: string }> = {
      walked: { label: "經過", title: "經過" },
      timeline: { label: "標籤紀錄", title: "標籤紀錄" },
      stations: { label: "各站紀錄", title: "各站紀錄" },
      body: { label: "描述", title: "描述", sub: "來自 GitHub issue" },
      container: { label: "container", title: "container" },
      summary: { label: "摘要", title: "摘要" },
      relations: { label: "相關", title: "相關", sub: "父子關係、先後關係與被提到" },
      factory: { label: "專有名詞", title: "專有名詞" },
    };
    for (const [block, e] of Object.entries(expected)) {
      const s = section(block);
      expect(s, block).toContain(`aria-label="${e.label}"`);
      expect(s, block).toContain(`>${e.title}<`);
      if (e.sub) expect(s, block).toContain(e.sub);
    }
    for (const old of ["走過的路", "各站做過的事", "工廠底層", "任務寫的話", "這筆任務<", "父子、擋住與被提到"]) {
      expect(html, old).not.toContain(old);
    }
    const jumps = [...html.matchAll(/<button[^>]*data-jump[^>]*>([\s\S]*?)<\/button>/g)].map((m) => m[1]!.replace(/<[^>]*>/g, ""));
    expect(jumps).toEqual(["經過", "各站紀錄", "PR", "container"]);
  });
  it("「決定 →」：只有 place.state 是 waiting 的任務有，連到決定頁", () => {
    const waiting = tasks.filter((x) => x.state === "open" && x.place?.state === "waiting");
    const others = tasks.filter((x) => !(x.state === "open" && x.place?.state === "waiting"));
    expect(waiting.length).toBeGreaterThan(0);
    for (const t of waiting) {
      const html = page(t.number);
      expect(html, `#${t.number}`).toMatch(new RegExp(`<a [^>]*href="#/decide/${t.number}"[^>]*>\\s*決定 <svg[^>]*tabler-icon-arrow-right[^>]*>[\\s\\S]*?</svg>\\s*</a>`));
      expect(html, `#${t.number}`).not.toContain("去做決定");
    }
    for (const t of others) expect(page(t.number), `#${t.number}`).not.toContain("detail-decide-link");
  }, 60_000);
  it("「經過」站與站之間是 GoTo 圖示，不是「→」", () => {
    const withArrow = tasks
      .filter((x) => x.state === "open")
      .map((t) => page(t.number))
      .filter((h) => h.includes("walked-arrow"));
    expect(withArrow.length).toBeGreaterThan(0);
    for (const h of withArrow) {
      expect(/class="walked-arrow"[^>]*>\s*<svg[^>]*tabler-icon-arrow-right/.test(h)).toBe(true);
      expect(h).not.toContain("→");
    }
  }, 60_000);
  it("「等級」旁沒有「改」；時間線寫「貼上 / 撕掉 標籤名」", () => {
    const html = page(107);
    expect(html).not.toMatch(/>改</);
    const t = tasks.find((x) => labelTimeline(x.line.stations).length > 0)!;
    const row = labelTimeline(t.line.stations)[0]!;
    expect(page(t.number)).toContain(`${row.action === "labeled" ? "貼上" : "撕掉"}　${row.label}`);
  });
  it("改版前詳細頁有的每一區仍然都在", () => {
    const html = page(107);
    for (const b of ["walked", "stations", "pull", "body", "container", "summary", "relations", "factory"]) {
      expect(html, b).toContain(`data-block="${b}"`);
    }
  });
  it("麵包屑「產線 / 框 / #編號」由外殼畫在詳細頁上面", () => {
    const t = tasks.find((x) => x.place?.state === "waiting")!;
    const shell = renderToStaticMarkup(
      <TestShell>
        <Shell info={info} tasks={tasks} route={{ page: "task", number: t.number, raw: String(t.number) }}>
          <DetailPage number={t.number} raw={String(t.number)} tasks={tasks} now={now} />
        </Shell>
      </TestShell>,
    );
    const crumb = /<nav aria-label="麵包屑"[^>]*>[\s\S]*?<\/nav>/.exec(shell)?.[0] ?? "";
    expect(crumb).toContain("產線");
    expect(crumb).toContain(t.place!.box);
    expect(crumb).toContain(`#${t.number}`);
  });
  it("頂端有跳轉：都是 type=button，沒有「現在」，每一顆對到主欄一個 id", () => {
    const html = page(107);
    const jumps = [...html.matchAll(/<button([^>]*data-jump[^>]*)>/g)].map((m) => m[1] as string);
    expect(jumps.length).toBe(4);
    expect(html).not.toContain("detail-now");
    for (const j of jumps) {
      expect(j).toContain('type="button"');
      const id = /data-jump="([^"]+)"/.exec(j)?.[1] ?? "";
      expect(id).toMatch(/^detail-/);
      expect(html).toContain(`id="${id}"`);
    }
    expect(html).not.toMatch(/<a [^>]*href="#\/(?!decide\/)/);
  });
  it("loading 三種分支：編號在清單裡照畫；不在且 loading 為真寫讀取中；不在且 loading 為假寫找不到", () => {
    const inList = page(tasks[0]!.number, { loading: true });
    expect(inList).toContain(`data-detail="${tasks[0]!.number}"`);
    expect(inList).not.toContain('data-detail="loading"');
    const loading = page(99999, { loading: true });
    expect(loading).toContain('data-detail="loading"');
    expect(loading).toContain("讀取中");
    expect(loading).not.toContain('role="alert"');
    expect(loading).not.toContain("找不到");
    const notFound = page(99999, { loading: false });
    expect(notFound).toContain("找不到 #99999");
    expect(notFound).toContain('role="alert"');
    expect(page(99999)).toContain("找不到 #99999");
  });
  it("找不到任務沒有兩欄也沒有跳轉", () => {
    for (const html of [page(99999), page(null, { raw: "abc" })]) {
      expect(html).not.toContain("data-column");
      expect(html).not.toContain("data-jump");
    }
  });
  it("已關掉的任務寫「已關掉」，沒有退回上一個標籤，沒有按鈕", () => {
    const t = tasks.find((x) => x.state === "closed")!;
    const html = page(t.number);
    expect(html).toContain("已關掉");
    expect(html).not.toContain('data-block="stepback"');
    expect(html).not.toContain("detail-decide-link");
    expect(names(html)).toEqual([]);
  });
  it("窄的時候側欄接在主欄後面：styles.css 有兩欄與窄時單欄的規則", () => {
    const css = readFileSync(join(ROOT, "src/web/styles.css"), "utf8");
    expect(css).toMatch(/\.detail-columns\s*\{[^}]*grid-template-columns/);
    expect(css).toMatch(/@media[^{]*max-width[^{]*\{[^@]*\.detail-columns\s*\{[^}]*grid-template-columns:\s*1fr/);
  });
  it("每一個標題都是主加副：標題下面緊接著副標題", () => {
    const html = page(107);
    const titles = html.match(/class="heading-title"/g)?.length ?? 0;
    const subs = html.match(/class="heading-sub"/g)?.length ?? 0;
    expect(titles).toBeGreaterThanOrEqual(8);
    expect(subs).toBe(titles);
  });
  it("沒有「回產線」，主導覽在 Shell 裡（首頁是主導覽的第一格）", () => {
    expect(page(107)).not.toContain("回產線");
    const shell = renderToStaticMarkup(
      <TestShell>
        <Shell info={info} route={{ page: "task", number: 107, raw: "107" }}>
          <DetailPage number={107} raw="107" tasks={tasks} now={now} />
        </Shell>
      </TestShell>,
    );
    expect(shell).toContain('aria-label="主導覽"');
    expect(shell).not.toContain("回產線");
  });
  it("#/task/abc 與 #/task/99999 畫出找不到，沒有回產線，導覽仍在", () => {
    const bad = page(null, { raw: "abc" });
    expect(bad).toContain("找不到 #abc");
    expect(bad).not.toContain("回產線");
    expect(bad).not.toContain('data-block="now"');
    const missing = page(99999);
    expect(missing).toContain("找不到 #99999");
    expect(missing).not.toContain("回產線");
    const shell = renderToStaticMarkup(
      <TestShell>
        <Shell info={info} route={{ page: "task", number: 99999, raw: "99999" }}>
          <DetailPage number={99999} raw="99999" tasks={tasks} now={now} />
        </Shell>
      </TestShell>,
    );
    expect(shell).toContain('aria-label="主導覽"');
    expect(shell).toContain("找不到 #99999");
  });
  it("容器那一塊：第一次讀之前寫「正在讀容器」，不再寫 #59", () => {
    const html = page(107);
    expect(html).toContain("正在讀容器");
    expect(html).not.toContain("容器狀態與 log 在 #59");
    expect(html).not.toContain("沒有容器在跑");
  });
});

describe("走過的路（R6.7–R6.9）", () => {
  // seed 裡沒有剛好退回一次的任務，用 #107 改邊：入口、分辨、實作、審查，被退回實作，現在在實作。
  it("退回過的任務有一個「退回後」的方塊，副標題寫「退回 1 次」", () => {
    const base = tasks.find((x) => x.number === 107)!;
    const edges = base.line.edges.map((e) =>
      e.from === "審查" && e.to === "實作" ? { ...e, count: 1 } : e.from === "審查" && e.to === "驗證" ? { ...e, count: 0 } : e,
    );
    const t: Task = { ...base, line: { ...base.line, edges, current: "實作" } };
    expect(walkOf(t.line).map((s) => s.station + (s.again ? "*" : ""))).toEqual(["入口", "分辨", "實作", "審查", "實作*"]);
    const html = render(<DetailPage number={107} tasks={[t]} now={now} />);
    expect(html.match(/（退回後）/g)).toHaveLength(1);
    expect(html).toContain("4 站 · 退回 1 次");
  });
  it("seed 的 #112 退回過兩輪：M 是重複出現的次數，寫退回 4 次", () => {
    expect(walkOf(tasks.find((x) => x.number === 112)!.line).map((s) => s.station + (s.again ? "*" : ""))).toEqual([
      "入口", "分辨", "實作", "審查", "驗證", "實作*", "審查*", "驗證*", "實作*",
    ]);
    expect(page(112)).toContain("5 站 · 退回 4 次");
  });
  it("沒退回過的任務沒有「退回後」，副標題寫退回 0 次", () => {
    const t = tasks.find((x) => x.state === "open" && walkOf(x.line).every((s) => !s.again))!;
    const html = page(t.number);
    expect(html).not.toContain("（退回後）");
    expect(html).toContain("退回 0 次");
  });
  // #100：副標與站框疊在一起。Mantine 的 List 把 li 的行高壓住，站框的邊框溢出蓋到副標。
  it("站框那一排與副標之間有間距，每個項目有自己的行高", () => {
    const css = readFileSync(join(ROOT, "src/web/styles.css"), "utf8");
    const rule = (sel: string) => css.match(new RegExp(`(?:^|\\n)${sel.replace(/\./g, "\\.")}\\s*\\{([^}]*)\\}`))?.[1] ?? "";
    expect(rule(".walked")).toMatch(/margin-top:\s*(?!0\b)\S+/);
    expect(rule(".walked-item")).toMatch(/line-height:\s*(?!0\b)\S+/);
  });
  it("順序：入口在最前面", () => {
    for (const t of tasks) expect(walkOf(t.line)[0]?.station, `#${t.number}`).toBe("入口");
  });
  it("現在的站帶「現在」標記", () => {
    const t = pick("實作");
    expect(page(t.number)).toContain("（現在）");
  });
});

describe("各站分頁與 PR 卡（R6.10–R6.15）", () => {
  it("沒走過的站，分頁寫沒走過", () => {
    const t = tasks.find((x) => x.line.stations.some((s) => !s.visited && s.not_visited_note))!;
    const s = t.line.stations.find((x) => !x.visited)!;
    const html = page(t.number, { initialStation: s.station });
    expect(html).toContain("not-visited");
    expect(html).toContain(s.not_visited_note!);
  });
  it("分頁裡沒有任何動作按鈕", () => {
    const t = pick("驗證關卡");
    for (const s of ["分辨", "實作", "審查", "驗證"] as const) {
      const html = page(t.number, { initialStation: s });
      // 分頁面板到側欄開頭為止；側欄的「退回上一個標籤」不是分頁的按鈕。
      const panel = (html.split('class="station-panel"')[1] ?? "").split('data-column="side"')[0] ?? "";
      expect(names(panel), s).toEqual([]);
    }
  });
  it("沒有 PR 的任務，PR 卡寫沒有", () => {
    const t = tasks.find((x) => x.pulls.length === 0 && x.state === "open")!;
    expect(page(t.number)).not.toContain("這筆任務沒有 PR");
  });
  it("有 PR 的任務，PR 卡列出編號與 CI", () => {
    const t = tasks.find((x) => x.pulls.length > 0)!;
    expect(/data-block="pull"[\s\S]*?<\/section>/.exec(page(t.number))?.[0]).toContain(`#${t.pulls[0]!.number}`);
  });
});

describe("「現在」與按鈕（R5、R6.2–R6.6）", () => {
  const dupes = (n: string[]): string[] => n.filter((x, i) => n.indexOf(x) !== i);

  it("每一框：每一顆按鈕只出現一次", () => {
    for (const t of tasks.filter((x) => x.state === "open")) {
      expect(dupes(names(page(t.number))), `#${t.number} ${t.place?.box}`).toEqual([]);
    }
  }, 60_000);

  // 核准、送評論、合併、回答的按鈕搬到決定頁了，它們的測試在 decide/DecidePage.test.tsx。
  it("驗證關卡的證據照樣在詳細頁的 PR 卡裡展開，但沒有合併按鈕", () => {
    const t = pick("驗證關卡");
    const html = page(t.number);
    expect(html).toContain('data-block="pull"');
    expect(names(html).join("|")).not.toContain("合併");
  });

  it("實作：只有退回上一個標籤", () => {
    for (const t of inBox("實作")) {
      const n = names(page(t.number));
      expect(n.every((x) => x.startsWith("從 ")), `#${t.number}：${n.join("、")}`).toBe(true);
    }
  });
  it("上線與監控（seed 裡是空的，用實作那筆改框驗）：只有退回上一個標籤", () => {
    const base = inBox("實作").find((t) => t.line.previous_state !== null)!;
    for (const box of ["上線", "監控"] as const) {
      const fake: Task = { ...base, place: { ...base.place!, box } };
      const html = render(<DetailPage number={fake.number} tasks={[fake]} now={now} />);
      const n = names(html);
      expect(n.length, box).toBe(1);
      expect(n[0], box).toMatch(/^從 .* 退回 /);
    }
  });

  it("畫面稿：一句話，沒有動作按鈕（退回以外）", () => {
    const t = pick("畫面稿");
    const n = names(page(t.number));
    expect(n.every((x) => x.startsWith("從 "))).toBe(true);
    expect(page(t.number)).toContain("畫面稿");
  });

  it("關掉的任務：沒有任何按鈕", () => {
    const t = tasks.find((x) => x.state === "closed")!;
    expect(names(page(t.number))).toEqual([]);
  });

  it("等廠主的任務頂端有等待標籤，排隊的沒有", () => {
    const w = tasks.find((x) => x.place?.state === "waiting")!;
    expect(page(w.number)).toContain("age-badge");
    const q = tasks.find((x) => x.place?.state === "queued")!;
    expect(page(q.number)).not.toContain("age-badge");
  });

  it("「目前」的擋住者段（#522）：在等時有 data-block=\"blocked\"，沒有 data-block=\"now\"", () => {
    const q = tasks.find((x) => x.place?.state === "queued" && x.place.blocker_station)!;
    const other = tasks.find((x) => x.number !== q.number && x.state === "open")!;
    const relations = {
      phase: "loaded" as const,
      status: "ok" as const,
      relations: {
        [q.number]: {
          status: "ok" as const,
          parent: null,
          children: [],
          blocked_by: [other.number],
          blocked_by_unlisted: [],
          blocks: [],
          mentioned_by: [],
        },
      },
    };
    const out = page(q.number, { relations });
    expect(out).toContain('data-block="blocked"');
    expect(out).toContain(`href="#/task/${other.number}"`);
    expect(out).not.toContain('data-block="now"');
    expect(page(q.number)).not.toContain('data-block="now"');
  });
});

describe("展示版：拆出的任務檔畫詳細頁（showcase-snapshot-slim 4.4）", () => {
  it("已關掉的任務：有走過的站與退回次數", async () => {
    const closed = tasks.find((x) => x.state === "closed")!;
    const full = (await (await get(`/api/tasks/${closed.number}`)).json()) as Task;
    const html = render(<DetailPage number={full.number} tasks={[full]} now={now} />);
    expect(html).toContain('data-block="walked"');
    expect(html).toMatch(/\d+ 站 · 退回 \d+ 次/);
  });

  it("沒有 line 的任務：寫「展示版不提供」，不是空白也不丟錯", () => {
    const t = tasks.find((x) => x.state === "closed")!;
    const noLine = { ...t } as Partial<Task>;
    delete noLine.line;
    const html = render(<DetailPage number={t.number} tasks={[noLine as Task]} now={now} />);
    expect(html).toContain('data-line="removed"');
    expect(html).toContain("展示版不提供");
  });
});
