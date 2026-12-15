import { join, resolve } from "node:path";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Box, Console, PullRequest, SpecFeature, Task, TaskState } from "../../shared/model.ts";
import { createApp } from "../../server/app.ts";
import { loadDispatchTable } from "../../server/line/table.ts";
import { dispatchStatePath, readDispatchState } from "../../server/local/dispatch-state.ts";
import { createSeedSource } from "../../server/source/seed.ts";
import { Now } from "../detail/Now.tsx";
import { TestShell } from "../testing.tsx";
import { decisionQueue } from "../decide/queue.ts";
import { Header } from "../decide/Header.tsx";
import { Pager } from "../decide/Pager.tsx";
import { RiskMatrix } from "../decide/RiskMatrix.tsx";
import { TaskPage } from "./TaskPage.tsx";

// #/decide/<編號> 進來的任務頁：預設開「決定」。
const DecideRoute = (p: Parameters<typeof TaskPage>[0]): ReactNode => <TaskPage fromDecide {...p} />;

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
const page = (n: number | null, extra: Partial<Parameters<typeof TaskPage>[0]> = {}): string =>
  render(<DecideRoute number={n} raw={String(n ?? "")} tasks={tasks} now={now} repo={info.repo} {...extra} />);
const pick = (box: Box): Task => {
  const t = tasks.find((x) => x.state === "open" && x.place?.box === box && x.place.state === "waiting");
  if (!t) throw new Error(`seed 裡沒有在「${box}」等廠主的任務`);
  return t;
};
// 合成一筆放在某一框、某個狀態的任務。
const placed = (base: Task, box: Box, state: TaskState, extra: Partial<Task> = {}): Task => ({
  ...base,
  place: { box, state, since: base.place?.since ?? null, blocker_station: false, stopped_from: null },
  ...extra,
});
// seed 裡有就用 seed 的；沒有（規格關卡、有開著 PR 的審查關卡）就用有開著 PR 的那一筆合成。
const synth = (box: Box): Task => {
  const real = tasks.find((x) => x.state === "open" && x.place?.box === box && x.place.state === "waiting" && (box !== "審查關卡" || x.pulls.length > 0));
  return real ?? placed(pick("驗證關卡"), box, "waiting");
};
const tasksWith = (t: Task): Task[] => [...tasks.filter((x) => x.number !== t.number), t];
const pageOf = (t: Task, extra: Partial<Parameters<typeof TaskPage>[0]> = {}): string =>
  render(<DecideRoute number={t.number} raw={String(t.number)} tasks={tasksWith(t)} now={now} repo={info.repo} {...extra} />);

// 動作按鈕的名字。
const names = (html: string): string[] =>
  [...html.matchAll(/<button([^>]*)>([\s\S]*?)<\/button>/g)]
    .filter((m) => !(m[1] as string).includes('role="tab"') && !(m[1] as string).includes("help-button") && !(m[1] as string).includes("data-body-toggle"))
    .map((m) => (m[2] as string).replace(/<[^>]*>/g, ""));
const column = (html: string, name: "decision" | "related" | "main"): string => {
  const start = html.indexOf(`data-column="${name}"`);
  const order = ["decision", "related", "main"] as const;
  const next = order.map((n) => html.indexOf(`data-column="${n}"`)).filter((i) => i > start).sort((a, b) => a - b)[0];
  return html.slice(start, next ?? html.length);
};

const feature = (docs: Record<string, string>, approvals = { requirements: [true, true], design: [true, false], tasks: [false, false] }): SpecFeature => ({
  name: "demo",
  issue: 103,
  spec_json: {
    sha: "s1",
    content: JSON.stringify({
      approvals: Object.fromEntries(Object.entries(approvals).map(([k, [g, a]]) => [k, { generated: g, approved: a }])),
    }),
  },
  files: Object.fromEntries(Object.entries(docs).map(([k, v]) => [k, { content: v, sha: `sha-${k}` }])),
});

describe("決定頁骨架（3.1）", () => {
  it("畫三欄：DOM 順序右、左、中，用 decision-layout", () => {
    const html = page(pick("審查關卡").number);
    expect(html).toContain("decision-layout");
    const at = (n: string): number => html.indexOf(`data-column="${n}"`);
    expect(at("decision")).toBeGreaterThan(-1);
    expect(at("decision")).toBeLessThan(at("related"));
    expect(at("related")).toBeLessThan(at("main"));
  });

  it("頂端一塊：圖示、標題、框名與狀態、等了多久、標籤；走過的站與任務詳情連結不在這裡", () => {
    const t = pick("審查關卡");
    const html = page(t.number);
    const top = /data-block="decide-header"[\s\S]*?(?=data-column="decision")/.exec(html)?.[0] ?? "";
    expect(top).toContain("state-icon");
    expect(top).toContain(`#${t.number}`);
    expect(top).toContain(t.title.replace(/&/g, "&amp;"));
    expect(top).toContain("審查關卡 · 待決定");
    expect(top).toContain("age-badge");
    for (const l of [...t.status_labels, ...t.kind_labels]) expect(top).toContain(l);
    expect(top).toContain("sev");
    expect(top).not.toContain('data-block="walked"');
    expect(top).not.toContain("任務詳情");
    expect(top).toContain('role="tablist"');
  });

  it("沒有 place：頂端寫「已關掉」，沒有狀態圖示與等待標籤", () => {
    const t = { ...pick("審查關卡"), place: null };
    const html = render(<Header task={t} now={now} />);
    expect(html).toContain("已關掉");
    expect(html).not.toContain("state-icon");
    expect(html).not.toContain("age-badge");
    // 沒有 place 就不在等廠主，頁面寫不在等
    const full = render(<DecideRoute number={t.number} raw={String(t.number)} tasks={[t]} now={now} repo={info.repo} />);
    expect(full).toContain("現在沒有要你決定的事");
  });
});

describe("右欄：決定與容器（3.2）", () => {
  const cases: [Box, string][] = [
    ["規格關卡", "規格關卡"],
    ["審查關卡", "審查關卡"],
    ["驗證關卡", "驗證關卡"],
    ["待補充", "待補充"],
    ["待裁決", "待裁決"],
  ];
  for (const [box] of cases) {
    it(`${box}：右欄的按鈕與「現在」一致`, () => {
      const t = synth(box);
      const spec = box === "規格關卡" ? { phase: "loaded" as const, feature: feature({ "design.md": "# 設計全文" }) } : { phase: "idle" as const };
      const right = column(pageOf(t, { spec }), "decision");
      const expected = names(render(<Now task={t} spec={spec} onSpecDone={() => {}} />));
      expect(names(right)).toEqual(expected);
      expect(expected.length, `${box} 要有按鈕`).toBeGreaterThan(0);
    });
  }

  for (const box of ["實作", "上線", "監控"] as const) {
    it(`${box}：只有一句話與退回上一個標籤`, () => {
      const base = pick("審查關卡");
      const t = placed(base, box, "waiting", {
        status_labels: ["fac-in-pr"],
        pulls: [],
        line: { ...base.line, previous_state: "fac-ready", anomaly: false },
      });
      const html = render(<DecideRoute number={t.number} raw="" tasks={[t]} now={now} repo={info.repo} />);
      const right = column(html, "decision");
      expect(names(right)).toEqual(["從 fac-in-pr 退回 fac-ready"]);
      // 實作站沒有「等廠主」的句子，只有排隊中那一句；上線、監控寫狀態。
      // 站名前面有圖示，標籤夾在字中間，所以比去掉標籤的文字。
      const text = right.replace(/<[^>]*>/g, "");
      expect(text).toContain(box === "實作" ? "實作站排隊中，等派工起工人。" : `${box}站：待決定。`);
    });
  }

  it("開著的 PR 才寫「一次只作用在 PR #N」；沒有 PR 的框不寫", () => {
    const review = synth("審查關卡");
    const open = review.pulls.find((p) => p.state === "open");
    expect(open, "要有開著的 PR").toBeDefined();
    expect(column(pageOf(review), "decision")).toContain(`一次只作用在 PR #${(open as PullRequest).number}`);
    const noPr = pick("待補充");
    expect(noPr.pulls.filter((p) => p.state === "open")).toEqual([]);
    expect(column(page(noPr.number), "decision")).not.toContain("一次只作用在 PR");
    const closed = placed(review, "審查關卡", "waiting", { pulls: review.pulls.map((p) => ({ ...p, state: "closed" as const })) });
    const html = render(<DecideRoute number={closed.number} raw="" tasks={[closed]} now={now} repo={info.repo} />);
    expect(html).not.toContain("一次只作用在 PR");
  });

  it("「花費」取自 trace.summary；沒有動作紀錄寫「還沒有資料」；exit code 寫「還沒有資料」", () => {
    const base = pick("審查關卡");
    const none = column(page(base.number), "decision");
    expect(none).toMatch(/花費[^<]*還沒有資料/);
    expect(none).toMatch(/exit code[^<]*還沒有資料/);

    const withTrace: Task = {
      ...base,
      line: {
        ...base.line,
        current: "審查",
        stations: base.line.stations.map((s) =>
          s.station === "審查"
            ? {
                ...s,
                trace: {
                  repeated_failure: false,
                  rounds: [
                    { id: "a", started_at: "2026-01-01T00:00:00Z", result: "success", turns: 3, model: "m", tokens: 1200, cost: 1, blocked: 0, duration_ms: 65000, tools: [{ name: "Read" }, { name: "Bash" }] },
                    { id: "b", started_at: "2026-01-01T00:10:00Z", result: "success", turns: 3, model: "m", tokens: 300, cost: 1, blocked: 0, duration_ms: 5000, tools: [{ name: "Edit" }] },
                  ],
                  summary: { rounds: 2, failed_rounds: 0, tokens: 1500, tokens_missing: 0, cost: 2, cost_missing: 0, blocked: 0, blocked_missing: 0, duration_ms: 70000, duration_missing: 0, models: ["m"] },
                },
              }
            : s,
        ),
      },
    } as unknown as Task;
    const spent = /花費[\s\S]*?<\/p>/.exec(column(render(<DecideRoute number={base.number} raw="" tasks={[withTrace]} now={now} repo={info.repo} />), "decision"))?.[0] ?? "";
    expect(spent).toContain("2 輪");
    expect(spent).toContain("1,500");
    expect(spent).toContain("1 分 10 秒");
    expect(spent).toContain("3 次工具呼叫");
  });

  it("送出失敗不顯示成功：決定頁沒有自己的成功字樣，成功與失敗都走現有的 useSend", () => {
    const html = page(pick("待補充").number);
    expect(html).not.toMatch(/已送出|送出成功|成功/);
  });
});

describe("中欄與左欄（3.3）", () => {
  it("規格關卡：核准與退回按鈕旁有那一道文件的全文", () => {
    const t = synth("規格關卡");
    const spec = { phase: "loaded" as const, feature: feature({ "design.md": "# 設計全文\n這一行是全文" }) };
    const html = pageOf(t, { spec });
    expect(names(html)).toEqual(expect.arrayContaining(["核准", "退回"]));
    expect(html).toContain("這一行是全文");
    // 全文與按鈕在同一個區塊（右欄的 ApprovalBar），不在別處重複一份
    expect(html.split("這一行是全文").length - 1).toBe(1);
  });

  it("規格關卡：文件讀不到時沒有按鈕，有原因", () => {
    const t = synth("規格關卡");
    const html = pageOf(t, { spec: { phase: "failed", reason: "壞掉了" } });
    expect(html).toContain("讀不到規格：壞掉了");
    expect(names(html)).not.toContain("核准");
  });

  it("驗證關卡：PR 沒有證據時沒有合併按鈕", () => {
    const base = pick("驗證關卡");
    const noEvidence = placed(base, "驗證關卡", "waiting", {
      pulls: base.pulls.map((p) => ({ ...p, evidence: null, evidence_valid: false })),
    });
    const html = render(<DecideRoute number={noEvidence.number} raw="" tasks={[noEvidence]} now={now} repo={info.repo} />);
    expect(names(html).filter((n) => n.includes("合併"))).toEqual([]);
  });

  it("沒有等級：兩軸四格都不亮並寫「還沒分級」", () => {
    const html = render(<RiskMatrix severity={{ level: null, labels: [], conflict: false }} />);
    expect(html).toContain("還沒分級");
    expect(html).not.toContain('data-lit="true"');
    expect([...html.matchAll(/data-cell="/g)].length).toBe(4);
  });

  it("有等級：只亮對到的那一格", () => {
    const html = render(<RiskMatrix severity={{ level: "important", labels: ["fac-sev-important"], conflict: false }} />);
    expect([...html.matchAll(/data-lit="true"/g)].length).toBe(1);
    expect(/data-cell="important"[^>]*data-lit="true"/.test(html) || /data-lit="true"[^>]*data-cell="important"/.test(html)).toBe(true);
    expect(html).not.toContain("還沒分級");
  });

  it("變更清單與作者那兩格寫「還沒有資料」，並連到 GitHub 的 PR", () => {
    const t = synth("審查關卡");
    const open = t.pulls.find((p) => p.state === "open") as PullRequest;
    const main = column(pageOf(t), "main");
    expect(main).toMatch(/變更清單[^<]*還沒有資料/);
    expect(main).toMatch(/作者與時間[^<]*還沒有資料/);
    expect(main).toContain(`href="https://github.com/${info.repo}/pull/${open.number}"`);
  });

  it("沒有 PR 時變更清單寫「還沒有資料」，沒有連結", () => {
    const main = column(page(pick("待補充").number), "main");
    expect(main).toMatch(/變更清單[^<]*還沒有資料/);
    expect(main).not.toContain("github.com");
  });

  it("中欄有風險說明、CI 狀態、任務內文、證據 PullCard", () => {
    const t = synth("審查關卡");
    const main = column(pageOf(t), "main");
    expect(main).toContain('data-block="risk-note"');
    expect(main).toContain("CI 狀態");
    expect(main).toContain('data-block="body"');
    expect(main).toContain('data-block="pull"');
  });

  it("風險說明走 Text：標題畫成標題元素，不剩 ##；script 與外部圖片不進 DOM", () => {
    const t = synth("審查關卡");
    const first = t.pulls[0] as PullRequest;
    const body = "## 風險說明\n\n### 1. 第一點\n\n<script>alert(1)</script>\n\n![x](https://evil.example/a.png)\n\n```\nconst veryLongLine = 1;\n```";
    const withNote: Task = {
      ...t,
      pulls: [{ ...first, risk_note: { body, commit: "abc1234", at: "2026-01-01T00:00:00Z" } } as PullRequest, ...t.pulls.slice(1)],
    };
    const main = column(pageOf(withNote), "main");
    const note = /data-block="risk-note"[\s\S]*?<\/section>/.exec(main)?.[0] ?? "";
    expect(note).toMatch(/<h2>風險說明<\/h2>/);
    expect(note).toMatch(/<h3>1\. 第一點<\/h3>/);
    expect(note).not.toContain("##");
    expect(note).not.toContain("<script");
    expect(note).not.toContain("evil.example");
    expect(note).toContain("<pre>");
    expect(note).not.toContain("risk-note-body");
  });

  it("左欄放關聯的任務", () => {
    const left = column(page(pick("審查關卡").number), "related");
    expect(left).toContain("關聯的任務");
  });
});

describe("上一筆、下一筆（3.4）", () => {
  const mk = (n: number): Task => ({ ...(tasks[0] as Task), number: n, title: `t${n}` });

  it("第一筆沒有上一筆，最後一筆沒有下一筆：元素不在", () => {
    const q = [mk(1), mk(2), mk(3)];
    const first = render(<Pager queue={q} number={1} />);
    expect(first).not.toContain("上一筆");
    expect(first).toContain('href="#/decide/2"');
    expect(first).toContain("1 / 3");
    const last = render(<Pager queue={q} number={3} />);
    expect(last).not.toContain("下一筆");
    expect(last).toContain("上一筆 #2");
    expect(last).not.toContain("disabled");
  });

  it("中間那一筆兩個都有，並寫第幾筆 / 共幾筆；都是 <a>，沒有按鈕", () => {
    const html = render(<Pager queue={[mk(1), mk(2), mk(3)]} number={2} />);
    expect(html).toMatch(/<a [^>]*href="#\/decide\/1"[^>]*>上一筆 #1<\/a>/);
    expect(html).toMatch(/<a [^>]*href="#\/decide\/3"[^>]*>下一筆 #3<\/a>/);
    expect(html).toContain("2 / 3");
    expect(html).not.toContain("<button");
  });

  it("只有一筆：兩個都沒有，寫「1 / 1」", () => {
    const html = render(<Pager queue={[mk(7)]} number={7} />);
    expect(html).not.toContain("上一筆");
    expect(html).not.toContain("下一筆");
    expect(html).toContain("1 / 1");
  });

  it("決定頁的上一筆與下一筆依 decisionQueue 的順序", () => {
    const q = decisionQueue(tasks);
    expect(q.length).toBeGreaterThanOrEqual(3);
    const mid = q[1] as Task;
    const html = page(mid.number);
    expect(html).toContain(`href="#/decide/${(q[0] as Task).number}"`);
    expect(html).toContain(`href="#/decide/${(q[2] as Task).number}"`);
    expect(html).toContain(`2 / ${q.length}`);
  });
});

describe("邊界情況（3.4）", () => {
  it("找不到：寫「找不到 #<網址裡的字>」", () => {
    expect(page(null, { raw: "abc" })).toContain("找不到 #abc");
    expect(page(99999, { raw: "99999" })).toContain("找不到 #99999");
  });

  it("loading 三種分支：編號在清單裡照畫；不在且 loading 為真寫讀取中；不在且 loading 為假寫找不到", () => {
    const t = pick("驗證關卡");
    const inList = page(t.number, { loading: true });
    expect(inList).toContain(`data-decide="${t.number}"`);
    expect(inList).not.toContain('data-decide="loading"');
    const loading = page(99999, { loading: true });
    expect(loading).toContain('data-decide="loading"');
    expect(loading).toContain("讀取中");
    expect(loading).not.toContain('role="alert"');
    expect(loading).not.toContain("找不到");
    const notFound = page(99999, { loading: false });
    expect(notFound).toContain("找不到 #99999");
    expect(notFound).toContain('role="alert"');
    expect(page(99999)).toContain("找不到 #99999");
  });

  it("任務不在等廠主的框：選了「決定」寫「#N 現在沒有要你決定的事」，沒有 Pager，頂端與分頁照畫", () => {
    const t = tasks.find((x) => x.state === "open" && x.place?.state !== "waiting") as Task;
    const html = page(t.number);
    expect(html).toContain(`#${t.number} 現在沒有要你決定的事`);
    expect(html).toContain('data-block="decide-header"');
    expect(html).toContain('role="tablist"');
    expect(html).not.toContain("任務詳情");
    expect(html).not.toContain("decision-layout");
    expect(html).not.toContain("上一筆");
  });

  it("已關掉的任務也是不在等", () => {
    const t = tasks.find((x) => x.state === "closed") as Task;
    expect(page(t.number)).toContain(`#${t.number} 現在沒有要你決定的事`);
  });

  it("沒有任務等廠主時 #/decide 寫「無」並連回產線", () => {
    const none = tasks.filter((t) => t.place?.state !== "waiting");
    const html = render(<DecideRoute number={null} raw="" tasks={none} now={now} repo={info.repo} />);
    expect(html).toMatch(/<p[^>]*>沒有任務待決定<\/p>/);
    expect(html).toMatch(/<a [^>]*href="#\/"[^>]*>回產線<\/a>/);
  });
});

describe("初始資料守住三筆（3.5）", () => {
  it("seed/ 裡開著且等廠主的任務至少三筆，筆數從 seed 讀出來", () => {
    // tasks 是 createSeedSource(seed/) 讀出來的，不是寫死的筆數。
    const waiting = tasks.filter((t) => t.state === "open" && t.place?.state === "waiting");
    expect(waiting.length).toBeGreaterThanOrEqual(3);
  });
});
