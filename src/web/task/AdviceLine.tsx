import { Text as MText } from "@mantine/core";
import type { ReactNode } from "react";
import { adviceOf } from "../../shared/check-note.ts";
import type { Task } from "../../shared/model.ts";

// 審查關卡最上面的「建議：…」那一行，照原文（specs/check-result-rename/design.md 6 A）。
// 只是給廠主看：不預選、不停用任何按鈕。那一行是別人寫的字，一律當文字節點。
export function AdviceLine({ task }: { task: Task }): ReactNode {
  if (task.place?.box !== "審查關卡") return null;
  const pulls = task.pulls.filter((p) => p.state === "open");
  return pulls.map((p) => {
    const advice = p.risk_note === null ? null : adviceOf(p.risk_note.body);
    return advice === null ? null : (
      <MText key={p.number} fw={600} data-part="advice">
        {pulls.length > 1 ? `PR #${p.number}　${advice}` : advice}
      </MText>
    );
  });
}
