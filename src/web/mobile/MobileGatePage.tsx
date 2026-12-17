import type { ReactNode } from "react";
import type { Task } from "../../shared/model.ts";
import { OfParent, useSubtask } from "../relations/SubtaskContext.tsx";
import { useGateSettingsContext } from "../settings/GateSettingsContext.tsx";
import { MobileReview } from "./MobileReview.tsx";

export type GateKind = "review" | "verify";

// 手機首頁卡片連到哪一個畫面：看狀態標籤。兩種都沒有就是 null，照原來的卡片。
export function gateKindOf(task: Task): GateKind | null {
  if (task.status_labels.some((l) => l === "fac-review-clean" || l === "fac-review-flagged")) return "review";
  if (task.status_labels.includes("fac-evidence")) return "verify";
  return null;
}

const BACK = (
  <a className="m-back" href="#/m">
    ‹ 待決定
  </a>
);

function Heading({ task }: { task: Task }): ReactNode {
  const view = useSubtask(task);
  return (
    <h2>
      #{task.number}
      {view.of === null ? null : (
        <>
          {" "}
          <OfParent of={view.of} link={false} />
        </>
      )}
      {"　"}
      {view.shown}
    </h2>
  );
}

// 審查與驗證兩個手機畫面共用的外殼。先放空殼：之後的塊換掉裡面那一段。
// 任務標題是別人寫的，一律當文字節點放。
export function MobileGatePage({
  kind,
  tasks,
  failure,
  number,
  repo = "",
  parentOf = () => null,
}: {
  kind: GateKind;
  tasks: Task[] | null;
  failure: string | null;
  number: number | null;
  repo?: string;
  // 主任務。判「看過了」要不要出現時，沿用主任務的模式。
  parentOf?: (task: Task) => Pick<Task, "gate_labels"> | null;
}): ReactNode {
  const settings = useGateSettingsContext();
  const name = kind === "review" ? "審查" : "驗證";
  if (failure !== null) {
    return (
      <section aria-label={name}>
        {BACK}
        <p role="alert">讀取失敗：{failure}</p>
      </section>
    );
  }
  if (tasks === null) return <p>讀取中</p>;
  const task = number === null ? null : (tasks.find((t) => t.number === number) ?? null);
  if (task === null) {
    return (
      <section aria-label={name}>
        {BACK}
        <p>{number === null ? "任務編號不合法" : `找不到任務 #${number}`}</p>
      </section>
    );
  }
  if (task.state === "closed") {
    return (
      <section aria-label={name}>
        {BACK}
        <p>任務 #{task.number} 已關掉</p>
      </section>
    );
  }
  if (gateKindOf(task) !== kind) {
    return (
      <section aria-label={name}>
        {BACK}
        <p>這筆現在不在{name}關卡</p>
        <p>
          <a href="#/m">回待決定</a>
        </p>
      </section>
    );
  }
  if (kind === "review") {
    return (
      <section aria-label={name}>
        {BACK}
        <MobileReview key={task.number} task={task} repo={repo} settings={settings} parent={parentOf(task)} />
      </section>
    );
  }
  // 驗證畫面還是空殼，第 4 塊換掉。
  return (
    <section aria-label={name}>
      {BACK}
      <Heading task={task} />
    </section>
  );
}
