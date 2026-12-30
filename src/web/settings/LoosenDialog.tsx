import { Button, List } from "@mantine/core";
import { useEffect, type ReactNode } from "react";
import { costOf } from "./costs.ts";
import styles from "./LoosenDialog.module.css";

export interface ReleasedGate {
  id: string;
  name: string;
}

// 改鬆的嚴重性提醒。只列被放掉的格。「我了解」才送出；取消與 Esc 不送出。
export function LoosenDialog(props: {
  released: ReleasedGate[];
  alwaysStop: string[];
  onConfirm: () => void;
  onCancel: () => void;
  title?: string;
  // 「照樣停的」下面那一段。
  extra?: ReactNode;
  className?: string | undefined;
}): ReactNode {
  const { onCancel } = props;
  // 代價相同的格合成一條，順序照第一次出現。
  const groups: { cost: string; ids: string[]; names: string[] }[] = [];
  for (const g of props.released) {
    const cost = costOf(g.id);
    const hit = groups.find((x) => x.cost === cost);
    if (hit) {
      hit.ids.push(g.id);
      hit.names.push(g.name);
    } else groups.push({ cost, ids: [g.id], names: [g.name] });
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") {
        e.preventDefault();
        onCancel();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onCancel]);

  return (
    <div className="loosen-backdrop">
      <div className={`loosen-dialog ${styles.scroll}${props.className ? ` ${props.className}` : ""}`} role="alertdialog" aria-modal="true" aria-label="改成自動決定之前先看">
        <p className="loosen-title">{props.title ?? "你要把這幾格改成自動決定："}</p>
        <List className="loosen-list">
          {groups.map((g) => (
            <List.Item key={g.cost} data-gate={g.ids.join(" ")}>
              <strong>{g.names.join("、")}</strong>：{g.cost}
            </List.Item>
          ))}
        </List>
        {props.alwaysStop.length > 0 ? (
          <p className="loosen-always">照樣停的：{props.alwaysStop.join("、")}</p>
        ) : null}
        {props.extra}
        <div className="loosen-actions">
          <Button variant="default" onClick={props.onCancel}>取消</Button>
          <Button onClick={props.onConfirm}>我了解</Button>
        </div>
      </div>
    </div>
  );
}
