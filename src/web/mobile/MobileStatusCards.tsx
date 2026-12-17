import type { ReactNode } from "react";
import type { Task } from "../../shared/model.ts";
import type { RelationsInput } from "../../shared/waiting-on.ts";
import type { PollStamp } from "../poll/stamps.ts";
import { useHandlingCtx } from "../state/useHandlingCtx.ts";
import { computeCards } from "../standing/cells.ts";
import { useStationRuns } from "../standing/useStationRuns.ts";

interface MobileStatusCardsProps {
  tasks: Task[];
  now: string;
  pollAt?: PollStamp | null;
  relations?: RelationsInput;
}

// 手機的現況卡：與電腦版 StatusRow 同一個 computeCards，只畫標題與數字。
// 不是連結、沒有點擊處理，也不畫下段清單。
export function MobileStatusCards({ tasks, now, pollAt = null, relations = { phase: "loading" } }: MobileStatusCardsProps): ReactNode {
  const runs = useStationRuns(pollAt);
  const handling = useHandlingCtx(tasks);
  const cards = computeCards(tasks, now, runs, relations, handling);
  return (
    <section className="m-status-cards" aria-label="現況">
      {cards.map((c) => (
        <div key={c.key} data-cell={c.key} className="m-status-card">
          <span className="m-status-label">{c.label}</span>
          {c.failed ? (
            <span className="m-status-failed">讀取失敗</span>
          ) : (
            <span className="m-status-count num-tabular" data-count="">
              {c.count}
            </span>
          )}
        </div>
      ))}
    </section>
  );
}
