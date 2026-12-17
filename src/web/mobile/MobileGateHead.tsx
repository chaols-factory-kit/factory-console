import type { ReactNode } from "react";
import type { PullRequest, Task } from "../../shared/model.ts";
import { OfParent, useSubtask } from "../relations/SubtaskContext.tsx";
import { cellOf, ciText, handsOffToDesktop } from "./gateRules.ts";

// 審查與驗證畫面的頂端：編號、標題、格、CI，與要逐行讀 diff 時的說明。
export function MobileGateHead({ task, pull, repo }: { task: Task; pull: PullRequest | null; repo: string }): ReactNode {
  const view = useSubtask(task);
  const cell = cellOf(task);
  const off = handsOffToDesktop(task);
  return (
    <header className="m-gate-head">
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
      <p className={`m-gate-cell m-gate-cell-${cell?.level ?? "none"}`}>
        {cell === null ? "還沒分級" : `${cell.name}（${cell.scope}、${cell.reversibility}）`}
      </p>
      {pull === null ? null : <p className={`m-gate-ci m-gate-ci-${pull.ci}`}>CI：{ciText(pull)}</p>}
      {off ? (
        <p className="m-gate-off" role="note">
          這一筆要逐行讀 diff，請到 GitHub 或電腦上看。
          {pull === null || repo === "" ? null : (
            <>
              {" "}
              <a href={`https://github.com/${repo}/pull/${pull.number}/files`} target="_blank" rel="noopener noreferrer">
                在 GitHub 看改動檔案
              </a>
            </>
          )}
        </p>
      ) : null}
    </header>
  );
}
