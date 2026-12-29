import type { ReactNode, RefObject } from "react";
import type { RunRecord } from "../../../shared/run-record.ts";
import { Text } from "../../Text.tsx";
import { feedbackParts } from "../run/callCost.ts";
import { AllCalls, CountLine, Fold } from "./PositionCalls.tsx";
import css from "./position.module.css";
import { splitAt, type Split } from "./splitLine.ts";

// 停在工人最後說的一句：展開動作、工人最後說、工廠回饋。只框指到的那一行。

function Section({ part, title, text, split, frameRef }: { part: string; title: string; text: string; split: Split | null; frameRef: RefObject<HTMLElement | null> }): ReactNode {
  return (
    <div data-part={part}>
      <h3 className={css.title}>{title}</h3>
      {split === null ? (
        <Text>{text}</Text>
      ) : (
        <>
          {split.before.trim() === "" ? null : <Text>{split.before}</Text>}
          <div className={`${css.framed} ${css.said}`} data-framed="true" ref={frameRef as RefObject<HTMLDivElement | null>}>
            <Text>{split.hit}</Text>
          </div>
          {split.after.trim() === "" ? null : <Text>{split.after}</Text>}
        </>
      )}
    </div>
  );
}

export function PositionSaid({ record, id, frameRef }: { record: RunRecord; id: string; frameRef: RefObject<HTMLElement | null> }): ReactNode {
  const running = record.alive === "running";
  const { body, feedback } = running ? { body: "", feedback: "" } : feedbackParts(record.summary ?? "");
  const inBody = splitAt(body, id);
  // 前面那一段找到了就不再找：兩行一模一樣框第一行。
  const inFeedback = inBody === null ? splitAt(feedback, id) : null;
  return (
    <>
      {running ? (
        <p className={css.note}>工人還沒說完</p>
      ) : inBody === null && inFeedback === null ? (
        <p className={css.note}>紀錄已經不在</p>
      ) : null}
      <Fold show="展開動作" hide="收起動作">
        <CountLine record={record} />
        <AllCalls record={record} />
      </Fold>
      {body.trim() === "" ? null : <Section part="said" title="工人最後說" text={body} split={inBody} frameRef={frameRef} />}
      {feedback === "" ? null : <Section part="feedback" title="工廠回饋" text={feedback} split={inFeedback} frameRef={frameRef} />}
    </>
  );
}
