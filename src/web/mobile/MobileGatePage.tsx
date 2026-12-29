import type { ReactNode } from "react";
import type { Task } from "../../shared/model.ts";
import { useGateSettingsContext } from "../settings/GateSettingsContext.tsx";
import type { ParentGate } from "../task/parentGate.ts";
import { NextBarOrphan } from "../task/NextBar.tsx";
import { MobilePageSkel } from "./MobilePageSkel.tsx";
import { MobileReview } from "./MobileReview.tsx";
import { MobileVerify } from "./MobileVerify.tsx";

export type GateKind = "review" | "verify";

// 手機首頁卡片連到哪一個畫面：看狀態標籤。兩種都沒有就是 null，照原來的卡片。
// PR 已經合併的也是 null：沒有東西要合併或退回。
export function gateKindOf(task: Task): GateKind | null {
  if (task.place?.ship !== undefined) return null;
  if (task.status_labels.some((l) => l === "fac-review-clean" || l === "fac-review-flagged")) return "review";
  if (task.status_labels.includes("fac-evidence")) return "verify";
  return null;
}

const KNOWN_NONE = (): ParentGate => ({ state: "known", parent: null });

const BACK = (
  <a className="m-back" href="#/m">
    ‹ 待決定
  </a>
);

interface MobileGatePageProps {
  kind: GateKind;
  tasks: Task[] | null;
  failure: string | null;
  number: number | null;
  repo?: string;
  // 主任務讀到了沒。判「看過了」要不要出現時，沿用主任務的模式；還不知道就不畫。
  parentGateOf?: (task: Task) => ParentGate;
}

// 審查與驗證兩個手機畫面共用的外殼。
// 成功之後這一筆可能已經不在關卡上（或任務關了），下一筆那一條照樣要在，所以放在最外面接手。
export function MobileGatePage(props: MobileGatePageProps): ReactNode {
  return (
    <>
      <GateBody {...props} />
      {props.number === null ? null : <NextBarOrphan task={{ number: props.number }} flow={false} />}
    </>
  );
}

// 任務標題是別人寫的，一律當文字節點放。
function GateBody({ kind, tasks, failure, number, repo = "", parentGateOf = KNOWN_NONE }: MobileGatePageProps): ReactNode {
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
  if (tasks === null) return <MobilePageSkel />;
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
    const pg = parentGateOf(task);
    return (
      <section aria-label={name}>
        {BACK}
        <MobileReview key={task.number} task={task} repo={repo} settings={settings} parent={pg.state === "known" ? pg.parent : null} parentGate={pg.state} />
      </section>
    );
  }
  // key：從這一頁按「決定下一筆」到另一筆的驗證頁，上一筆的狀態不帶過去。
  return <MobileVerify key={task.number} task={task} repo={repo} />;
}
