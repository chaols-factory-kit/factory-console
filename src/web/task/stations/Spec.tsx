import { List, Text as MText } from "@mantine/core";
import type { ReactNode } from "react";
import type { SpecFeature, Task } from "../../../shared/model.ts";
import type { SpecState } from "../../detail/Now.tsx";
import { Children } from "../../relations/Children.tsx";
import type { RelationView } from "../../relations/useRelations.ts";
import { approvableGate } from "../../specs/ApprovalBar.tsx";
import { Text } from "../../Text.tsx";
import { Ask } from "../Ask.tsx";
import { Decided } from "../Who.tsx";
import { decisionsFor } from "./rounds.ts";

const DOCS = ["requirements.md", "design.md", "tasks.md"] as const;

function Doc({ feature, file }: { feature: SpecFeature; file: string }): ReactNode {
  const doc = feature.files[file];
  return (
    <div data-doc={file}>
      <MText fw={600} size="sm">{file}</MText>
      {doc === undefined ? <MText className="round-none">沒有紀錄</MText> : <Text>{doc.content}</Text>}
    </div>
  );
}

// 規格站：三份文件、畫面方案、子任務與進度。
// 等你時「問你什麼」底下直接展開那一道文件的全文，不放「看全文」連結；其他文件收合。
export function Spec({
  task,
  tasks,
  spec,
  relation,
  waiting,
  login,
}: {
  task: Task;
  tasks: Task[];
  spec: SpecState;
  relation: RelationView | undefined;
  waiting: boolean;
  login: string;
}): ReactNode {
  const feature = spec.phase === "loaded" ? spec.feature : null;
  const gate = feature === null ? null : approvableGate(feature);
  const open = waiting && gate !== null ? `${gate}.md` : null;
  const ui = feature === null ? [] : Object.keys(feature.files).filter((f) => f.startsWith("ui/") && f.endsWith(".html"));
  const decisions = decisionsFor(task, "spec");
  return (
    <>
      {waiting ? (
        <Ask task={task}>
          {open !== null && feature !== null ? <Doc feature={feature} file={open} /> : null}
          {waiting && spec.phase === "failed" ? <MText role="alert">{`讀不到規格：${spec.reason}`}</MText> : null}
          {waiting && (spec.phase === "loading" || spec.phase === "idle") ? <MText>讀取規格中</MText> : null}
        </Ask>
      ) : null}
      <section data-block="spec-docs" aria-label="規格文件">
        {feature === null ? (
          <MText className="round-none">{waiting ? "" : "規格文件沒有讀（任務不在規格關卡）"}</MText>
        ) : (
          DOCS.filter((f) => f !== open).map((f) => (
            <details key={f} className="spec-doc">
              <summary>{f}</summary>
              <Doc feature={feature} file={f} />
            </details>
          ))
        )}
      </section>
      {ui.length === 0 ? null : (
        <section data-block="spec-ui" aria-label="畫面方案">
          <MText fw={600} size="sm">畫面方案</MText>
          <List size="sm">{ui.map((f) => <List.Item key={f}>{f}</List.Item>)}</List>
        </section>
      )}
      <section data-block="spec-children" aria-label="子任務與進度">
        {relation !== undefined && relation.status === "ok" && relation.children.length > 0 ? (
          <Children children={relation.children} tasks={tasks} />
        ) : (
          <MText size="sm" c="dimmed">沒有子任務</MText>
        )}
      </section>
      {decisions.length === 0 ? null : (
        <section data-block="spec-decided" aria-label="決定過的">
          {decisions.map((d) => (
            <Decided key={`${d.at}-${d.result}`} decision={d} login={login} />
          ))}
        </section>
      )}
    </>
  );
}
