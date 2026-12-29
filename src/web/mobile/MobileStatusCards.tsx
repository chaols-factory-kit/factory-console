import { UnstyledButton } from "@mantine/core";
import { useState, type ReactNode } from "react";
import type { Task } from "../../shared/model.ts";
import type { RelationsInput } from "../../shared/waiting-on.ts";
import { useHeld } from "../actions/sentDecision.ts";
import { useMachinesContext } from "../machines/MachinesContext.tsx";
import type { PollStamp } from "../poll/stamps.ts";
import { Skel } from "../skeleton/Skel.tsx";
import { QueueCheckChip } from "../state/QueueCheckChip.tsx";
import { useHandlingCtx } from "../state/useHandlingCtx.ts";
import { computeCards, type CellKey } from "../standing/cells.ts";
import { useStationRuns } from "../standing/useStationRuns.ts";
import styles from "./MobileStatusCards.module.css";

interface MobileStatusCardsProps {
  tasks: Task[];
  now: string;
  pollAt?: PollStamp | null;
  relations?: RelationsInput;
}

// 手機的現況卡：與電腦版 StatusRow 同一個 computeCards。
// 點卡在 2×2 下面展開那張卡的任務；列是 #/task/N 連結，由 MobileLine 的 GithubLinks 攔下。
export function MobileStatusCards({ tasks, now, pollAt = null, relations = { phase: "loading" } }: MobileStatusCardsProps): ReactNode {
  const runs = useStationRuns(pollAt);
  const handling = useHandlingCtx(tasks);
  // 已送出的決定不算進待決定卡，跟電腦版同一個判法。
  const held = useHeld(tasks);
  const machines = useMachinesContext();
  const cards = computeCards(tasks, now, runs, relations, handling, held, machines);
  const [open, setOpen] = useState<CellKey | null>(null);
  const opened = cards.find((c) => c.key === open) ?? null;
  // 有卡多一行紅字時同一列會被拉高：四張的字都靠上，標題才對得齊。
  const lostRow = cards.some((c) => c.machines?.some((m) => m.bad));
  return (
    <>
      <section className="m-status-cards" aria-label="現況" data-lost-row={lostRow ? "" : undefined}>
        {cards.map((c) => (
          <UnstyledButton
            key={c.key}
            type="button"
            data-cell={c.key}
            aria-expanded={open === c.key}
            className={open === c.key ? "m-status-card m-status-card-open" : "m-status-card"}
            onClick={() => setOpen(open === c.key ? null : c.key)}
          >
            <span className="m-status-label">{c.label}</span>
            {c.failed ? (
              <span className="m-status-failed">讀取失敗</span>
            ) : (
              <span className="m-status-count num-tabular" data-count="">
                {c.count}
              </span>
            )}
            {/* 小卡只寫筆數；輔機連不上的一台一行。 */}
            {c.machines
              ?.filter((m) => m.bad)
              .map((m) => (
                <span key={m.key} className={styles.lost} data-lost="">
                  {m.text}
                </span>
              ))}
          </UnstyledButton>
        ))}
      </section>
      {opened !== null && (
        <section className="m-card-items" aria-label={opened.label}>
          <h3 className="m-card-items-title">{opened.label}</h3>
          {opened.failed ? (
            <p className="m-card-empty">這張卡讀取失敗，列不出任務</p>
          ) : opened.loading === true ? (
            <div className="m-card-empty" role="status" aria-label="讀取中">
              <Skel shape="pill" w="60%" h="1em" />
            </div>
          ) : opened.items.length === 0 ? (
            <p className="m-card-empty">沒有任務</p>
          ) : (
            opened.items.map((item) => (
              <a key={item.number} href={item.href} className="m-card-row">
                <span className="m-card-num num-tabular">#{item.number}</span>
                <span className="m-card-title">
                  {item.title ?? "（沒有標題）"}
                  {/* 標記另起一行：跟標題擠同一行，字會斷在中間。 */}
                  {item.checking === true ? (
                    <>
                      <br />
                      <QueueCheckChip />
                    </>
                  ) : null}
                </span>
                <span className="m-card-pill">{item.pill}</span>
              </a>
            ))
          )}
        </section>
      )}
    </>
  );
}
