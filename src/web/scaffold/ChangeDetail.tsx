import type { ReactNode } from "react";
import type { ScaffoldChange } from "../../shared/scaffold-diff.ts";
import styles from "./ScaffoldDiffPage.module.css";
import { NOT_NOTED } from "./words.ts";

// 一項改動的改前與改後。腳手架給的字一律當純文字畫。
export function ChangeDetail({ change }: { change: ScaffoldChange | undefined }): ReactNode {
  if (!change?.noted) {
    return (
      <div className={styles.detail}>
        <span className={styles.missing}>{NOT_NOTED}</span>
      </div>
    );
  }
  return (
    <dl className={styles.detail}>
      <dt>改前</dt>
      <dd>{change.before ?? NOT_NOTED}</dd>
      <dt>改後</dt>
      <dd>{change.after ?? NOT_NOTED}</dd>
    </dl>
  );
}
