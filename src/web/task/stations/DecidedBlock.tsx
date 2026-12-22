import { List } from "@mantine/core";
import type { ReactNode } from "react";
import type { DecisionStation, Task } from "../../../shared/model.ts";
import { formatTime } from "../../time.ts";
import { decisionKey } from "../decisionKey.ts";
import { ACTION, WHO } from "../decisionLine.ts";
import { decisionsFor } from "./rounds.ts";

// 這一站的決定全文，放在站的內容之後、決定按鈕之前。沒有決定不畫。
export function DecidedBlock({ task, station }: { task: Task; station: DecisionStation }): ReactNode {
  const list = decisionsFor(task, station);
  if (list.length === 0) return null;
  return (
    <section className="decided-block" aria-label="決定過的">
      <h3 className="decided-title">決定過的</h3>
      <List listStyleType="none" className="decided-list">
        {list.map((d) => (
          <List.Item key={decisionKey(task, d)} className="decided-item" data-decision-key={decisionKey(task, d)}>
            <div className="decided-meta">
              {WHO[d.who]}
              {ACTION[d.station]}
              <span className="decided-time">{formatTime(d.at)}</span>
            </div>
            <div className="decided-result">{d.result}</div>
          </List.Item>
        ))}
      </List>
    </section>
  );
}
