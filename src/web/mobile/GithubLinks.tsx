import type { MouseEvent, ReactNode } from "react";

const TASK_HREF = /^#\/task\/(\d+)$/;

// 名字是舊的，行為已改：不再開 GitHub（要改名另開一筆）。
// 裡面桌面元件的 `#/task/<n>` 連結，在外層攔下來，改進手機任務頁 `#/m/task/<n>`。桌面元件的檔案不動。
// 連到桌面已完成頁的 `#/done` 改去手機的已完成頁。
// repo 已用不到，保留是為了不動呼叫端。
export function GithubLinks({ children }: { repo: string; children: ReactNode }): ReactNode {
  const onClick = (e: MouseEvent<HTMLDivElement>): void => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = (e.target as Element).closest("a");
    if (a === null) return;
    const href = a.getAttribute("href") ?? "";
    if (href === "#/done") {
      e.preventDefault();
      window.location.hash = "#/m/done";
      return;
    }
    // 外迴圈任務沒有任務頁，桌面元件連的是電腦版的外迴圈頁。
    if (href === "#/outer-loop") {
      e.preventDefault();
      window.location.hash = "#/m/outer-loop";
      return;
    }
    const m = TASK_HREF.exec(href);
    if (m === null) return;
    e.preventDefault();
    window.location.hash = `#/m/task/${m[1]}`;
  };
  return (
    <div className="m-github-links" onClick={onClick}>
      {children}
    </div>
  );
}
