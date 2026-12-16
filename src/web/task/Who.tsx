import { Text as MText } from "@mantine/core";
import { useState, type ReactNode } from "react";
import type { Decision, DecisionWho } from "../../shared/model.ts";
import { formatTime } from "../time.ts";

const VALID_LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;

// 誰決定的。自動：只寫字，沒有頭像。廠主：頭像（server 代抓）與名稱，抓不到只寫名稱。不知道：照寫。
export function Who({ who, login }: { who: DecisionWho; login: string }): ReactNode {
  const [broken, setBroken] = useState(false);
  if (who === "auto") return <span className="who who-auto">誰決定的：自動</span>;
  if (who === "unknown") return <span className="who who-unknown">誰決定的：不知道</span>;
  const showImg = !broken && VALID_LOGIN.test(login);
  return (
    <span className="who who-owner">
      誰決定的：
      {showImg ? (
        <img className="who-avatar" src={`/api/avatar/${encodeURIComponent(login)}`} alt="" width={20} height={20} onError={() => setBroken(true)} />
      ) : null}
      {login === "" ? "廠主" : login}
    </span>
  );
}

// 決定過的一輪：唯讀，寫結果與誰決定的。沒有這一筆（舊資料）寫「沒有紀錄」。
export function Decided({ decision, login }: { decision: Decision | undefined; login: string }): ReactNode {
  if (decision === undefined) {
    return <MText size="sm" className="decided decided-none">決定紀錄：沒有紀錄</MText>;
  }
  return (
    <div className="decided" data-who={decision.who}>
      <MText size="sm">{`結果：${decision.result}`}</MText>
      <MText size="sm" c="dimmed">{formatTime(decision.at)}</MText>
      <MText size="sm"><Who who={decision.who} login={login} /></MText>
    </div>
  );
}
