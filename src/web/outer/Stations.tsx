import { UnstyledButton } from "@mantine/core";
import type { ReactNode } from "react";
import { OUTER_STATIONS, type OuterStation, type OuterView } from "../../shared/outer-loop.ts";
import { Icon } from "../icons/Icon.tsx";
import { Done, OuterStationIcon } from "../icons/index.ts";
import styles from "./OuterLoopPage.module.css";

type Mark = "done" | "now" | "todo";

// 走完的打勾，現在那一站標出來。finding 分不出是哪一站，前三站都算現在（下面包成一組），
// 所以看 phase，不能只看 station。
function markOf(view: OuterView, name: OuterStation): Mark {
  if (view.phase === "done") return "done";
  if (view.phase === "finding") return view.reached.includes(name) ? "now" : "todo";
  if (view.station === null) return "todo";
  const at = OUTER_STATIONS.indexOf(view.station);
  const i = OUTER_STATIONS.indexOf(name);
  return i < at ? "done" : i === at ? "now" : "todo";
}

// 圈加站名。按鈕與組裡的站共用。
function face(name: OuterStation, mark: Mark): ReactNode {
  return (
    <>
      <span className={styles.dot} aria-hidden="true">
        {mark === "done" ? <Icon of={Done} size={14} /> : OUTER_STATIONS.indexOf(name) + 1}
      </span>
      <span className={styles.stationName}>
        <Icon of={OuterStationIcon[name]} size={14} />
        {name}
      </span>
    </>
  );
}

// 六站。走到過的點得開；還沒走到的不能點。
// 還在跑時前三站是同一個工人一次做完：包成一組，不是按鈕，「目前步驟」是那一組。
export function Stations({ view, selected, onPick }: { view: OuterView; selected: OuterStation | null; onPick: (name: OuterStation) => void }): ReactNode {
  const grouped = view.phase === "finding" ? OUTER_STATIONS.filter((n) => view.reached.includes(n)) : [];
  return (
    <div className={styles.stations} role="list" aria-label="六站">
      {grouped.length === 0 ? null : (
        <div role="listitem" className={styles.group}>
          <div role="group" aria-label={`${grouped.join("、")}，進行中`} aria-current="step">
            <div className={styles.groupRow} role="list">
              {grouped.map((name) => (
                <div key={name} role="listitem" className={styles.station} data-mark="now">
                  <span className={styles.groupStation} data-station={name} data-state="now">
                    {face(name, "now")}
                  </span>
                </div>
              ))}
            </div>
            {/* 念法已經在那一組的名稱裡。 */}
            <div className={styles.running} aria-hidden="true">
              <span className={styles.runningBadge}>進行中</span>
            </div>
          </div>
        </div>
      )}
      {OUTER_STATIONS.filter((n) => !grouped.includes(n)).map((name) => {
        const mark = markOf(view, name);
        const open = view.reached.includes(name);
        // 輪到廠主決定的那一站用另一個顏色。
        const mine = name === "決定" && mark === "now" && view.phase === "deciding" && view.count > 0;
        return (
          <div key={name} role="listitem" className={styles.station} data-mark={mark}>
            <UnstyledButton
              type="button"
              className={styles.stationButton}
              data-station={name}
              data-state={mark}
              data-mine={mine || undefined}
              aria-pressed={selected === name}
              aria-current={mark === "now" ? "step" : undefined}
              disabled={!open}
              onClick={() => onPick(name)}
            >
              {face(name, mark)}
            </UnstyledButton>
          </div>
        );
      })}
    </div>
  );
}
