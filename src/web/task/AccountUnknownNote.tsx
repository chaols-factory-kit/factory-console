import { Text as MText } from "@mantine/core";
import type { ReactNode } from "react";

// 帳號還問不到，證據與風險說明都不採信。中欄在「沒有紀錄」的位置寫明原因（specs/account-retry）。
export function AccountUnknownNote(): ReactNode {
  return (
    <MText className="round-none" data-part="account-unknown">
      還不知道你的 GitHub 帳號，證據先不顯示
    </MText>
  );
}
