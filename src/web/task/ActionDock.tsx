import { Text as MText } from "@mantine/core";
import type { ReactNode } from "react";
import type { PullRequest, Task } from "../../shared/model.ts";
import { Merge } from "../actions/Merge.tsx";
import { ReviewPanel } from "../actions/Review.tsx";
import { StepBack } from "../actions/StepBack.tsx";
import { Triage } from "../actions/Triage.tsx";
import { WontDoActions } from "../actions/WontDo.tsx";
import { Sentence, type SpecState } from "../detail/Now.tsx";
import { sourceText } from "../detail/sourceText.ts";

const openPulls = (t: Task): PullRequest[] => t.pulls.filter((p) => p.state === "open");

// 底部固定列。只在選中的站就是等你決定的那一站、而且是最新一輪時出現（呼叫的一側判）。
// 內容是現有的動作元件原樣搬，不新增任何會改 GitHub 狀態的按鈕。
// 退回上一個標籤收進「其他動作」摺疊，預設收合。
export function ActionDock({
  task,
  onDone,
}: {
  task: Task;
  // 規格站的核准在 SpecBar，這兩個不再用；留著讓呼叫的一側不用改。
  spec?: SpecState;
  onSpecDone?: () => void;
  onDone?: () => void;
}): ReactNode {
  const box = task.place?.box ?? null;
  const done = onDone ? { onDone } : {};
  const pulls = openPulls(task);
  let body: ReactNode;
  if (box === "規格關卡") {
    // 規格站的核准與退回在 SpecBar（規格站只有一組）。
    body = null;
  } else if (box === "審查關卡") {
    body = pulls.length === 0 ? <MText>沒有開著的 PR</MText> : pulls.map((p) => <ReviewPanel key={p.number} pull={p} {...done} />);
  } else if (box === "驗證關卡") {
    body =
      pulls.length === 0 ? (
        <MText>沒有開著的 PR</MText>
      ) : (
        pulls.map((p) =>
          p.evidence === null ? (
            <MText key={p.number} className="dock-no-evidence">{`PR #${p.number}：沒有證據，不能合併`}</MText>
          ) : (
            <Merge key={p.number} task={task} pull={p} {...done} />
          ),
        )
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
  return (
    <div className="action-dock" data-block="action-dock" role="region" aria-label="動作">
      {body}
      {pulls.map((p) => (
        <MText key={p.number} size="sm" className="decide-scope">{`一次只作用在 PR #${p.number}`}</MText>
      ))}
      <details className="dock-more" data-block="other-actions">
        <summary>其他動作</summary>
        <StepBack task={task} {...done} />
      </details>
    </div>
  );
}
