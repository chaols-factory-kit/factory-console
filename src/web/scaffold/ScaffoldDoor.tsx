import type { ReactNode } from "react";
import type { ScaffoldView } from "../../shared/scaffold-diff.ts";
import { useReadyWhen } from "../ready/ReadyRegistry.tsx";
import styles from "./ScaffoldDoor.module.css";
import { useScaffoldWatch } from "./useScaffoldDiff.ts";

// 「外迴圈紀錄」標題下通往「與腳手架差異」的入口。有新版是有外框的一整列（log.png），其他狀態一行小連結。
// 各狀態的字照 specs/scaffold-diff/design.md 6.4。

function linkText(view: ScaffoldView): string {
  if (!view.ok) return "查不到";
  switch (view.state) {
    case "latest":
      return "腳手架：已經是最新的";
    case "skipped":
      return "這一版已略過";
    case "upgrading":
      return "正在升級";
    default:
      return "升級停下來了";
  }
}

export function ScaffoldDoor({ mobile }: { mobile: boolean }): ReactNode {
  const { view, settled } = useScaffoldWatch();
  useReadyWhen("scaffold-door", settled);
  if (view === null) return null;
  const href = mobile ? "#/m/scaffold-diff" : "#/scaffold-diff";
  if (view.ok && view.state === "available") {
    return (
      <a className={styles.offer} href={href} data-scaffold-door="offer">
        <span>
          <b>可以升級，有 {view.changes.length} 項改動</b>
          <small>看有什麼不一樣，再決定要不要升級</small>
        </span>
        <i aria-hidden="true">›</i>
      </a>
    );
  }
  return (
    <a className={styles.link} href={href} data-scaffold-door="link">
      {linkText(view)}
    </a>
  );
}
