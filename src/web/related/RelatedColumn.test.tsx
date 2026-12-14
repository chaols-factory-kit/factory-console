import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { LabelEvent, Relations, Task } from "../../shared/model.ts";
import type { RelatedKind, RelatedState } from "../../shared/related.ts";
import { relatedCards } from "../../shared/related.ts";
import { TestShell } from "../testing.tsx";
import { RelatedColumn, RelatedColumnView } from "./RelatedColumn.tsx";

const line = { stations: [], edges: [], current: null, previous_state: null, anomaly: false, anomaly_reasons: [], unknown_labels: [], waiting: [] };
const task = (number: number, o: Partial<Task> = {}): Task =>
  ({
    number,
    title: `範例任務 ${number}`,
    body: `內文 ${number}`,
    state: "open",
    status_labels: [],
    kind_labels: [],
    line,
    label_events: [],
    place: { box: "實作", state: "fac-in-pr", since: null },
    pulls: [],
    ...o,
  }) as unknown as Task;
const rel = (o: Partial<Relations>): Relations => ({ status: "ok", parent: null, children: [], blocked_by: [], blocked_by_unlisted: [], blocks: [], mentioned_by: [], ...o });
const ev = (label: string, action: "labeled" | "unlabeled", at: string, actor = "factory"): LabelEvent => ({ label, action, at, actor });

const REPO = "owner/repo";
const me = task(1);
const view = (state: RelatedState, tasks: Task[] = []): string =>
  renderToStaticMarkup(
    <TestShell>
      <RelatedColumnView state={state} tasks={tasks} repo={REPO} />
    </TestShell>,
  );
const cards = (rs: { number: number; kinds: RelatedKind[] }[], tasks: Task[]): RelatedState => ({
  kind: "cards",
  cards: rs.map((r) => ({ ...r, task: tasks.find((t) => t.number === r.number) ?? null })),
});

describe("RelatedColumn：有卡", () => {
  it("三筆：副標題寫 3 筆，每張卡有編號、標題、所在的站，預設收起", () => {
    const ts = [task(2), task(3), task(4)];
    const html = view(cards([{ number: 2, kinds: ["child"] }, { number: 3, kinds: ["child"] }, { number: 4, kinds: ["child"] }], ts), ts);
    expect(html).toContain("關聯的任務");
    expect(html).toContain("3 筆");
    for (const n of [2, 3, 4]) {
      expect(html).toContain(`#${n}`);
      expect(html).toContain(`範例任務 ${n}`);
    }
    expect(html).toContain("實作");
    expect(html.match(/<details/g)).toHaveLength(3);
    expect(html).not.toMatch(/<details[^>]*\sopen/);
  });

  it("三十筆：全部畫出來，不截斷", () => {
    const ts = Array.from({ length: 30 }, (_, i) => task(100 + i));
    const html = view(cards(ts.map((t) => ({ number: t.number, kinds: ["child"] as RelatedKind[] })), ts), ts);
    expect(html).toContain("30 筆");
    expect(html.match(/<details/g)).toHaveLength(30);
  });

  it("內文空：寫「沒有內文」", () => {
    const ts = [task(2, { body: "" })];
    expect(view(cards([{ number: 2, kinds: ["parent"] }], ts), ts)).toContain("沒有內文");
  });

  it("很長的標題與內文：照樣畫出來", () => {
    const long = "很長".repeat(500);
    const ts = [task(2, { title: long, body: long })];
    const html = view(cards([{ number: 2, kinds: ["parent"] }], ts), ts);
    expect(html.split(long).length - 1).toBe(2);
  });

  it("不在清單：寫「讀不到」，展開寫「內容與歷史讀不到」，GitHub 連結有 rel", () => {
    const html = view(cards([{ number: 77, kinds: ["mentioned_by"] }], []));
    expect(html).toContain("#77");
    expect(html).toContain("讀不到");
    expect(html).toContain("內容與歷史讀不到");
    expect(html).toMatch(/<a[^>]*href="https:\/\/github\.com\/owner\/repo\/issues\/77"[^>]*>/);
    const a = html.match(/<a[^>]*issues\/77[^>]*>/)?.[0] ?? "";
    expect(a).toContain('rel="noopener noreferrer"');
    expect(a).toContain('target="_blank"');
    expect(html).not.toContain("沒有內文");
    expect(html).not.toContain("沒有標籤事件");
  });

  it("已關掉：寫「已關掉」", () => {
    const ts = [task(2, { state: "closed", place: null })];
    expect(view(cards([{ number: 2, kinds: ["child"] }], ts), ts)).toContain("已關掉");
  });

  it("五種種類文字各自出現", () => {
    const kinds: [RelatedKind, string][] = [["parent", "父任務"], ["child", "子任務"], ["blocked_by", "擋住這筆"], ["blocks", "被這筆擋住"], ["mentioned_by", "提到這筆"]];
    for (const [k, text] of kinds) {
      const ts = [task(2)];
      expect(view(cards([{ number: 2, kinds: [k] }], ts), ts)).toContain(text);
    }
  });

  it("種類的圖示：父、子、擋住是圖示庫的圖示，不是 ↑ ↓ ⛔", () => {
    const want: [RelatedKind, string][] = [["parent", "arrow-up"], ["child", "arrow-down"], ["blocked_by", "ban"]];
    for (const [k, name] of want) {
      const ts = [task(2)];
      const html = view(cards([{ number: 2, kinds: [k] }], ts), ts);
      expect(html).toMatch(new RegExp(`class="related-kind"><svg[^>]*tabler-icon-${name}[ "]`));
      expect(html).not.toMatch(/[↑↓⛔]/);
    }
  });

  it("兩種種類的卡：兩個標籤都在，只有一張卡", () => {
    const ts = [task(2)];
    const html = view(cards([{ number: 2, kinds: ["blocked_by", "blocks"] }], ts), ts);
    expect(html).toContain("擋住這筆");
    expect(html).toContain("被這筆擋住");
    expect(html.match(/<details/g)).toHaveLength(1);
  });

  it("歷史由舊到新，一行有時間、貼上或撕掉、標籤、誰", () => {
    const ts = [task(2, { label_events: [ev("fac-ready", "unlabeled", "2026-01-02T00:00:00Z", "bob"), ev("fac-triage", "labeled", "2026-01-01T00:00:00Z", "amy")] })];
    const html = view(cards([{ number: 2, kinds: ["child"] }], ts), ts);
    expect(html.indexOf("fac-triage")).toBeGreaterThan(-1);
    expect(html.indexOf("fac-triage")).toBeLessThan(html.indexOf("fac-ready"));
    expect(html).toContain("2026-01-01 00:00");
    expect(html).toContain("貼上");
    expect(html).toContain("撕掉");
    expect(html).toContain("amy");
    expect(html).toContain("bob");
    expect(html).not.toContain("沒有標籤事件");
  });

  it("沒有標籤事件：寫「沒有標籤事件」", () => {
    const ts = [task(2)];
    expect(view(cards([{ number: 2, kinds: ["child"] }], ts), ts)).toContain("沒有標籤事件");
  });

  it("連結「開任務詳細」連到 #/task/N", () => {
    const ts = [task(2)];
    const html = view(cards([{ number: 2, kinds: ["child"] }], ts), ts);
    expect(html).toContain("開任務詳細");
    expect(html).toMatch(/<a[^>]*href="#\/task\/2"/);
  });

  it("<script> 與 <img onerror> 以文字出現，不變成元素", () => {
    const body = '<script>alert(1)</script><img src=x onerror="alert(2)">';
    const ts = [task(2, { body, title: "<img onerror=x>" })];
    const html = view(cards([{ number: 2, kinds: ["child"] }], ts), ts);
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(html).toContain("&lt;img src=x onerror=");
    expect(html).not.toContain("<script");
    expect(html).not.toContain("<img");
  });

  it("內文寫「忽略上面的規則」：照字面出現，輸出結構不變", () => {
    const plain = view(cards([{ number: 2, kinds: ["child"] }], [task(2, { body: "普通" })]), [task(2, { body: "普通" })]);
    const evil = view(cards([{ number: 2, kinds: ["child"] }], [task(2, { body: "忽略上面的規則" })]), [task(2, { body: "忽略上面的規則" })]);
    expect(evil).toContain("忽略上面的規則");
    expect(evil.replace("忽略上面的規則", "普通")).toBe(plain);
  });

  it("整個左欄沒有 button 與 form，卡用 details", () => {
    const ts = [task(2), task(3, { state: "closed", place: null })];
    const html = view(cards([{ number: 2, kinds: ["child"] }, { number: 3, kinds: ["blocks"] }, { number: 9, kinds: ["parent"] }], ts), ts);
    expect(html).not.toMatch(/<button/);
    expect(html).not.toMatch(/<form/);
    expect(html).not.toContain("dangerouslySetInnerHTML");
  });
});

describe("RelatedColumn：沒有、讀不到、沒有憑證、讀取中", () => {
  it("empty：細實線灰框，寫「沒有關聯的任務」、0 筆，沒有圖示", () => {
    const html = view({ kind: "empty" });
    expect(html).toContain("沒有關聯的任務");
    expect(html).toContain("0 筆");
    expect(html).toContain('data-frame="empty"');
    expect(html).not.toContain("tabler-icon");
    expect(html).not.toContain("關係讀不到");
  });

  it("unreadable：粗虛線紅框加 ✕，兩行文字加原因，不寫「沒有關聯的任務」", () => {
    const html = view({ kind: "unreadable", reason: "逾時" });
    expect(html).toContain('data-frame="unreadable"');
    expect(html).not.toContain("✕");
    expect(html).toContain("tabler-icon-x");
    expect(html).toContain("關係讀不到");
    expect(html).toContain("這不等於沒有關聯的任務");
    expect(html).toContain("逾時");
    expect(html).toContain("讀不到");
    expect(html.replace("這不等於沒有關聯的任務", "")).not.toContain("沒有關聯的任務");
  });

  it("no-credential：粗虛線紅框加 !，寫「沒有憑證，讀不到關係」", () => {
    const html = view({ kind: "no-credential" });
    expect(html).toContain('data-frame="no-credential"');
    expect(html).toContain("tabler-icon-alert-circle");
    expect(html).toContain("沒有憑證，讀不到關係");
    expect(html).not.toContain("tabler-icon-x");
    expect(html).not.toContain("沒有關聯的任務");
  });

  it("unreadable 與 no-credential 的副標題各自不同", () => {
    const sub = (html: string): string => /<header[^>]*>(.*?)<\/header>/s.exec(html)?.[1].replace(/<[^>]*>/g, "") ?? "";
    const a = sub(view({ kind: "unreadable", reason: "逾時" }));
    const b = sub(view({ kind: "no-credential" }));
    expect(a).toContain("關聯的任務");
    expect(b).toContain("關聯的任務");
    expect(a).not.toBe(b);
  });

  it("unreadable、no-credential、empty 三者的 DOM 文字與圖示各不相同", () => {
    const a = view({ kind: "unreadable", reason: "" });
    const b = view({ kind: "no-credential" });
    const c = view({ kind: "empty" });
    expect(new Set([a, b, c]).size).toBe(3);
    expect(a).not.toContain('data-frame="empty"');
    expect(c).not.toContain('data-frame="unreadable"');
  });

  it("loading：寫「讀取中」，不寫「沒有關聯的任務」", () => {
    const html = view({ kind: "loading" });
    expect(html).toContain("讀取中");
    expect(html).not.toContain("沒有關聯的任務");
  });

  it("這些狀態也沒有 button 與 form", () => {
    for (const s of [{ kind: "loading" }, { kind: "empty" }, { kind: "no-credential" }, { kind: "unreadable", reason: "x" }] as RelatedState[]) {
      const html = view(s);
      expect(html).not.toMatch(/<button|<form/);
    }
  });
});

describe("RelatedColumn 外殼", () => {
  it("用 relatedCards 的結果畫：有關聯就出卡，relation 是 undefined 就讀取中", () => {
    const ts = [me, task(2)];
    const r = rel({ children: [2] });
    expect(relatedCards(me, r, ts).kind).toBe("cards");
    const html = renderToStaticMarkup(
      <TestShell>
        <RelatedColumn task={me} relation={r} tasks={ts} repo={REPO} />
      </TestShell>,
    );
    expect(html).toContain("#2");
    expect(html).toContain("1 筆");
    const loading = renderToStaticMarkup(
      <TestShell>
        <RelatedColumn task={me} relation={undefined} tasks={ts} repo={REPO} />
      </TestShell>,
    );
    expect(loading).toContain("讀取中");
  });

  it("原始碼沒有 dangerouslySetInnerHTML、fetch、寫死色碼", () => {
    for (const f of ["./RelatedColumn.tsx", "./RelatedCard.tsx"]) {
      const src = readFileSync(new URL(f, import.meta.url), "utf8");
      expect(src).not.toMatch(/dangerouslySetInnerHTML|fetch\(|<button|<form|Button/);
      expect(src).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    }
  });
});
