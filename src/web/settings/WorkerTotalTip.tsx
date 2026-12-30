// 主機工人數旁的 info 圖示與說明（specs/worker-total design 第 6 節 B2，原稿 docs/design/worker-total/）。
// 開關自己控制：滑上、焦點、點一下打開；移開、失焦、按別處收起。
import { Tooltip, UnstyledButton } from "@mantine/core";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { RESERVED_WORKERS } from "../../shared/machines.ts";
import { Icon } from "../icons/Icon.tsx";
import { Info } from "../icons/index.ts";
import css from "./WorkerTotalTip.module.css";

// 設定浮層的 z-index 是 300，說明要蓋得過它。
const TIP_Z = 350;
// 原稿的位置：圖示上方 6px，說明左緣在鈕左緣往左 46px。置中是往左 121px，所以往右推 75px。
const TIP_OFFSET = { mainAxis: 6, crossAxis: 75 };

function tipText(total: number | null): string {
  const count = total === null ? "" : `${total} 個裡`;
  const rest = total === null ? "" : ` ${total - RESERVED_WORKERS} 個`;
  return `${count}固定留 ${RESERVED_WORKERS} 個給分辨、上線、監控，其他${rest}給規格、實作、審查、驗證。`;
}

// total：數字框是合格的整數就給它，否則給已存的總數，都沒有是 null。
export function WorkerTotalTip({ total }: { total: number | null }): ReactNode {
  const [opened, setOpened] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  // 最後碰它的是手指或觸控筆。這時的「游標移開」是瀏覽器模擬的：點完、說明一畫出來就可能補送一次，照收的話手機點不開。
  const touched = useRef(false);

  // 有些手機瀏覽器點按鈕不給焦點，只靠失焦收不起來。
  useEffect(() => {
    if (!opened) return;
    const outside = (e: Event): void => {
      if (button.current?.contains(e.target as Node) !== true) setOpened(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [opened]);

  return (
    <Tooltip
      opened={opened}
      label={tipText(total)}
      position="top"
      offset={TIP_OFFSET}
      multiline
      w={264}
      px={10}
      py={8}
      fz={13}
      lh="20px"
      radius={4}
      zIndex={TIP_Z}
    >
      <UnstyledButton
        ref={button}
        type="button"
        className={css.btn}
        aria-label="主機工人數的說明"
        data-open={opened || undefined}
        onPointerEnter={(e) => {
          if (e.pointerType === "mouse") touched.current = false;
        }}
        onPointerDown={(e) => {
          touched.current = e.pointerType !== "mouse";
        }}
        onMouseEnter={() => setOpened(true)}
        onMouseLeave={() => {
          if (!touched.current) setOpened(false);
        }}
        onFocus={() => setOpened(true)}
        onBlur={() => setOpened(false)}
        onClick={() => setOpened(true)}
      >
        <Icon of={Info} size={16} />
      </UnstyledButton>
    </Tooltip>
  );
}
