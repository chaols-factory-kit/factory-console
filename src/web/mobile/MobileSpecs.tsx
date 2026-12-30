import type { ReactNode } from "react";
import { UpdateLog } from "../updatelog/UpdateLog.tsx";
import { UpdateLogDetail } from "../updatelog/UpdateLogDetail.tsx";

// 更新日誌清單（手機）。同一份資料、同一組篩選與分組函式，只讀。
export function MobileSpecs({ now = "" }: { now?: string } = {}): ReactNode {
  return <UpdateLog mobile now={now} />;
}

// 更新日誌內頁（手機）。四個分頁，目錄在文件上方收合，只讀：沒有核准、沒有編輯、不畫 spec.json。
export function MobileSpecView({ name }: { name: string }): ReactNode {
  return <UpdateLogDetail number={null} raw={name} spec={name} mobile />;
}
