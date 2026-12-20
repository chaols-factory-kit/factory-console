// 規格三道的標註：哪一份文章、草稿放在哪個範圍。見 specs/article-annotate/design.md 6.1。
// 草稿鍵含任務編號。規格沒有來源任務（issue 為 null）就沒有標註。

import type { SpecFeature } from "../../shared/model.ts";
import type { DraftScope } from "./store.ts";

export const specDoc = (feature: Pick<SpecFeature, "name">, gate: string): string => `spec:${feature.name}:${gate}`;

export const specScope = (feature: Pick<SpecFeature, "issue">): DraftScope => ({ task: feature.issue ?? 0, station: "規格" });
