import { Textarea } from "@mantine/core";
import type { ReactNode } from "react";
import type { Task } from "../../shared/model.ts";
import { isWontDo, useWontDo, wontDoReason } from "../actions/WontDo.tsx";
import { ActionButton, SENT_TEXT } from "../feedback/ActionButton.tsx";
import { Done } from "../icons/index.ts";
import { OfParent, useSubtask } from "../relations/SubtaskContext.tsx";
import { NextBar, NextBarOrphan } from "../task/NextBar.tsx";
import { Text } from "../Text.tsx";
import { MobilePageSkel } from "./MobilePageSkel.tsx";

// 手機的不處理決定頁（specs/next-decision-all-sends/ui/mobile-wont-do.html）。
// 內容與順序跟電腦版的 WontDoActions 一樣；理由在上面跟著捲，輸入框與兩顆按鈕固定在分頁列上方。
// 標題與理由是別人寫的，一律走文字節點或既有的 Text。

const BACK = (
  <a className="m-back" href="#/m">
    ‹ 待決定
  </a>
);

interface MobileWontDoProps {
  tasks: Task[] | null;
  failure: string | null;
  number: number | null;
}

// 成功之後這一筆可能已經不是不處理（或整筆不在清單裡），下一筆那一條照樣要在，所以放在最外面接手。
export function MobileWontDoPage(props: MobileWontDoProps): ReactNode {
  return (
    <>
      <WontDoBody {...props} />
      {props.number === null ? null : <NextBarOrphan task={{ number: props.number }} flow={false} />}
    </>
  );
}

function WontDoBody({ tasks, failure, number }: MobileWontDoProps): ReactNode {
  const notice = (children: ReactNode): ReactNode => (
    <section aria-label="不處理">
      {BACK}
      {children}
    </section>
  );
  if (failure !== null) return notice(<p role="alert">讀取失敗：{failure}</p>);
  if (tasks === null) return <MobilePageSkel />;
  const task = number === null ? null : (tasks.find((t) => t.number === number) ?? null);
  if (task === null) return notice(<p>{number === null ? "任務編號不合法" : `找不到任務 #${number}`}</p>);
  if (!isWontDo(task)) {
    return notice(
      <>
        <p>這筆現在不在不處理</p>
        <p>
          <a href="#/m">回待決定</a>
        </p>
      </>,
    );
  }
  // key：換到另一筆時，上一筆打的字與失敗原因不帶過去。
  return <Decide key={task.number} task={task} />;
}

function Decide({ task }: { task: Task }): ReactNode {
  const view = useSubtask(task);
  const { error, reason, setReason, close, retriage } = useWontDo(task);
  const why = wontDoReason(task);
  // 按過了（按了「留在這裡」之後看得到）：原稿的底部只剩結果那一行，輸入框與按鈕不回來。失敗才回來。
  const pressed = [close, retriage].find((b) => b.state === "sent" || b.state === "ok");
  return (
    <section aria-label="不處理" className="m-wontdo">
      {BACK}
      <div className="m-wontdo-head">
        <small>不處理</small>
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
      </div>
      <h3>判斷不做的理由</h3>
      <div className="m-text">{why === null ? <p>沒有寫理由</p> : <Text>{why}</Text>}</div>
      <NextBar task={task}>
        <div className="m-wontdo-bar">
          {pressed === undefined ? (
            <>
              {error === null ? null : <p role="alert">送出失敗：{error}</p>}
              <Textarea aria-label="送回分辨的理由" placeholder="送回分辨的理由（可不填）" value={reason} onChange={(e) => setReason(e.currentTarget.value)} />
              <div className="m-wontdo-actions">
                <ActionButton {...close} decide />
                <ActionButton {...retriage} decide />
              </div>
            </>
          ) : (
            <span className="next-bar-done" role="status">
              <Done size={16} aria-hidden />
              {pressed.state === "sent" ? SENT_TEXT : pressed.doneLabel}
            </span>
          )}
        </div>
      </NextBar>
    </section>
  );
}
