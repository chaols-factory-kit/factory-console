import type { ReactNode } from "react";
import { SHOWCASE } from "../showcase/flag.ts";
import styles from "./FactoryLogPage.module.css";

// 更新日誌頁最上面那一整列的入口。展示版不收這一頁，不畫。
export function FactoryLogDoor({ mobile = false }: { mobile?: boolean }): ReactNode {
  if (SHOWCASE) return null;
  return (
    <a className={styles.door} href={mobile ? "#/m/outer-loop-log" : "#/outer-loop-log"}>
      <b>外迴圈紀錄</b>
      <span aria-hidden="true">›</span>
    </a>
  );
}
