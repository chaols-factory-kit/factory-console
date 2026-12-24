import { List, Text as MText } from "@mantine/core";
import type { ReactNode } from "react";
import css from "../decide/decide.module.css";

// 要你做什麼：編號步驟。只有文字，不放按鈕。
export function Todo({ steps }: { steps: readonly string[] }): ReactNode {
  return (
    <section className={css.todo} data-part="stopped-todo" aria-label="要你做什麼">
      <MText className={css.todoTitle}>要你做什麼</MText>
      <List type="ordered" className={css.todoList}>
        {steps.map((s, i) => (
          <List.Item key={`${i}-${s.slice(0, 12)}`}>{s}</List.Item>
        ))}
      </List>
    </section>
  );
}
