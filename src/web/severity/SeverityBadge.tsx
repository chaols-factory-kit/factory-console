import type { ReactNode } from "react";
import { SEVERITY, type SeverityView } from "../../shared/severity.ts";
import { Icon } from "../icons/Icon.tsx";
import { SeverityUnrated } from "../icons/index.ts";

// 等級標示：只有名字，等級靠名字與外框分辨。
// level 是 null（沒標籤或互相矛盾）寫「還沒分級」，與「一般」的文字、外框都不同。
export const SEVERITY_CLASS = { major: "s3", important: "s2", notice: "s1", normal: "s0" } as const;

export function SeverityBadge({ severity }: { severity: SeverityView }): ReactNode {
  const level = severity.level;
  if (level === null) {
    return (
      <span className="sev unrated" data-severity="unrated">
        <Icon of={SeverityUnrated} size={14} /> 還沒分級
      </span>
    );
  }
  return (
    <span className={`sev ${SEVERITY_CLASS[level]}`} data-severity={level}>
      {SEVERITY[level].name}
    </span>
  );
}
