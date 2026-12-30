import { List as MantineList, UnstyledButton } from "@mantine/core";
import { useEffect, useState, type ReactNode } from "react";
import { LEDGER_ITEMS_MAX, type FactoryLogResponse, type LedgerEntry } from "../../shared/factory-log.ts";
import { Breadcrumb } from "../nav/NavBar.tsx";
import type { Crumb } from "../nav/navModel.ts";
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
  { label: "工廠外迴圈", href: "#/m/outer-loop" },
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

function Row({ entry, open, onToggle }: { entry: LedgerEntry; open: boolean; onToggle: () => void }): ReactNode {
  // 壞列：照原文，不能展開。
  if (entry.kind === "raw") {
    return (
      <div className={styles.raw} data-entry="raw">
        {entry.text}
      </div>
    );
  }
  const title = entry.kind === "upgrade" ? `腳手架更新 ${entry.count} 項` : (entry.title ?? NONE);
  return (
    <div data-entry={entry.kind}>
      <UnstyledButton type="button" className={styles.row} aria-expanded={open} onClick={onToggle}>
        <span className={styles.mark} aria-hidden="true">
          ›
        </span>
        <span className={styles.head}>
          <b className={styles.name}>{title}</b>
          <small className={styles.stations}>{entry.stations ?? NONE}</small>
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
  return (
    <section className={styles.card}>
      {byDay(entries.slice(0, shown)).map((day) => (
        <div key={day.entries[0]!.id} className={styles.day}>
          {day.date === null ? null : <h2 className={styles.date}>{day.date.slice(5)}</h2>}
          {day.entries.map((e) => (
            <Row key={e.id} entry={e} open={openId === e.id} onToggle={() => setOpenId(openId === e.id ? null : e.id)} />
          ))}
        </div>
      ))}
      {entries.length > shown ? (
        <UnstyledButton type="button" className={styles.more} onClick={() => setShown(shown + STEP)}>
          看更早的
        </UnstyledButton>
      ) : null}
    </section>
  );
}

function Body({ log }: { log: FactoryLogResponse | null }): ReactNode {
  if (log === null) return <p className={styles.note}>讀取中</p>;
  if (!log.ok) return <p role="alert">讀不到帳本：{log.reason}</p>;
  if (log.entries.length === 0) return <p className={styles.note}>還沒有紀錄</p>;
  return <List entries={log.entries} />;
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
      <ScaffoldDoor mobile={mobile} />
      <Body log={log} />
    </div>
  );
}
