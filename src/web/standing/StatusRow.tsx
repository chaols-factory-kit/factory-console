import type { ReactNode } from "react";
import type { Task } from "../../shared/model.ts";
import type { RelationsInput } from "../../shared/waiting-on.ts";
import { useHeld } from "../actions/sentDecision.ts";
import type { LoadGap } from "../load/gaps.ts";
import { useMachinesContext } from "../machines/MachinesContext.tsx";
import type { PollStamp } from "../poll/stamps.ts";
import { useHandlingCtx } from "../state/useHandlingCtx.ts";
import { computeCards } from "./cells.ts";
import { StatusCard } from "./StatusCard.tsx";
import { useStationRuns } from "./useStationRuns.ts";

// 現況四張卡，順序：待決定、重大、進行中、待派工。
// 卡的字都來自 cells.ts 的 computeCards；這裡只排版。
export function StatusRow({
  tasks,
  now,
  pollAt = null,
  gaps,
  relations = { phase: "loading" },
}: {
  tasks: Task[];
  now: string;
  pollAt?: PollStamp | null;
  gaps: LoadGap[];
  relations?: RelationsInput;
}): ReactNode {
  const runs = useStationRuns(pollAt);
  const handling = useHandlingCtx(tasks);
  const held = useHeld(tasks);
  const machines = useMachinesContext();
  const cards = computeCards(tasks, now, runs, relations, handling, held, machines);
  const lessSpecs = gaps.some((g) => g.key === "specs");
  return (
    <section id="waiting" aria-label="待決定" className="map-stats">
      <div className="map-stats-row">
        {cards.map((c) => (
          <StatusCard key={c.key} card={c} lessSpecs={lessSpecs} />
        ))}
      </div>
    </section>
  );
}
