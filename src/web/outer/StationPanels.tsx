import { List, UnstyledButton } from "@mantine/core";
import { Fragment, useState, type ReactNode } from "react";
import type { OuterProblem, OuterSuggestion, OuterView } from "../../shared/outer-loop.ts";
import { FilterBar, FilterResult } from "../filters/FilterBar.tsx";
import type { FilterGroup } from "../filters/filterRows.ts";
import { STATION_OPTIONS, stationsOf } from "../filters/stations.ts";
import { useFilters } from "../filters/useFilters.ts";
import { Icon } from "../icons/Icon.tsx";
import { Done, StepTodo } from "../icons/index.ts";
import { StationName } from "../icons/StationName.tsx";
import styles from "./OuterLoopPage.module.css";
import { NONE, ProductStations } from "./ProductStations.tsx";
import { SourceList } from "./SourceList.tsx";

// 外迴圈各站交出的東西與結束的畫面。欄位從哪裡來見 specs/outer-loop-page/design.md 第 6 節
// 「畫面上的字與來源」。工人寫的字一律當純文字畫。決定那一站的卡片在 SuggestionCard，
// 改的不一樣與停下來的卡在 ChoiceCard。

export { NONE, ProductStations };

// 「2026-12-11」寫成「12-11」。
export const day = (iso: string | null): string => (iso === null ? NONE : iso.slice(5, 10));

export function External({ href, children }: { href: string; children: ReactNode }): ReactNode {
  return (
    <a className={styles.link} href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  );
}

interface TableProps {
  cols: "three" | "five";
  head: string[];
  items: ReactNode[][];
  // 每一列固定的編號，打開哪一列記它。沒給就是第幾列。篩得掉列的表要給，不然會開到別列。
  ids?: number[];
  // 第幾列點開之後下面多放什麼。null 的那一列點不開。
  details?: ReactNode[];
  // 有沒有點得開的列。篩得掉列的表照篩之前的算，縮排才不會跳。
  expandable?: boolean;
}

// 表。寬畫面一列一排；手機直排，每一格前面寫欄名。一次只開一列。
function Table({ cols, head, items, ids, details = [], expandable = details.some((d) => d !== null) }: TableProps): ReactNode {
  const [open, setOpen] = useState<number | null>(null);
  if (items.length === 0) return null;
  return (
    <div role="table" className={styles.table} data-cols={cols} data-expandable={expandable || undefined}>
      <div role="row" className={styles.headRow}>
        {head.map((h) => (
          <span key={h} role="columnheader">
            {h}
          </span>
        ))}
      </div>
      {items.map((cells, i) => {
        const detail = details[i] ?? null;
        const id = ids?.[i] ?? i;
        const shown = detail !== null && open === id;
        return (
          <Fragment key={id}>
            <div role="row" className={styles.tableRow} data-toggle={detail === null ? undefined : true} data-open={shown || undefined}>
              {cells.map((cell, j) => (
                <span key={j} role="cell" data-head={head[j]}>
                  {j === 0 && detail !== null ? (
                    <UnstyledButton className={styles.rowButton} aria-expanded={shown} onClick={() => setOpen(shown ? null : id)}>
                      {cell}
                    </UnstyledButton>
                  ) : (
                    cell
                  )}
                </span>
              ))}
            </div>
            {shown ? (
              <div role="row" className={styles.detailRow}>
                <div role="cell">{detail}</div>
              </div>
            ) : null}
          </Fragment>
        );
      })}
    </div>
  );
}

function Panel({ name, title, lead, children }: { name: string; title: string; lead?: ReactNode; children?: ReactNode }): ReactNode {
  return (
    <section className={styles.card} data-panel={name}>
      <h2 className={styles.heading}>{title}</h2>
      {lead === undefined ? null : <p className={styles.lead}>{lead}</p>}
      {children}
    </section>
  );
}

export const problemsOf = (view: OuterView): OuterProblem[] => view.find?.problems ?? [];

export const countOf =(p: OuterProblem): string => (p.count === null ? NONE : `${p.count} ${p.kind === "slow" || p.kind === "tokens" ? "輪" : "次"}`);

// 一個問題與它在 find.problems 裡的位置。篩過之後來源照這個位置查（specs/outer-loop-filters）。
interface Numbered {
  id: number;
  problem: OuterProblem;
}

const numbered = (problems: OuterProblem[]): Numbered[] => problems.map((problem, id) => ({ id, problem }));

const KIND_WORDS: Record<NonNullable<OuterProblem["kind"]>, string> = { error: "失敗", slow: "太久", tokens: "太花 token" };

const investigateWord = (p: OuterProblem): string | null => (p.investigate === null ? null : p.investigate ? "查" : "不查");
const causeWord = (p: OuterProblem): string => (p.cause === null ? "還在查" : "查到了");

const FIND_GROUPS: FilterGroup<Numbered>[] = [
  { name: "哪一站", options: STATION_OPTIONS, valuesOf: ({ problem }) => stationsOf(problem.station) },
  { name: "種類", options: Object.values(KIND_WORDS), valuesOf: ({ problem }) => (problem.kind === null ? [] : [KIND_WORDS[problem.kind]]) },
  { name: "要不要查", options: ["查", "不查"], valuesOf: ({ problem }) => [investigateWord(problem)].filter((w) => w !== null) },
];

const CAUSE_GROUPS: FilterGroup<Numbered>[] = [{ name: "結果", options: ["查到了", "還在查"], valuesOf: ({ problem }) => [causeWord(problem)] }];

// 表上面的篩選。狀態在這裡：換一站就卸掉，回來是「全部」。8 列以下不畫。
function Filtered<T>({ rows, groups, children }: { rows: T[]; groups: FilterGroup<T>[]; children: (shown: T[]) => ReactNode }): ReactNode {
  const filters = useFilters(rows, groups);
  return (
    <>
      {filters.show ? (
        <>
          <FilterBar chips={filters.chips} pick={filters.pick} picked={Object.keys(filters.state.picked).length} />
          <FilterResult active={filters.active} matched={filters.rows.length} total={filters.total} clear={filters.clear} />
        </>
      ) : null}
      {/* 篩選一變就換一張表：原本打開的那一列收起。 */}
      <Fragment key={JSON.stringify(filters.state.picked)}>{children(filters.rows)}</Fragment>
    </>
  );
}

export function FindPanel({ view }: { view: OuterView }): ReactNode {
  const problems = problemsOf(view);
  const picked = problems.filter((p) => p.investigate === true).length;
  const sources = problems.map((p, i) =>
    view.issue === null || p.sources.length === 0 ? null : <SourceList issue={view.issue} problem={i} total={p.sources.length} kind={p.kind} />,
  );
  const expandable = sources.some((s) => s !== null);
  return (
    <Panel
      name="找問題"
      title={`找到 ${problems.length} 個問題，挑 ${picked} 個往下查`}
      lead={
        <>
          讀了<StationName box="監控">站</StationName>的紀錄、{day(view.find?.since ?? view.since)} 之後的執行紀錄、工人寫的回饋。錯誤與異常都算
          {expandable ? "，點開一列看來源。" : "。"}
        </>
      }
    >
      <Filtered rows={numbered(problems)} groups={FIND_GROUPS}>
        {(shown) => (
          <Table
            cols="five"
            head={["問題", "哪一站", "種類", "遇到幾次", "要不要查"]}
            ids={shown.map(({ id }) => id)}
            items={shown.map(({ problem: p }) => [
              p.title ?? NONE,
              <ProductStations names={p.station} />,
              p.kind === null ? (
                NONE
              ) : (
                <em className={styles.kind} data-kind={p.kind}>
                  {KIND_WORDS[p.kind]}
                </em>
              ),
              countOf(p),
              investigateWord(p) ?? NONE,
            ])}
            details={shown.map(({ id }) => sources[id])}
            expandable={expandable}
          />
        )}
      </Filtered>
    </Panel>
  );
}

export function CausePanel({ view }: { view: OuterView }): ReactNode {
  const picked = problemsOf(view).filter((p) => p.investigate === true);
  const found = picked.filter((p) => p.cause !== null).length;
  return (
    <Panel name="查原因" title={`${picked.length} 個問題，查出 ${found} 個原因`} lead="查不出原因的不拿來問你，下次多看幾輪再查。">
      <Filtered rows={numbered(picked)} groups={CAUSE_GROUPS}>
        {(shown) => (
          <Table
            cols="three"
            head={["問題", "為什麼會", "結果"]}
            ids={shown.map(({ id }) => id)}
            items={shown.map(({ problem: p }) => [
              p.title ?? NONE,
              p.cause ?? NONE,
              p.cause === null ? <em className={styles.badge} data-tone="unsure">{causeWord(p)}</em> : causeWord(p),
            ])}
          />
        )}
      </Filtered>
    </Panel>
  );
}

// 「怎麼看」沒有資料，照層級寫固定一句（design 問題 8）。
const LEVELS: Record<NonNullable<OuterProblem["level"]>, { label: string; how: string }> = {
  factory: { label: "工廠層級", how: "改這座工廠自己的檔案就好" },
  scaffold: { label: "腳手架層級", how: "每座工廠都一樣，這裡不提建議" },
  unsure: { label: "不確定", how: "還看不出別的工廠會不會遇到" },
};

const LEVEL_WORDS: Record<NonNullable<OuterProblem["level"]>, string> = { factory: "工廠", scaffold: "腳手架", unsure: "不確定" };

const LEVEL_GROUPS: FilterGroup<Numbered>[] = [
  { name: "層級", options: Object.values(LEVEL_WORDS), valuesOf: ({ problem }) => (problem.level === null ? [] : [LEVEL_WORDS[problem.level]]) },
];

export function LevelPanel({ view }: { view: OuterView }): ReactNode {
  const caused = problemsOf(view).filter((p) => p.cause !== null);
  return (
    <Panel name="分層級" title="換一座工廠，也會遇到嗎？" lead="照查到的原因分，不照錯誤的樣子分。">
      <Filtered rows={numbered(caused)} groups={LEVEL_GROUPS}>
        {(shown) => (
          <Table
            cols="three"
            head={["原因", "怎麼看", "層級"]}
            ids={shown.map(({ id }) => id)}
            items={shown.map(({ problem: p }) => [
              p.cause,
              p.level === null ? NONE : LEVELS[p.level].how,
              p.level === null ? (
                NONE
              ) : (
                <em className={styles.badge} data-tone={p.level}>
                  {LEVELS[p.level].label}
                </em>
              ),
            ])}
          />
        )}
      </Filtered>
    </Panel>
  );
}

const NEXT: Partial<Record<OuterView["phase"], string>> = {
  deciding: "待決定",
  applying: "進行中",
  merging: "進行中",
  different: "等你看",
  blocked: "等你看",
  done: "已完成",
  failed: "停住了",
  closed: "收掉了",
};

// 挑出來要查、卻沒變成建議的問題，照原因分組。
function skipped(view: OuterView): [string, string[]][] {
  const suggested = new Set(view.suggestions.map((s) => s.problem));
  const groups = new Map<string, string[]>();
  problemsOf(view).forEach((p, i) => {
    if (p.investigate !== true || suggested.has(i)) return;
    const why = p.cause === null ? "原因還在查" : p.level === "scaffold" ? "腳手架層級" : "這次沒有提建議";
    groups.set(why, [...(groups.get(why) ?? []), p.title ?? NONE]);
  });
  return [...groups];
}

export function TaskPanel({ view, repo }: { view: OuterView; repo: string }): ReactNode {
  const { suggestions, issue } = view;
  const opened = suggestions.length > 0 && issue !== null;
  const content = suggestions.map((s) => `${s.title ?? NONE}${s.unsure_scaffold ? "（不確定）" : ""}`).join("、");
  return (
    <Panel name="開任務" title={opened ? "開了 1 筆任務" : "沒有開任務"} lead="這座工廠的合成一筆任務，最多兩個建議。">
      <Table
        cols="three"
        head={["任務", "內容", "接下來"]}
        items={[
          ...(opened
            ? [[<External href={`https://github.com/${repo}/issues/${issue}`}>#{issue} 這座工廠</External>, `${suggestions.length} 個建議：${content}`, NEXT[view.phase] ?? NONE]]
            : []),
          ...skipped(view).map(([why, titles]) => ["沒開任務", titles.join("；"), why]),
        ]}
      />
    </Panel>
  );
}

// 「都不改」之後每一條都是不改，連原本核准的也是。內容不一樣時一個一個選「這一個不改」的也是。
// k 從 1 算。「決定」那一站的卡也用這兩條判斷。
export const declined = (view: OuterView, s: OuterSuggestion, k: number): boolean => view.stage === "dropped" || s.decision === "declined" || view.picks[k] === "drop";
export const DROPPED = "你選不改";

// 內容跟核准的不一樣，廠主選了照改的留下。
export const keptDifferent = (view: OuterView, k: number): boolean => view.different.includes(k) && view.picks[k] === "keep";
export const KEPT = "跟建議不一樣，你選擇留下";

// 多改了檔案，廠主選了「都留下」。
const keptExtra = (view: OuterView): string[] => (view.keep_extra && view.stage !== "dropped" ? (view.apply?.extra ?? []) : []);

const WHERE: Partial<Record<OuterView["phase"], string>> = {
  applying: "改檔案中",
  merging: "跟建議一樣，等合併",
  done: "已生效",
};

const KEPT_WHERE: Partial<Record<OuterView["phase"], string>> = {
  merging: `${KEPT}，等合併`,
  done: `${KEPT}，已生效`,
};

// 廠主選了留下的、跟核准不一樣的地方。整次都不改的話什麼都沒留下。
function keptKinds(view: OuterView): string[] {
  return [
    view.suggestions.some((s, i) => !declined(view, s, i + 1) && keptDifferent(view, i + 1)) ? "跟建議不一樣" : null,
    keptExtra(view).length > 0 ? "多改了檔案" : null,
  ].filter((x) => x !== null);
}

function applyTitle(view: OuterView): string {
  if (view.phase !== "done") return "正在照你核准的改";
  return keptKinds(view).length > 0 ? "改好了，有些跟建議不一樣" : "照你核准的改好了";
}

// 第二步照廠主選過的寫：比對出不一樣的，不能寫成內容也一樣。
function compareStep(view: OuterView): string {
  const kept = keptKinds(view);
  if (kept.length > 0) return `比對：${kept.join("、")}，你選擇留下`;
  if (view.different.some((k) => view.picks[k] === "drop")) return "比對：跟建議不一樣的那一個，你選不改";
  return "比對：只動了核准的檔案，內容也一樣";
}

const stepsOf = (view: OuterView): string[] => ["照建議改好檔案", compareStep(view), "合併", "記進外迴圈紀錄", "關任務"];
const STEPS_DONE: Partial<Record<OuterView["phase"], number>> = { applying: 0, merging: 2, done: 5 };

function PullLink({ view, repo }: { view: OuterView; repo: string }): ReactNode {
  const pull = view.apply?.pull ?? null;
  return pull === null ? null : <External href={`https://github.com/${repo}/pull/${pull}`}>看改動 ›</External>;
}

export function ApplyPanel({ view, repo }: { view: OuterView; repo: string }): ReactNode {
  // 全部不改的那一次沒有東西可以合併，不畫五步。
  const steps = !(view.phase === "done" && (view.apply === null || view.stage === "dropped"));
  // check 跟「正在改」同一個 phase：檔案改好了、派工在比對，第一步打勾。
  const done = view.stage === "check" ? 1 : (STEPS_DONE[view.phase] ?? 0);
  return (
    <Panel
      name="進行"
      title={applyTitle(view)}
      lead="跟你核准的一樣就自動合併。改了別的檔案，或內容不一樣，會停下來等你。"
    >
      <Table
        cols="three"
        head={["建議", "改了什麼", "到哪了"]}
        items={view.suggestions.map((s, i) => {
          const no = declined(view, s, i + 1);
          const kept = !no && keptDifferent(view, i + 1);
          return [
            `建議 ${i + 1}　${s.title ?? NONE}`,
            no ? (
              DROPPED
            ) : (
              <>
                {/* 留下的是改歪的那一版：不能照核准的字寫。 */}
                {s.files.join("、") || NONE}
                {kept ? `：${s.check?.why ?? "跟核准的不一樣"}` : ` 改成：「${s.after ?? NONE}」`}
                <span className={styles.block}>
                  <PullLink view={view} repo={repo} />
                </span>
              </>
            ),
            no ? "不動" : ((kept ? KEPT_WHERE[view.phase] : WHERE[view.phase]) ?? NONE),
          ];
        })}
      />
      {steps ? (
        <List className={styles.steps} listStyleType="none" center spacing={0}>
          {stepsOf(view).map((label, i) => (
            <List.Item
              key={label}
              icon={<Icon of={i < done ? Done : StepTodo} size={14} />}
              data-step={i < done ? "done" : "todo"}
              aria-label={`${label}：${i < done ? "做完了" : "還沒"}`}
            >
              {label}
            </List.Item>
          ))}
        </List>
      ) : null}
    </Panel>
  );
}

export function DonePanel({ view, repo }: { view: OuterView; repo: string }): ReactNode {
  return (
    <section className={styles.card} data-panel="done">
      <div role="table" className={styles.rows}>
        {view.suggestions.map((s, i) => (
          <div key={i} role="row" className={styles.row}>
            <span role="cell" className={styles.dim}>
              建議 {i + 1}
            </span>
            <span role="cell" className={`${styles.dim} ${styles.where}`}>
              <ProductStations names={(s.problem === null ? null : problemsOf(view)[s.problem]?.station) ?? null} />
            </span>
            <span role="cell">{s.title ?? NONE}</span>
            <span role="cell" className={styles.dim}>
              {declined(view, s, i + 1) ? DROPPED :keptDifferent(view, i + 1) ? `${KEPT}，已生效` : s.decision === "approved" ? "已生效" : NONE}
            </span>
          </div>
        ))}
      </div>
      {keptExtra(view).length === 0 ? null : <p className={styles.after}>多改了 {keptExtra(view).join("、")}，你選擇留下</p>}
      {view.stage === "dropped" ? null : (
        <p className={styles.after}>
          <PullLink view={view} repo={repo} />
        </p>
      )}
    </section>
  );
}

function Note({ name, title, children }: { name: string; title?: string; children: ReactNode }): ReactNode {
  return (
    <section className={`${styles.card} ${styles.empty}`} data-panel={name}>
      {title === undefined ? null : <b className={styles.emptyTitle}>{title}</b>}
      <p className={styles.dim}>{children}</p>
    </section>
  );
}

export function WaitingPanel({ view, repo, waited }: { view: OuterView; repo: string; waited: string | null }): ReactNode {
  return (
    <Note name="waiting" {...(waited === null ? {} : { title: `已經等 ${waited}` })}>
      派工手上有別的工人時，要等它做完。
      {view.issue === null ? null : (
        <span className={styles.block}>
          <External href={`https://github.com/${repo}/issues/${view.issue}`}>在 GitHub 看任務 #{view.issue}</External>
        </span>
      )}
    </Note>
  );
}

export function RunningPanel(): ReactNode {
  return <Note name="running">查出原因，才分得出是這座工廠的，還是每座都有。好了會出現在待決定，你可以離開這一頁。</Note>;
}

export function NothingPanel({ view }: { view: OuterView }): ReactNode {
  const span = Date.parse(view.started?.slice(0, 10) ?? "") - Date.parse(view.since ?? "");
  const days = Number.isNaN(span) ? NONE : String(Math.round(span / 86_400_000));
  // 派工可能自己再跑一次，所以日期只能寫「大約」。
  return (
    <Note name="nothing" title={`讀了 ${days} 天的紀錄，沒有值得改的`}>
      下次大約 {day(view.next_due)}。
    </Note>
  );
}

// 停在失敗只寫站與原因：站在標題上。沒有按鈕（design 問題 5）。
export function FailedPanel({ view }: { view: OuterView }): ReactNode {
  return <Note name="failed">{view.reason ?? "沒有寫原因"}</Note>;
}

export function ClosedPanel({ view }: { view: OuterView }): ReactNode {
  return <Note name="closed">任務 #{view.issue ?? NONE} 被關掉了，這一次沒有做完。</Note>;
}
