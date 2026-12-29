import { UnstyledButton } from "@mantine/core";
import type { ReactNode } from "react";
import { OUTER_STATIONS, type OuterStation, type OuterView } from "../../shared/outer-loop.ts";
import { Icon } from "../icons/Icon.tsx";
import { Done, OuterStationIcon } from "../icons/index.ts";
import styles from "./OuterLoopPage.module.css";

type Mark = "done" | "now" | "todo";

// 走完的打勾，現在那一站標出來。finding 分不出是哪一站，前三站一起標進行中（design 問題 2），
// 所以看 phase，不能只看 station。
function markOf(view: OuterView, name: OuterStation): Mark {
  if (view.phase === "done") return "done";
  if (view.phase === "finding") return view.reached.includes(name) ? "now" : "todo";
  if (view.station === null) return "todo";
  const at = OUTER_STATIONS.indexOf(view.station);
  const i = OUTER_STATIONS.indexOf(name);
  return i < at ? "done" : i === at ? "now" : "todo";
}

// 六站。走到過的點得開；還沒走到的不能點。
export function Stations({ view, selected, onPick }: { view: OuterView; selected: OuterStation | null; onPick: (name: OuterStation) => void }): ReactNode {
  return (
    <div className={styles.stations} role="list" aria-label="六站">
      {OUTER_STATIONS.map((name, i) => {
        const mark = markOf(view, name);
        const open = view.reached.includes(name);
        const on = view.phase === "finding" ? mark === "now" : selected === name;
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
              aria-pressed={on}
              aria-current={mark === "now" ? "step" : undefined}
              disabled={!open}
              onClick={() => onPick(name)}
            >
              <span className={styles.dot} aria-hidden="true">
                {mark === "done" ? <Icon of={Done} size={14} /> : i + 1}
              </span>
              <span className={styles.stationName}>
                <Icon of={OuterStationIcon[name]} size={14} />
                {name}
              </span>
            </UnstyledButton>
          </div>
        );
      })}
    </div>
  );
}
