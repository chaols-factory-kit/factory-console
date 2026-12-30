import { Fragment, useContext, type ReactNode } from "react";
import css from "../../halt/halt.module.css";
import { HaltParts } from "../../halt/HaltParts.tsx";
import { TaskHaltContext } from "../../halt/TaskHaltContext.ts";
import type { WaitLine } from "./waitLine.ts";

// 「等待中」「待派工」那一步展開的內容（specs/task-queued-step/design.md 6 的 B3）。
// 編號的網址格式與 remarkTaskLinks 一樣：#/task/<編號>。
export function WaitBody({ line }: { line: WaitLine }): ReactNode {
  const halt = useContext(TaskHaltContext);
  // 派工暫停中：待派工那一步改寫原因（specs/dispatch-paused design 6 的 B3）。
  if (halt !== null && line.title === "待派工" && line.numbers.length === 0) {
    return (
      <p className={css.note} data-part="scene-text" data-wait-body>
        <HaltParts parts={halt.body} mobile={halt.mobile} />
      </p>
    );
  }
  if (line.numbers.length > 0) {
    const lead = line.title === "等待中" ? "等待 " : "等待子任務 ";
    return (
      <p data-part="scene-text" data-wait-body>
        {lead}
        {line.numbers.map((n, i) => (
          <Fragment key={n}>
            {i === 0 ? null : "、"}
            <a href={`#/task/${n}`}>{`#${n}`}</a>
          </Fragment>
        ))}
        {line.more > 0 ? `，另 ${line.more} 筆` : null}
      </p>
    );
  }
  if (line.text === null) return null;
  return (
    <p data-part="scene-text" data-wait-body>
      {line.text}
    </p>
  );
}
