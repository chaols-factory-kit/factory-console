// 審查與驗證的標註：哪一份文章、草稿放在哪個範圍。見 specs/article-annotate/design.md 6.7、6.8。
// 一個 PR 一份草稿，鍵含任務編號、站與 PR 編號；只算這一筆任務的 PR。

import type { Task } from "../../shared/model.ts";
import type { DraftScope } from "./store.ts";

export const reviewDoc = (pull: number): string => `review:${pull}`;
export const verifyDoc = (pull: number): string => `verify:${pull}`;

export const reviewScope = (task: number): DraftScope => ({ task, station: "審查" });
export const verifyScope = (task: number): DraftScope => ({ task, station: "驗證" });

export const reviewDocs = (task: Pick<Task, "pulls">): string[] => task.pulls.map((p) => reviewDoc(p.number));
/** 驗證關卡的證據（截圖、錄影）標註，跟 verify:<PR> 的文章標註分開兩份草稿。 */
export const mediaDoc = (pull: number): string => `media:${pull}`;
export const mediaDocs = (task: Pick<Task, "pulls">): string[] => task.pulls.map((p) => mediaDoc(p.number));
/** 驗證關卡等廠主決定（fac-evidence）時燈箱才開證據標註；其他狀態、PR 已經合併的回 undefined。 */
export const annotateOf = (task: Pick<Task, "number" | "status_labels" | "place">): { task: number } | undefined =>
  task.status_labels.includes("fac-evidence") && task.place?.ship === undefined ? { task: task.number } : undefined;
/** 文章與證據兩份，每個 PR 各一。 */
export const verifyDocs = (task: Pick<Task, "pulls">): string[] => [
  ...task.pulls.map((p) => verifyDoc(p.number)),
  ...mediaDocs(task),
];
