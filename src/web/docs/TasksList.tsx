import { List, UnstyledButton } from "@mantine/core";
import { useState, type ReactNode } from "react";
import { Done, LoadWait } from "../icons/index.ts";
import { Icon } from "../icons/Icon.tsx";
import { parseTasks } from "./parseTasks.ts";
import { displayNote } from "./titles.ts";

const Mark = ({ done }: { done: boolean }): ReactNode => <Icon of={done ? Done : LoadWait} size={14} />;

// 已上線的規格頁的拆單分頁：tasks.md 的列。一個頂層項目一列，點一列原地展開。
export function TasksList({ markdown }: { markdown: string }): ReactNode {
  const rows = parseTasks(markdown);
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  if (rows.length === 0) return <p className="ul-empty">tasks.md 裡沒有任何項目</p>;
  const toggle = (id: string): void =>
    setOpen((s) => {
      const n = new Set(s);
      if (!n.delete(id)) n.add(id);
      return n;
    });
  return (
    <List className="ul-tasks" listStyleType="none">
      {rows.map((r) => {
        const expanded = open.has(r.id);
        return (
          <List.Item key={r.id} data-task-row={r.id} data-done={r.done}>
            <UnstyledButton type="button" aria-expanded={expanded} onClick={() => toggle(r.id)}>
              <Mark done={r.done} /> {r.id}. {r.title}
              {r.deviations.length > 0 ? (
                <em data-deviation="true" className="ul-dev">
                  {" "}
                  偏離原計畫
                </em>
              ) : null}
            </UnstyledButton>
            {expanded ? (
              <div className="ul-task-body">
                {r.notes.map((t, i) => (
                  <p key={i}>{displayNote(t)}</p>
                ))}
                {r.children.map((c) => (
                  <div key={c.id} data-done={c.done}>
                    <Mark done={c.done} /> {c.id} {c.title}
                    {c.done ? "（完成）" : "（未完成）"}
                  </div>
                ))}
                {r.deviations.map((d, i) => (
                  <p key={i} className="ul-dev-text">
                    偏離原計畫：{d}
                  </p>
                ))}
              </div>
            ) : null}
          </List.Item>
        );
      })}
    </List>
  );
}
