import type { ReactNode } from "react";
import styles from "./MachineName.module.css";

// 機器的名稱，下一行灰色小字寫位址。address 是 undefined 只畫名稱（展示版）；空字串那一行照占高度。
// data-machine-address 給用它的畫面調字級。after 放在名稱那一行右邊；data-name-line 給用它的畫面調間距。
export function MachineName({ label, address, after }: { label: ReactNode; address: string | undefined; after?: ReactNode }): ReactNode {
  const line =
    after === undefined ? (
      <span>{label}</span>
    ) : (
      <span className={styles["line"]} data-name-line="">
        {label}
        {after}
      </span>
    );
  if (address === undefined) return after === undefined ? label : line;
  return (
    <span className={styles["name"]}>
      {line}
      <span className={styles["address"]} data-machine-address="">
        {address}
      </span>
    </span>
  );
}
