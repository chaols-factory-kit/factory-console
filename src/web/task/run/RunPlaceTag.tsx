import { createContext, useContext, type ReactNode } from "react";
import { useMachinesContext } from "../../machines/MachinesContext.tsx";
import { formatHm } from "../stepper/stepTime.ts";
import css from "./RunPlaceTag.module.css";

// 「在輔機跑」與連不上（specs/multi-machine design 第 6 節 Boundary 5）。在主機跑的什麼都不畫。

// 開著的那一站正在跑時是任務編號，其他是 null。任務頁與手機的站內容給。
export const RunPlaceContext = createContext<number | null>(null);

export function RunPlaceTag(): ReactNode {
  const number = useContext(RunPlaceContext);
  const data = useMachinesContext();
  const place = data?.tasks.find((t) => t.task === number);
  const row = data?.machines.find((m) => m.key === place?.machine);
  if (row === undefined) return null;
  // 「輔機 A」後面接中文要空一格。
  const name = /[A-Z]$/.test(row.label) ? `${row.label} ` : row.label;
  return (
    <span className={css.place} data-part="run-place">
      <span className={css.tag}>在{name}跑</span>
      {row.state === "lost" ? (
        <span className={css.lost} data-part="run-place-lost">
          {name}連不上{row.last_seen === null ? "" : `，最後看到 ${formatHm(Date.parse(row.last_seen))}`}
        </span>
      ) : null}
    </span>
  );
}
