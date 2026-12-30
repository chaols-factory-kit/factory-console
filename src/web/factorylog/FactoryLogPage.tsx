import { List as MantineList, UnstyledButton } from "@mantine/core";
import { useEffect, useState, type ReactNode } from "react";
import { LEDGER_ITEMS_MAX, type FactoryLogResponse, type LedgerEntry } from "../../shared/factory-log.ts";
import { FilterBar, FilterResult } from "../filters/FilterBar.tsx";
import { matches, type FilterGroup } from "../filters/filterRows.ts";
import { STATION_OPTIONS, stationsOf } from "../filters/stations.ts";
import { useFilters } from "../filters/useFilters.ts";
import { outerHref } from "../map/taskHref.ts";
import { Breadcrumb } from "../nav/NavBar.tsx";
import type { Crumb } from "../nav/navModel.ts";
import { useOuterStatusContext } from "../outer/OuterStatusContext.tsx";
import { useReadyWhen } from "../ready/ReadyRegistry.tsx";
import { ScaffoldDoor } from "../scaffold/ScaffoldDoor.tsx";
import { readFactoryLog } from "./api.ts";
import styles from "./FactoryLogPage.module.css";

// 外迴圈紀錄：工廠改過什麼，一列一件事。只讀。畫面照 docs/design/factory-outer-loop 的「紀錄」。
// 帳本的字一律當純文字畫。

const STEP = 20;
const NONE = "當時沒有記";

// 手機外殼沒有麵包屑，頁面自己畫。電腦版的在 navModel。
const MOBILE_CRUMBS: Crumb[] = [
  { label: "產線", href: "#/m/line" },
  { label: "外迴圈紀錄", href: null },
];

type Change = Extract<LedgerEntry, { kind: "change" }>;

function Field({ name, value }: { name: string; value: string | null }): ReactNode {
  return (
    <>
      <dt>{name}</dt>
      <dd className={value === null ? styles.none : undefined}>{value ?? NONE}</dd>
    </>
  );
}

function ChangeDetail({ entry }: { entry: Change }): ReactNode {
  return (
    <dl className={styles.detail}>
      <Field name="為什麼改" value={entry.why} />
      <Field name="改了什麼" value={entry.what} />
      <Field name="你怎麼說" value={entry.quote} />
      <Field name="改哪個檔案" value={entry.files} />
      {entry.links.length === 0 ? null : (
        <>
          <dt>來源</dt>
          <dd className={styles.links}>
            {entry.links.map((l, i) =>
              l.href === null ? (
                <span key={i}>{l.text}</span>
              ) : (
                <a key={i} href={l.href} target="_blank" rel="noreferrer">
                  {l.text} ›
                </a>
              ),
            )}
          </dd>
        </>
      )}
    </dl>
  );
}

// 搜尋與篩選照 specs/outer-loop-filters/design.md 第 6 節 B4。固定的字（欄名、「當時沒有記」）不算。
function titleOf(entry: LedgerEntry): string | null {
  if (entry.kind === "raw") return entry.text;
  return entry.kind === "upgrade" ? `腳手架更新 ${entry.count} 項` : entry.title;
}

// 點開看得到的字，一欄一個。順序就是帶出那一句時找的順序。
function contentOf(entry: LedgerEntry): string[] {
  if (entry.kind === "raw") return [];
  const fields =
    entry.kind === "upgrade" ? entry.items : [entry.why, entry.what, entry.quote, entry.files, ...entry.links.map((l) => l.text)];
  return fields.filter((f) => f !== null);
}

const textOf = (entry: LedgerEntry): string => [titleOf(entry) ?? "", ...contentOf(entry)].join("\n");

const KINDS = { change: "工廠自己改的", upgrade: "腳手架更新" } as const;

// 壞列沒有站也沒有種類，只在「全部」裡。
const GROUPS: readonly FilterGroup<LedgerEntry>[] = [
  { name: "影響哪一站", options: STATION_OPTIONS, valuesOf: (e) => (e.kind === "raw" ? [] : stationsOf(e.stations)) },
  { name: "種類", options: Object.values(KINDS), valuesOf: (e) => (e.kind === "raw" ? [] : [KINDS[e.kind]]) },
];

// 只標第一個符合的地方。
function Marked({ text, query }: { text: string; query: string }): ReactNode {
  const q = query.trim().toLowerCase();
  const at = q === "" ? -1 : text.toLowerCase().indexOf(q);
  if (at < 0) return text;
  return (
    <>
      {text.slice(0, at)}
      <mark>{text.slice(at, at + q.length)}</mark>
      {text.slice(at + q.length)}
    </>
  );
}

// 標題不符合而內容符合時帶出的那一句：第一個符合的那一欄，符合處往前最多 16 字、往後共 50 字。
function excerptOf(entry: LedgerEntry, query: string): string | null {
  const q = query.trim().toLowerCase();
  if (q === "" || matches(titleOf(entry) ?? "", q)) return null;
  const field = contentOf(entry).find((f) => matches(f, q));
  if (field === undefined) return null;
  const at = field.toLowerCase().indexOf(q);
  // 用字數切，不把一個字切成兩半。
  const before = Array.from(field.slice(0, at));
  const after = Array.from(field.slice(at));
  const head = (before.length > 16 ? "…" : "") + before.slice(-16).join("");
  return head + after.slice(0, 50).join("") + (after.length > 50 ? "…" : "");
}

function Row({ entry, query, open, onToggle }: { entry: LedgerEntry; query: string; open: boolean; onToggle: () => void }): ReactNode {
  // 壞列：照原文，不能展開。
  if (entry.kind === "raw") {
    return (
      <div className={styles.raw} data-entry="raw">
        <Marked text={entry.text} query={query} />
      </div>
    );
  }
  const title = titleOf(entry);
  const excerpt = excerptOf(entry, query);
  return (
    <div data-entry={entry.kind}>
      <UnstyledButton type="button" className={styles.row} aria-expanded={open} onClick={onToggle}>
        <span className={styles.mark} aria-hidden="true">
          ›
        </span>
        <span className={styles.head}>
          <b className={styles.name}>{title === null ? NONE : <Marked text={title} query={query} />}</b>
          <small className={styles.stations}>{entry.stations ?? NONE}</small>
          {excerpt === null ? null : (
            <span className={styles.hit} data-hit>
              <Marked text={excerpt} query={query} />
            </span>
          )}
        </span>
      </UnstyledButton>
      {!open ? null : entry.kind === "change" ? (
        <ChangeDetail entry={entry} />
      ) : (
        <div className={styles.detail}>
          <MantineList className={styles.items}>
            {entry.items.map((item, i) => (
              <MantineList.Item key={i}>{item ?? NONE}</MantineList.Item>
            ))}
            {/* 只有舊寫法列滿 5 項時才知道帳本少記了；整格當一項時，每一項可能都在那一格裡。 */}
            {entry.items.length === LEDGER_ITEMS_MAX && entry.count > entry.items.length ? (
              <MantineList.Item>另有 {entry.count - entry.items.length} 項，帳本沒有記</MantineList.Item>
            ) : null}
          </MantineList>
        </div>
      )}
    </div>
  );
}

// 已經排好的清單，相鄰而同一天的併成一組。
function byDay(entries: LedgerEntry[]): { date: string | null; entries: LedgerEntry[] }[] {
  const days: { date: string | null; entries: LedgerEntry[] }[] = [];
  for (const e of entries) {
    const last = days.at(-1);
    if (last !== undefined && last.date === e.date) last.entries.push(e);
    else days.push({ date: e.date, entries: [e] });
  }
  return days;
}

function List({ entries }: { entries: LedgerEntry[] }): ReactNode {
  const [openId, setOpenId] = useState<string | null>(null);
  const [shown, setShown] = useState(STEP);
  // 整份紀錄進去篩，篩完才分批。篩選或搜尋一變，從最近的重新顯示，打開的收起。
  const filters = useFilters(entries, GROUPS, {
    textOf,
    onChange: () => {
      setShown(STEP);
      setOpenId(null);
    },
  });
  const query = filters.state.text;
  return (
    <>
      {filters.show ? (
        <FilterBar
          chips={filters.chips}
          pick={filters.pick}
          picked={Object.keys(filters.state.picked).length}
          search={{ label: "搜尋外迴圈紀錄", placeholder: "找標題或內容", value: query, onChange: filters.setText }}
        />
      ) : null}
      <section className={styles.card}>
        <FilterResult active={filters.active} matched={filters.rows.length} total={filters.total} clear={filters.clear} />
        {byDay(filters.rows.slice(0, shown)).map((day) => (
          <div key={day.entries[0]!.id} className={styles.day}>
            {day.date === null ? null : <h2 className={styles.date}>{day.date.slice(5)}</h2>}
            {day.entries.map((e) => (
              <Row key={e.id} entry={e} query={query} open={openId === e.id} onToggle={() => setOpenId(openId === e.id ? null : e.id)} />
            ))}
          </div>
        ))}
        {filters.rows.length > shown ? (
          <UnstyledButton type="button" className={styles.more} onClick={() => setShown(shown + STEP)}>
            看更早的
          </UnstyledButton>
        ) : null}
      </section>
    </>
  );
}

function Body({ log }: { log: FactoryLogResponse | null }): ReactNode {
  if (log === null) return <p className={styles.note}>讀取中</p>;
  if (!log.ok) return <p role="alert">讀不到帳本：{log.reason}</p>;
  if (log.entries.length === 0) return <p className={styles.note}>還沒有紀錄</p>;
  return <List entries={log.entries} />;
}

// 往下一層的入口：沒有頁首 icon 的時候，也要有路到最近一次（specs/outer-loop-entry 需求 5）。
// 還沒讀到、從來沒跑過不畫；讀不到照畫，點進去看得到讀不到的原因。
function LatestDoor({ mobile }: { mobile: boolean }): ReactNode {
  const { status } = useOuterStatusContext();
  if (status === null || (status.ok && !status.ran)) return null;
  return (
    <a className={styles.latest} href={outerHref(mobile)}>
      看最近一次外迴圈 ›
    </a>
  );
}

export function FactoryLogPage({ mobile = false }: { mobile?: boolean } = {}): ReactNode {
  const [log, setLog] = useState<FactoryLogResponse | null>(null);
  // 打開這一頁讀一次，不輪詢。
  useEffect(() => {
    let gone = false;
    void readFactoryLog(window.location.search).then((res) => {
      if (!gone) setLog(res);
    });
    return () => {
      gone = true;
    };
  }, []);
  useReadyWhen("factory-log", log !== null);
  return (
    <div className={styles.page}>
      {mobile ? <Breadcrumb crumbs={MOBILE_CRUMBS} /> : null}
      <h1 className={styles.title}>外迴圈紀錄</h1>
      <p className={styles.sub}>工人的做法、規則、派工的改動。產品的改動在「更新日誌」。</p>
      <div className={styles.doors}>
        <LatestDoor mobile={mobile} />
        <ScaffoldDoor mobile={mobile} />
      </div>
      <Body log={log} />
    </div>
  );
}
