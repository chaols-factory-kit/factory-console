import { Text as MText } from "@mantine/core";
import type { ReactNode } from "react";
import type { Decision, DecisionWho } from "../../shared/model.ts";
import { formatTime } from "../time.ts";

// 誰決定的。自動寫「自動」，廠主寫「你」，代決定寫「代你」，不寫帳號或組織名稱，也沒有頭像。不知道：照寫。
export function Who({ who }: { who: DecisionWho }): ReactNode {
  if (who === "auto") return <span className="who who-auto">誰決定的：自動</span>;
  if (who === "proxy") return <span className="who who-proxy">誰決定的：代你</span>;
  if (who === "unknown") return <span className="who who-unknown">誰決定的：不知道</span>;
  return <span className="who who-owner">誰決定的：你</span>;
}

// 決定過的一輪：唯讀，寫結果與誰決定的。沒有這一筆（舊資料）寫「沒有紀錄」。
export function Decided({ decision }: { decision: Decision | undefined }): ReactNode {
  if (decision === undefined) {
    return <MText size="sm" className="decided decided-none">決定紀錄：沒有紀錄</MText>;
  }
  return (
    <div className="decided" data-who={decision.who}>
      <MText size="sm">{`結果：${decision.result}`}</MText>
      <MText size="sm" c="dimmed">{formatTime(decision.at)}</MText>
      <MText size="sm"><Who who={decision.who} /></MText>
    </div>
  );
}
