import { useState, type ReactNode } from "react";
import type { Box, Task } from "../../../shared/model.ts";
import { useSend } from "../../actions/common.tsx";
import { signatureOf } from "../../actions/sentDecision.ts";
import { sendAction } from "../../api.ts";
import { ActionButton } from "../../feedback/ActionButton.tsx";
import { Rerun } from "../../icons/index.ts";
import { SHOWCASE } from "../../showcase/flag.ts";
import { StationName } from "../../icons/StationName.tsx";
import { NextBar } from "../NextBar.tsx";

// 停下來四種情況共用的一顆「重新派工」（specs/rerun-all-stations/design.md 6.2）。
// 實心、重新整理圖示、寬 9em。送出中停用；失敗與沒有憑證的原因寫在按鈕下面一行紅字。
// 站名放在說明那一行，用 StationName 畫。
// 已經帶重新派工的標籤（rerun_queued）：停用寫「已重新派工」。按下去到讀到標籤那一段靠已送出的決定。
export function RerunButton({ task, station }: { task: Task; station: string }): ReactNode {
  const n = task.number;
  // useSend 失敗時只把原因交給右上角的紀錄，不留在 hook 裡；這裡接住路由回的原因，寫在按鈕下面。
  const [error, setError] = useState<string | null>(null);
  const { send, stateOf } = useSend(
    undefined,
    {
      task: n,
      actionKey: `${n}:rerun`,
      label: "重新派工",
      group: `dock:${n}`,
      decision: true,
      seenAt: signatureOf(task),
    },
    async (path, body) => {
      setError(null);
      if (SHOWCASE) return { ok: false, error: "展示版不送出" };
      const r = await sendAction(path, body);
      if (!r.ok) setError(r.error);
      return r;
    },
  );
  const queued = task.rerun_queued === true;
  // 送出之後按鈕與說明一起換成「下一筆」那一條。失敗時紀錄整筆刪掉，這一塊原樣回來，紅字在按鈕下面。
  return (
    <NextBar task={task} flow>
      <div data-part="rerun" style={{ margin: "12px 0 0" }}>
        <div style={{ width: "9em" }}>
          <ActionButton
            primary
            decide
            icon={<Rerun size={16} />}
            label="重新派工"
            doneLabel="已重新派工"
            actionKey={`${n}:rerun`}
            state={queued ? "ok" : stateOf(`${n}:rerun`)}
            onClick={() =>
              void send(`/api/tasks/${n}/rerun`, { seen: task.status_labels }, { actionKey: `${n}:rerun`, label: "重新派工", doneLabel: "已重新派工" })
            }
          />
        </div>
        {error === null ? null : (
          <p data-part="rerun-error" role="alert" style={{ color: "var(--mantine-color-red-filled, #c92a2a)", fontSize: 14, margin: "8px 0 0" }}>
            {error}
          </p>
        )}
        {!queued && station === "" ? null : (
          <p data-part="rerun-note" style={{ fontSize: 14, margin: "8px 0 0", opacity: 0.7 }}>
            {queued ? (
              "已送出，等派工接走"
            ) : (
              <>
                按下去：記成一個 GitHub 事件。派工下一次排任務時再派
                <StationName box={station as Box}>站</StationName>。
              </>
            )}
          </p>
        )}
      </div>
    </NextBar>
  );
}
