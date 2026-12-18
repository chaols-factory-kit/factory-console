import type { ReactNode } from "react";
import type { Task } from "../../shared/model.ts";
import type { RelationView } from "../relations/useRelations.ts";
import { Skel } from "../skeleton/Skel.tsx";
import { formatTime } from "../time.ts";

// 手機任務頁的子任務、擋住別人、決定（specs/mobile-task-page-subtract 的 C）。只讀，沒有 button，不發請求。
// 父任務與被擋住只在頂端出現，這裡不重畫。標題與決定的字是別人寫的，一律當文字節點放。

function TaskRef({ n, tasks }: { n: number; tasks: Task[] }): ReactNode {
  const t = tasks.find((x) => x.number === n);
  return (
    <a className="m-task-ref" href={`#/m/task/${n}`}>
      #{n}
      {t === undefined ? "" : ` ${t.title}`}
    </a>
  );
}

function RefList({ numbers, tasks }: { numbers: number[]; tasks: Task[] }): ReactNode {
  return (
    <div role="list">
      {numbers.map((n) => (
        <div role="listitem" key={n}>
          <TaskRef n={n} tasks={tasks} />
        </div>
      ))}
    </div>
  );
}

function ChildrenBody({ relation, tasks }: { relation: RelationView | undefined; tasks: Task[] }): ReactNode {
  if (relation === undefined || relation.status === "loading") {
    return (
      <div role="status" aria-label="讀取中">
        <Skel shape="pill" w="100%" h="1em" />
        <Skel shape="pill" w="70%" h="1em" />
      </div>
    );
  }
  if (relation.status !== "ok") return <p role="alert">讀不到：{relation.reason ?? "沒有原因文字"}</p>;
  if (relation.children.length === 0) return <p>沒有子任務</p>;
  return <RefList numbers={relation.children} tasks={tasks} />;
}

export function MobileTaskLists({ task, tasks, relation }: { task: Task; tasks: Task[]; relation: RelationView | undefined }): ReactNode {
  const blocks = relation !== undefined && relation.status === "ok" ? relation.blocks : [];
  const decisions = task.decisions ?? [];
  return (
    <div className="m-task-lists" data-part="task-lists">
      <section className="m-task-rel" data-part="children">
        <h3>子任務</h3>
        <ChildrenBody relation={relation} tasks={tasks} />
      </section>
      {blocks.length === 0 ? null : (
        <section className="m-task-rel" data-part="blocks">
          <h3>擋住別人</h3>
          <RefList numbers={blocks} tasks={tasks} />
        </section>
      )}
      <details className="m-task-sec" data-section="decisions">
        <summary>決定（{decisions.length}）</summary>
        {decisions.length === 0 ? (
          <p>沒有決定</p>
        ) : (
          <div role="list">
            {decisions.map((d, i) => (
              <div role="listitem" key={`${d.at}-${i}`} className="m-task-text">
                {formatTime(d.at)}　{d.what}：{d.result}
              </div>
            ))}
          </div>
        )}
      </details>
    </div>
  );
}
