import { Text as MText } from "@mantine/core";
import type { ReactNode } from "react";
import type { PullRequest, SpecFeature, Task, TaskState } from "../../shared/model.ts";
import { shipText } from "../../shared/ship.ts";
import { Merge } from "../actions/Merge.tsx";
import { ReviewPanel } from "../actions/Review.tsx";
import { StepBack } from "../actions/StepBack.tsx";
import { Triage } from "../actions/Triage.tsx";
import { WontDoActions } from "../actions/WontDo.tsx";
import { Heading } from "../heading/Heading.tsx";
import { StationName } from "../icons/StationName.tsx";
import { Notes } from "../line/StationPanel.tsx";
import { Skel } from "../skeleton/Skel.tsx";
import { ApprovalBar } from "../specs/ApprovalBar.tsx";
import { sourceText } from "./sourceText.ts";

// 規格那一道文件的讀取狀態。none 是這筆任務沒有規格（不在規格關卡才會有）。
export type SpecState =
  | { phase: "idle" }
  | { phase: "none" }
  | { phase: "loading" }
  | { phase: "loaded"; feature: SpecFeature }
  | { phase: "failed"; reason: string };

export const STATE_TEXT: Record<TaskState, string> = {
  running: "進行中",
  waiting: "待決定",
  queued: "待派工",
};

export function Sentence({ task }: { task: Task }): ReactNode {
  const place = task.place;
  if (place === null) return <MText>這筆任務已經關掉。</MText>;
  if (place.box === "異常") return <MText>狀態標籤異常：{task.line.anomaly_reasons.join("；")}</MText>;
  if (place.box === "實作") {
    return <MText>{place.state === "running" ? "工人正在實作。" : "實作站排隊中，等派工起工人。"}</MText>;
  }
  if (place.box === "上線" || place.box === "監控") {
    return (
      <MText>
        <StationName box={place.box}>站</StationName>：{shipText(place) ?? STATE_TEXT[place.state]}。
      </MText>
    );
  }
  return (
    <MText>
      在「<StationName box={place.box} />」，{STATE_TEXT[place.state]}。
    </MText>
  );
}

function SpecGate({ spec, onDone }: { spec: SpecState; onDone: () => void }): ReactNode {
  if (spec.phase === "loading" || spec.phase === "idle") {
    return (
      <div role="status" aria-label="讀取中">
        <Skel w="100%" h="3em" />
      </div>
    );
  }
  if (spec.phase === "failed") return <MText role="alert">讀不到規格：{spec.reason}</MText>;
  if (spec.phase === "none") return <MText>這筆任務沒有規格。</MText>;
  return <ApprovalBar feature={spec.feature} onDone={onDone} />;
}

function openPulls(task: Task): PullRequest[] {
  return task.pulls.filter((p) => p.state === "open");
}

// 「現在」：這筆任務現在在哪一站、要廠主做什麼。按鈕只在這裡。
// 退回上一個標籤放最下面，每一框都有（沒有上一個標籤時 StepBack 自己不畫）。
export function Now({
  task,
  spec,
  onSpecDone,
  onDone,
}: {
  task: Task;
  spec: SpecState;
  onSpecDone: () => void;
  onDone?: () => void;
}): ReactNode {
  const box = task.place?.box ?? null;
  const done = onDone ? { onDone } : {};
  const pulls = openPulls(task);
  let body: ReactNode;
  if (box === "規格關卡") {
    body = <SpecGate spec={spec} onDone={onSpecDone} />;
  } else if (box === "審查關卡") {
    body = pulls.length === 0 ? <MText>沒有開著的 PR</MText> : pulls.map((p) => <ReviewPanel key={p.number} pull={p} taskNumber={task.number} {...done} />);
  } else if (box === "驗證關卡") {
    body =
      pulls.length === 0 ? (
        <MText>沒有開著的 PR</MText>
      ) : (
        <>
          <Notes station="驗證" pulls={pulls} />
          {pulls.map((p) => (
            <Merge key={p.number} task={task} pull={p} {...done} />
          ))}
        </>
      );
  } else if (box === "待補充" || box === "待裁決") {
    const from = sourceText(task);
    body = (
      <>
        {from === null ? null : <MText className="stopped-from">{from === "待開工" ? from : `來源：${from}`}</MText>}
        <Triage task={task} {...done} />
      </>
    );
  } else if (box === "不處理") {
    body = (
      <>
        <Sentence task={task} />
        <WontDoActions task={task} {...done} />
      </>
    );
  } else {
    body = <Sentence task={task} />;
  }
  const sub =
    task.place === null ? (
      "已關掉"
    ) : (
      <>
        <StationName box={task.place.box} /> · {shipText(task.place) ?? STATE_TEXT[task.place.state]}
      </>
    );
  return (
    <section data-block="now" aria-label="目前">
      <Heading title="目前" sub={sub} help="目前" />
      {body}
      <StepBack task={task} {...done} />
    </section>
  );
}
