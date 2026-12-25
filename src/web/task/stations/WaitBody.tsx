import { Fragment, type ReactNode } from "react";
import type { WaitLine } from "./waitLine.ts";

// 「等待中」「待派工」那一步展開的內容（specs/task-queued-step/design.md 6 的 B3）。
// 編號的網址格式與 remarkTaskLinks 一樣：#/task/<編號>。
export function WaitBody({ line }: { line: WaitLine }): ReactNode {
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
