import { List, Text as MText } from "@mantine/core";
import type { ReactNode } from "react";
import type { Task } from "../../shared/model.ts";
import { GateContainerAlert } from "../gate/GateContainerAlert.tsx";

// 「問你什麼」：等廠主的那一站，先寫這一段再放材料。字取自 place.box 與 waiting_items[].text。
// children 是緊接在後的材料（規格站等你時是那一道文件的全文）。
export function Ask({ task, children }: { task: Task; children?: ReactNode }): ReactNode {
  const box = task.place?.box ?? null;
  const items = task.line?.waiting_items ?? [];
  return (
    <section data-block="ask" aria-label="問你什麼" className="ask">
      <MText component="h3" fw={700} size="md">問你什麼</MText>
      <GateContainerAlert task={task} />
      {box === null ? null : <MText size="sm" className="ask-box">{`停在：${box}`}</MText>}
      {items.length === 0 ? (
        <MText size="sm" className="ask-empty">沒有寫明問什麼</MText>
      ) : (
        <List className="ask-items" size="sm">
          {items.map((w, i) => (
            <List.Item key={`${i}-${w.text}`}>{w.text}</List.Item>
          ))}
        </List>
      )}
      {children}
    </section>
  );
}
