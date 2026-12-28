import { createContext, useContext, useMemo, type ReactNode } from "react";
import { subtaskView, titleIndex, type SubtaskView, type TitleIndex } from "../../shared/subtask.ts";
import type { RelationsState } from "./useRelations.ts";

export interface SubtaskContextValue {
  index: TitleIndex;
  relations: RelationsState;
}

// 沒有 provider（單元測試、其他入口）：空清單、loading，等於原標題、不寫 of。
const DEFAULT: SubtaskContextValue = { index: new Map(), relations: { phase: "loading" } };
const SubtaskContext = createContext<SubtaskContextValue>(DEFAULT);

export function SubtaskProvider({
  tasks,
  relations,
  children,
}: {
  tasks: readonly { number: number; title: string }[];
  relations: RelationsState;
  children: ReactNode;
}): ReactNode {
  // 編號對標題的 Map 只在 tasks 或 relations 換了才重建，重畫不掃清單。
  const value = useMemo<SubtaskContextValue>(() => ({ index: titleIndex(tasks), relations }), [tasks, relations]);
  return <SubtaskContext.Provider value={value}>{children}</SubtaskContext.Provider>;
}

export function useSubtaskContext(): SubtaskContextValue {
  return useContext(SubtaskContext);
}

// 整個 Task 與只有編號與標題的通知項目（鈴鐺）都是 { number, title }，同一個簽名。
export function useSubtask(task: { number: number; title: string }): SubtaskView {
  const { index, relations } = useContext(SubtaskContext);
  return subtaskView(task, index, relations);
}

// 提示與 aria-label 補的那一句。讀不到主任務全名只寫編號。沒有 of 就是空字串。
export function ofNote(of: SubtaskView["of"]): string {
  if (of === null) return "";
  return of.title === null ? `是 #${of.number} 的子任務` : `是 #${of.number} ${of.title} 的子任務`;
}

export function OfParent({
  of,
  link,
  showTitle = false,
  fact,
}: {
  of: NonNullable<SubtaskView["of"]>;
  link: boolean;
  showTitle?: boolean;
  // 任務卡的 data-fact（map/cardFacts.ts 的種類）。只有不是連結的那一種用得到。
  fact?: string | undefined;
}): ReactNode {
  const label = `of #${of.number}`;
  const text = showTitle && of.title !== null ? `${label} ${of.title}` : label;
  if (link) {
    return (
      <a className="of-parent" href={`#/task/${of.number}`} title={of.title ?? undefined}>
        {text}
      </a>
    );
  }
  return (
    <span className="of-parent" data-fact={fact}>
      {text}
    </span>
  );
}
