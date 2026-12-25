import { GoBack, KindBug, KindChore, KindCopy, KindFeature, RouteDirect, RouteSpec, type IconComponent } from "../../icons/index.ts";
import type { ChipKind } from "../chipKind.ts";

// 類型與路線的對照表（specs/triage-tags）。工人寫的字原樣進來，認得的換成中文名稱與圖示，
// 認不得的回 null，由呼叫端照原文顯示。純函式。

export interface Tag {
  key: string;
  name: string;
  icon: IconComponent;
  kind: ChipKind;
}

const KINDS: Record<string, Tag> = {
  bug: { key: "bug", name: "錯誤修正", icon: KindBug, kind: "queue" },
  feature: { key: "feature", name: "新功能", icon: KindFeature, kind: "queue" },
  copy: { key: "copy", name: "文字", icon: KindCopy, kind: "queue" },
  chore: { key: "chore", name: "雜務", icon: KindChore, kind: "queue" },
};

const KIND_ALIAS: Record<string, string> = {
  bug: "bug",
  "fac-kind-bug": "bug",
  錯誤修正: "bug",
  feature: "feature",
  "fac-kind-feature": "feature",
  新功能: "feature",
  copy: "copy",
  "fac-kind-copy": "copy",
  文字: "copy",
  chore: "chore",
  "fac-kind-chore": "chore",
  雜務: "chore",
};

export function kindTag(raw: string): Tag | null {
  const key = KIND_ALIAS[raw.trim()];
  return key === undefined ? null : (KINDS[key] ?? null);
}

const ROUTES: Record<string, Tag> = {
  簡單: { key: "direct", name: "直接實作", icon: RouteDirect, kind: "queue" },
  複雜: { key: "spec", name: "先寫規格", icon: RouteSpec, kind: "queue" },
  退回: { key: "return", name: "退回", icon: GoBack, kind: "wait" },
};

export function routeTag(raw: string): Tag | null {
  return Object.hasOwn(ROUTES, raw.trim()) ? (ROUTES[raw.trim()] ?? null) : null;
}
