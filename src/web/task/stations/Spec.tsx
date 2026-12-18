import { List, Text as MText } from "@mantine/core";
import { useState, type ReactNode } from "react";
import type { SpecFeature, Task } from "../../../shared/model.ts";
import type { SpecState } from "../../detail/Now.tsx";
import { Icon } from "../../icons/Icon.tsx";
import { Done } from "../../icons/index.ts";
import { SpecDocs, screenFiles, type DocTab } from "../../docs/SpecDocs.tsx";
import type { RelationView } from "../../relations/useRelations.ts";
import { Skel } from "../../skeleton/Skel.tsx";
import { GATES, approvableGate, gateStates } from "../../specs/ApprovalBar.tsx";
import { AnnotateEntry } from "../../specs/annotate/AnnotatePage.tsx";
import { Ask } from "../Ask.tsx";
import { Decided } from "../Who.tsx";
import { decisionsFor } from "./rounds.ts";
import { SpecBar } from "./SpecBar.tsx";
import { childOfRow, taskRows } from "./taskRows.ts";

// 進來先開哪個：等你核准的那一道；沒有就開最後一份寫好的。
export function defaultTab(feature: SpecFeature): DocTab {
  const gate = approvableGate(feature);
  if (gate !== null) return gate;
  const s = gateStates(feature);
  if (s === null) return "requirements";
  const written = GATES.filter((g) => s[g].generated);
  return written[written.length - 1] ?? "requirements";
}

// 規格還沒讀到：一塊長方形占位，外層 role="status"。
function SpecSkel({ h }: { h: string }): ReactNode {
  return (
    <div role="status" aria-label="讀取中">
      <Skel w="100%" h={h} />
    </div>
  );
}

function TasksView({ feature, children, tasks }: { feature: SpecFeature; children: number[]; tasks: Task[] }): ReactNode {
  const rows = taskRows(feature.files["tasks.md"]?.content ?? "");
  const kids = children.flatMap((n) => tasks.find((t) => t.number === n) ?? []);
  return (
    <List listStyleType="none" data-block="spec-children" aria-label="子任務與進度">
      {rows.map((r) => {
        const kid = childOfRow(r, kids);
        return (
          <List.Item key={r.n} className="task-row" data-row={r.n}>
            {r.done ? <Icon of={Done} size={14} label="做完了" /> : null}
            <MText span fw={600}>{`${r.n}. ${r.title}`}</MText>
            {kid === undefined ? null : (
              <MText span className="task-row-child" data-child={kid.number}>
                {`　#${kid.number}　${kid.state === "closed" ? "已關掉" : "開著"}${kid.line?.current ? `　${kid.line.current}` : ""}`}
              </MText>
            )}
            {r.lines.length === 0 ? null : (
              <details>
                <summary>內容</summary>
                <pre>{r.lines.join("\n")}</pre>
              </details>
            )}
          </List.Item>
        );
      })}
    </List>
  );
}

// 規格站：文件區（SpecDocs）、底部固定的核准與退回（SpecBar）、決定過的。
export function Spec({
  task,
  tasks,
  spec,
  relation,
  waiting,
  login,
  onSpecDone,
  doc = null,
}: {
  task: Task;
  tasks: Task[];
  spec: SpecState;
  relation: RelationView | undefined;
  waiting: boolean;
  login: string;
  onSpecDone: () => void;
  // 網址指定開哪一份。沒指定就照原本的預設。
  doc?: DocTab | null;
}): ReactNode {
  const [picked, setPicked] = useState<DocTab | null>(doc);
  const feature = spec.phase === "loaded" ? spec.feature : null;
  const decisions = decisionsFor(task, "spec");
  const tab = feature === null ? "requirements" : (picked ?? defaultTab(feature));
  const children = relation !== undefined && relation.status === "ok" ? relation.children : [];
  return (
    <>
      {waiting ? (
        <Ask task={task}>
          {spec.phase === "failed" ? <MText role="alert">{`讀不到規格：${spec.reason}`}</MText> : null}
          {spec.phase === "loading" || spec.phase === "idle" ? <SpecSkel h="3em" /> : null}
        </Ask>
      ) : null}
      <section data-block="spec-docs" aria-label="規格文件">
        {feature === null ? (
          waiting ? (
            <MText className="round-none"></MText>
          ) : spec.phase === "failed" ? (
            <MText role="alert" className="round-none">{`讀不到規格：${spec.reason}`}</MText>
          ) : spec.phase === "none" ? (
            <MText className="round-none">這筆任務沒有規格。</MText>
          ) : (
            <SpecSkel h="12em" />
          )
        ) : (
          <SpecDocs
            feature={feature}
            toc={false}
            tab={tab}
            onTab={setPicked}
            tasksView={<TasksView feature={feature} children={children} tasks={tasks} />}
            screen={
              <div data-block="spec-ui" aria-label="畫面方案">
                <List size="sm">{screenFiles(feature).map((f) => <List.Item key={f}>{f}</List.Item>)}</List>
                {waiting ? <AnnotateEntry feature={feature} onDone={onSpecDone} /> : null}
              </div>
            }
          />
        )}
      </section>
      {decisions.length === 0 ? null : (
        <section data-block="spec-decided" aria-label="決定過的">
          {decisions.map((d) => (
            <Decided key={`${d.at}-${d.result}`} decision={d} login={login} />
          ))}
        </section>
      )}
      {waiting && feature !== null ? (
        <SpecBar feature={feature} viewing={tab} onView={setPicked} onDone={onSpecDone} />
      ) : null}
    </>
  );
}
