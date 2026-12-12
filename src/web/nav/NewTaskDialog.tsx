import { Modal } from "@mantine/core";
import { useState, type ReactNode } from "react";
import { NewTask } from "../actions/NewTask.tsx";
import { SHOWCASE } from "../showcase/flag.ts";

// 開任務的置中視窗，裡面是現在的標題加內文表單。
// 成功就關；失敗保持開著（NewTask 自己顯示原因、不清欄位）。
// 表單有填內容時點外面不關；Escape 與關閉鈕是廠主自己按的，照關。
// 焦點還給動作按鈕由 ActionMenu 做。
export function NewTaskDialog({ opened, onClose }: { opened: boolean; onClose: () => void }): ReactNode {
  const [dirty, setDirty] = useState(false);
  if (SHOWCASE) return null;
  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title="新任務"
      centered
      returnFocus={false}
      trapFocus
      closeOnClickOutside={!dirty}
      transitionProps={{ duration: 0 }}
      closeButtonProps={{ "aria-label": "關閉" }}
    >
      <NewTask onDone={onClose} onDirtyChange={setDirty} />
    </Modal>
  );
}
