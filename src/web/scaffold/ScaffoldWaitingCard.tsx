import type { ReactNode } from "react";
import type { ScaffoldCard } from "../../shared/scaffold-diff.ts";
import { WAIT_CONFIRM } from "./words.ts";

// 待決定最上面的升級卡：升級停下來等廠主。它不是任務，不算進筆數。specs/scaffold-diff/design.md 6.4。
// 樣子跟同一個外殼的任務卡一樣。原因是派工寫的字，一律當純文字畫。
export function ScaffoldWaitingCard({ card, mobile = false }: { card: ScaffoldCard; mobile?: boolean }): ReactNode {
  const why = card.why ?? (card.state === "waiting-owner" ? WAIT_CONFIRM : null);
  const title = "腳手架升級停下來了";
  if (mobile) {
    return (
      <a className="m-card" href="#/m/scaffold-diff" data-scaffold-card="">
        <p className="m-card-kind">{title}</p>
        {why === null ? null : <p className="m-card-what">{why}</p>}
      </a>
    );
  }
  return (
    <a className="waiting-card bar-notice" href="#/scaffold-diff" data-scaffold-card="">
      <p className="waiting-title">{title}</p>
      {why === null ? null : <p className="waiting-what">{why}</p>}
    </a>
  );
}
