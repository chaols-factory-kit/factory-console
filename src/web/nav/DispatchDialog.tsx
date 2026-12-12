import { Modal } from "@mantine/core";
import type { ReactNode } from "react";
import { DispatchResult, type DispatchState } from "../dispatch/DispatchButton.tsx";
import { SHOWCASE } from "../showcase/flag.ts";

// 跑派工的置中視窗。進行中寫進行中，回應回來換成回應，失敗顯示原因。
// 關掉只是不看，派工照跑（重讀在 useDispatch，與視窗開不開無關）。
// 焦點還給動作按鈕由 ActionMenu 做：選單項目已經卸載，Modal 的 returnFocus 會落空。
export function DispatchDialog({
  opened,
  onClose,
  dispatch,
}: {
  opened: boolean;
  onClose: () => void;
  dispatch: DispatchState;
}): ReactNode {
  const running = dispatch.run?.running ?? false;
  if (SHOWCASE) return null;
  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title="跑派工"
      centered
      returnFocus={false}
      trapFocus
      transitionProps={{ duration: 0 }}
      closeButtonProps={{ "aria-label": "關閉" }}
    >
      {running ? (
        <p className="dispatch-running" role="status">
          派工進行中
        </p>
      ) : null}
      <DispatchResult run={dispatch.run} error={dispatch.error} />
    </Modal>
  );
}
