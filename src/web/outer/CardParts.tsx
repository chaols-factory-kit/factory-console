import type { ReactNode } from "react";
import { Icon } from "../icons/Icon.tsx";
import { Done } from "../icons/index.ts";
import styles from "./OuterLoopPage.module.css";
import { ProductStations } from "./StationPanels.tsx";

// 建議卡與選擇卡共用的幾塊。樣子照 docs/design/factory-outer-loop/mock.html。

// 卡頭：建議幾、哪一站。一張卡管好幾個建議時一個一組。
export function CardTop({ of, unsure = false }: { of: { k: number; station: string | null }[]; unsure?: boolean }): ReactNode {
  return (
    <div className={styles.top}>
      {of.map(({ k, station }) => (
        <span key={k} className={styles.topItem}>
          <b>建議 {k}</b>
          {station === null ? null : (
            <span className={styles.tag}>
              <ProductStations names={station} />
            </span>
          )}
        </span>
      ))}
      {unsure ? (
        <span className={styles.tag} data-tone="unsure">
          可能是腳手架層級
        </span>
      ) : null}
    </div>
  );
}

// 按過之後取代按鈕的那一行。
export function Decided({ label, note }: { label: string; note: string }): ReactNode {
  return (
    <div className={styles.decided} data-decided="">
      <b>
        <Icon of={Done} size={14} />
        {label}
      </b>
      <span className={styles.dim}>{note}</span>
    </div>
  );
}

export function SendError({ error }: { error: string | null }): ReactNode {
  return error === null ? null : (
    <p role="alert" className={styles.error}>
      送出失敗：{error}
    </p>
  );
}
