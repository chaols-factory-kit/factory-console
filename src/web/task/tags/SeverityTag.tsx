import type { ReactNode } from "react";
import { SEVERITY, type SeverityLevel, type SeverityView } from "../../../shared/severity.ts";
import { Icon } from "../../icons/Icon.tsx";
import { SeverityImportant, SeverityMajor, SeverityNormal, SeverityNotice } from "../../icons/index.ts";

const ICON = {
  normal: SeverityNormal,
  notice: SeverityNotice,
  important: SeverityImportant,
  major: SeverityMajor,
} as const satisfies Record<SeverityLevel, unknown>;

// 等級標籤：圖示、名稱，後面接「好撤銷 × 小範圍」這類字，整組不拆行。
// level 是 null 時寫「還沒分級」或「標籤互相矛盾」，沒有圖示。
// bare：只畫標籤，不接後面那段字（右欄的按鈕與說明視窗用，那段字在視窗裡另外寫）。
export function SeverityTag({ severity, bare = false }: { severity: SeverityView; bare?: boolean }): ReactNode {
  const level = severity.level;
  if (level === null) {
    return (
      <span className="tag-group" data-tag="severity">
        <span className="chip tag-sev" data-sev="none">
          <span className="chip-text">{severity.conflict ? "標籤互相矛盾" : "還沒分級"}</span>
        </span>
      </span>
    );
  }
  const info = SEVERITY[level];
  return (
    <span className="tag-group" data-tag="severity">
      <span className="chip tag-sev" data-sev={level}>
        <Icon of={ICON[level]} size="1em" />
        <span className="chip-text">{info.name}</span>
      </span>
      {bare ? null : (
        <span className="tag-note">
          {info.reversibility} × {info.scope}
        </span>
      )}
    </span>
  );
}
