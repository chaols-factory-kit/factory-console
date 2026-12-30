import type { ReactNode } from "react";
import styles from "./MachineName.module.css";

// 機器的名稱，下一行灰色小字寫位址。address 是 undefined 只畫名稱（展示版）；空字串那一行照占高度。
// data-machine-address 給用它的畫面調字級。
export function MachineName({ label, address }: { label: string; address: string | undefined }): ReactNode {
  if (address === undefined) return label;
  return (
    <span className={styles["name"]}>
      <span>{label}</span>
      <span className={styles["address"]} data-machine-address="">
        {address}
      </span>
    </span>
  );
}
