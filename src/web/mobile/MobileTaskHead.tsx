import { UnstyledButton } from "@mantine/core";
import type { ReactNode } from "react";
import { taskHandling } from "../../shared/handling.ts";
import { kindName } from "../../shared/kind-name.ts";
import type { Task } from "../../shared/model.ts";
import type { StationKey } from "../../shared/task-stations.ts";
import { minutesAgo } from "../detail/CacheNote.tsx";
import type { RelationsState, RelationView } from "../relations/useRelations.ts";
import { SeverityBadge } from "../severity/SeverityBadge.tsx";
import { SHOWCASE } from "../showcase/flag.ts";
import { HANDLING_NAME } from "../state/AutoMark.tsx";
import { useHandlingCtx } from "../state/useHandlingCtx.ts";
import { Moved } from "../task/Moved.tsx";

// 手機任務頁頂端（specs/mobile-task-page-subtract 的 A）。只讀：唯一的 button 是狀態那一行，按了只換展開哪一站。
// 標題是別人寫的字，一律當文字節點放。

function SeverityRow({ task }: { task: Task }): ReactNode {
  const s = task.severity;
  if (s.level !== null) return <SeverityBadge severity={s} />;
  return <span>{s.conflict ? "等級標籤互相矛盾" : "還沒有人標等級"}</span>;
}

function PullRow({ task }: { task: Task }): ReactNode {
  const pull = task.pulls.filter((p) => p.state === "open").at(-1) ?? task.pulls.at(-1);
  if (pull === undefined) return <>還沒有 PR</>;
  return <>{`PR #${pull.number}　CI ${pull.ci}`}</>;
}

function BlockedByRow({ relation }: { relation: RelationView | undefined }): ReactNode {
  if (relation === undefined || relation.status === "loading") return <>讀取中</>;
  if (relation.status !== "ok") return <>讀不到：{relation.reason ?? "沒有原因文字"}</>;
  const numbers = [...relation.blocked_by, ...relation.blocked_by_unlisted];
  if (numbers.length === 0) return <>沒有</>;
  return (
    <>
      {numbers.map((n) => (
        <a key={n} className="m-task-ref" data-part="blocked-by" href={`#/m/task/${n}`}>
          #{n}
        </a>
      ))}
    </>
  );
}

export function MobileTaskHead({
  task,
  tasks,
  relation,
  relations,
  repo,
  now,
  status,
  onStatus,
  moved,
}: {
  task: Task;
  tasks: Task[];
  relation: RelationView | undefined;
  relations: RelationsState;
  repo: string;
  now: string;
  // 狀態那一行的字。
  status: string;
  onStatus: () => void;
  // 剛移走：現在的站換了而廠主沒在看它。
  moved: StationKey | null;
}): ReactNode {
  const ctx = useHandlingCtx(tasks, relations);
  const handling = taskHandling(task, ctx);
  const parent = relation !== undefined && relation.status === "ok" ? relation.parent : null;
  return (
    <header className="m-task-head" data-part="task-head" aria-label="頂端">
      <h2 className="m-task-title">
        <code className="m-task-num">#{task.number}</code> {task.title}
      </h2>
      <div className="m-task-head-line">
        <UnstyledButton type="button" className="m-task-status" data-part="status" onClick={onStatus}>
          {status}
        </UnstyledButton>
        {repo === "" ? null : (
          <a className="m-task-gh" data-part="github" href={`https://github.com/${repo}/issues/${task.number}`} target="_blank" rel="noopener noreferrer">
            在 GitHub 開啟
          </a>
        )}
        {parent === null ? null : (
          <span className="m-task-parent">
            主任務：
            <a className="m-task-ref" data-part="parent" href={`#/m/task/${parent}`}>
              #{parent}
            </a>
          </span>
        )}
      </div>
      {SHOWCASE || !task.cached_at ? null : (
        // 電腦版同一句。不放「更新」按鈕：它會送出請求，手機頁維持只讀。
        <p className="m-task-cache" role="status">
          {minutesAgo(task.cached_at, now)} 分鐘前更新
        </p>
      )}
      {moved === null ? null : <Moved number={task.number} to={moved} />}
      <dl className="m-task-facts">
        <dt>等級</dt>
        <dd>
          <SeverityRow task={task} />
        </dd>
        <dt>類型</dt>
        <dd>{kindName(task.kind_labels) ?? "還沒分類"}</dd>
        <dt>誰處理</dt>
        <dd>{HANDLING_NAME[handling]}</dd>
        <dt>PR</dt>
        <dd>
          <PullRow task={task} />
        </dd>
        <dt>被擋住</dt>
        <dd>
          <BlockedByRow relation={relation} />
        </dd>
      </dl>
    </header>
  );
}
