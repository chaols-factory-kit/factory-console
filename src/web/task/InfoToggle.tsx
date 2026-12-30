import { Button } from "@mantine/core";
import { useEffect, useState, type ReactNode } from "react";

// 窄視窗的右欄。寬窄由 CSS 容器寬度判斷（styles.css 的 three-col-right）：
// 寬時按鈕藏起來、右欄照常佔一欄；窄時右欄不佔欄，按鈕出現，點了以抽屜顯示。
// 右欄一直掛著，只是藏起來，所以開關不重讀、不發請求。
export function InfoToggle({ children, historyShown }: { children: ReactNode; historyShown?: boolean }): ReactNode {
  const [open, setOpen] = useState(false);
  // 「看完整歷史」在抽屜裡：中欄換成歷史頁就收起，不然抽屜蓋在歷史頁上面。
  useEffect(() => {
    if (historyShown) setOpen(false);
  }, [historyShown]);
  return (
    <>
      <Button
        type="button"
        variant="default"
        size="xs"
        className="info-toggle"
        data-part="info-toggle"
        aria-expanded={open}
        aria-controls="info-rail-drawer"
        onClick={() => setOpen((v) => !v)}
      >
        {"資訊"}
      </Button>
      <aside id="info-rail-drawer" className="three-col-right" data-block="info-rail" data-open={open} aria-label="資訊">
        {children}
      </aside>
    </>
  );
}
