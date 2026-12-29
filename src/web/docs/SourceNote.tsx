import { Popover, UnstyledButton } from "@mantine/core";
import { useState, type ReactNode } from "react";
import css from "./criteria.module.css";

// 驗收條件句尾的出處縮成「原稿」兩個字。滑鼠移上去或點一下看檔名。
// 小視窗畫在 portal，檔名不會混進文章的文字（選字與標註讀的是文章）。
export function SourceNote({ files }: { files: string }): ReactNode {
  const [hover, setHover] = useState(false);
  const [pinned, setPinned] = useState(false);
  const close = (): void => {
    setHover(false);
    setPinned(false);
  };
  return (
    <Popover opened={hover || pinned} onDismiss={close} position="bottom" withArrow shadow="md" transitionProps={{ duration: 0 }}>
      <Popover.Target>
        <UnstyledButton
          className={css.source}
          onMouseEnter={() => setHover(true)}
          onMouseLeave={() => setHover(false)}
          onClick={() => (pinned ? close() : setPinned(true))}
        >
          原稿
        </UnstyledButton>
      </Popover.Target>
      <Popover.Dropdown data-criteria-files="" px="xs" py={4} fz={13} style={{ maxWidth: "calc(100vw - 16px)", overflowWrap: "anywhere" }}>
        {files}
      </Popover.Dropdown>
    </Popover>
  );
}
