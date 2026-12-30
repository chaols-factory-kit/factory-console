import { Fragment, type ReactNode } from "react";
import type { PullRequest, Task } from "../../shared/model.ts";
import { useLiveAgeContext } from "../nav/LiveAgeContext.tsx";
import { useBlocked } from "./blocked.ts";
import css from "./MergingLine.module.css";
import { mergingSegments } from "./mergingText.ts";

const queuedPulls = (task: Task): PullRequest[] => task.pulls.filter((p) => p.state === "open" && p.queue != null);

// 一個開著又排在合併佇列裡的 PR 一行，放在按鈕原本的位置（specs/merging-line/ui/merging-line.html）。
// 不在佇列就什麼都不畫。
export function MergingLine({ task, pull }: { task: Task; pull: PullRequest }): ReactNode {
  const { serverNow } = useLiveAgeContext();
  const blocked = useBlocked(task.number);
  if (pull.state !== "open" || pull.queue == null) return null;
  const many = task.pulls.filter((p) => p.state === "open").length > 1;
  // 原因是整筆任務的，只寫在第一行下面。
  const first = queuedPulls(task)[0]?.number === pull.number;
  return (
    <div className={css.merging} data-merging={pull.number}>
      <div className={css.line} role="status">
        <span className={css.dot} aria-hidden />
        <span className={css.text}>
          {many ? (
            <>
              <span className={css.seg}>PR #{pull.number}</span>{" "}
            </>
          ) : null}
          <b className={`${css.seg} ${css.label}`}>合併中</b>
          {mergingSegments(pull.queue, serverNow).map((s) => (
            <Fragment key={s}>
              ，<span className={css.seg}>{s}</span>
            </Fragment>
          ))}
        </span>
      </div>
      {blocked && first ? (
        <p className={css.refused} role="alert">
          沒有送出：這個 PR 已經在合併佇列裡
        </p>
      ) : null}
    </div>
  );
}

// 「退回」原本的位置：每一個在佇列裡的 PR 一行。
export function MergingLines({ task }: { task: Task }): ReactNode {
  return queuedPulls(task).map((p) => <MergingLine key={p.number} task={task} pull={p} />);
}
