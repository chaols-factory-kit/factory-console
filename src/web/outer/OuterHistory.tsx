import { useEffect, useState, type ReactNode } from "react";
import type { FactoryLogResponse, LedgerEntry } from "../../shared/factory-log.ts";
import { readFactoryLog } from "../factorylog/api.ts";
import styles from "./OuterLoopPage.module.css";
import { ProductStations } from "./StationPanels.tsx";

// 「以前改過的」：帳本最近 4 條。帳本裡的都是改好了的，狀態固定寫「已生效」。

const SHOWN = 4;

function Row({ entry }: { entry: LedgerEntry }): ReactNode {
  const title = entry.kind === "raw" ? entry.text : entry.kind === "upgrade" ? `腳手架更新 ${entry.items.length} 項` : (entry.title ?? "當時沒有記");
  const stations = entry.kind === "raw" ? null : entry.stations;
  return (
    <div role="listitem" className={styles.row}>
      <span className={styles.dim}>{entry.date?.slice(5) ?? ""}</span>
      <span className={`${styles.dim} ${styles.where}`}>{stations === null ? null : <ProductStations names={stations} />}</span>
      <span>{title}</span>
      <span className={styles.dim}>已生效</span>
    </div>
  );
}

function Body({ log }: { log: FactoryLogResponse | null }): ReactNode {
  if (log === null) return <p className={styles.dim}>讀取中</p>;
  if (!log.ok) return <p role="alert">讀不到以前改過的：{log.reason}</p>;
  if (log.entries.length === 0) return <p className={styles.dim}>還沒有紀錄</p>;
  return (
    <div role="list" className={styles.rows}>
      {log.entries.slice(0, SHOWN).map((e) => (
        <Row key={e.id} entry={e} />
      ))}
    </div>
  );
}

// hidden：看前四站時不畫，但元件留著，帳本才不會重讀。
export function OuterHistory({ hidden, mobile }: { hidden: boolean; mobile: boolean }): ReactNode {
  const [log, setLog] = useState<FactoryLogResponse | null>(null);
  useEffect(() => {
    let gone = false;
    void readFactoryLog(window.location.search).then((res) => {
      if (!gone) setLog(res);
    });
    return () => {
      gone = true;
    };
  }, []);
  return (
    <section className={styles.history} data-outer-history hidden={hidden}>
      <h2 className={styles.historyTitle}>以前改過的</h2>
      <Body log={log} />
      <a className={styles.all} href={mobile ? "#/m/outer-loop-log" : "#/outer-loop-log"}>
        看全部外迴圈紀錄 ›
      </a>
    </section>
  );
}
