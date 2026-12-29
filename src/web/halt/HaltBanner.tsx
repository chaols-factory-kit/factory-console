import type { ReactNode } from "react";
import type { Quota } from "../../shared/model.ts";
import { useDispatchHaltView } from "./DispatchHaltContext.ts";
import css from "./halt.module.css";
import { haltText, mergesQuota, quotaReason, sinceText } from "./text.ts";

// 首頁與手機產線頁最上面那一條。沒有暫停就什麼都不渲染。
// quota 與 readAt 是額度橫幅本來拿的那兩個：原因是 GitHub 額度時兩條合成這一條。
export function HaltBanner({ quota = null, readAt = null, mobile = false }: { quota?: Quota | null; readAt?: string | null; mobile?: boolean }): ReactNode {
  const { data } = useDispatchHaltView();
  if (data === null || data.halt === null) return null;
  const { halt, now } = data;
  const text = haltText(halt);
  const reason = mergesQuota(halt, quota) ? [quotaReason(quota, readAt)] : text.home;
  const since = sinceText(halt, now);
  return (
    <div className={css.halt} role="status" data-halt={halt.kind} data-tone={text.tone}>
      <b>{text.title}</b>
      <span className={css.txt}>
        {reason.map((part, i) =>
          typeof part === "number" ? (
            <a key={i} href={`${mobile ? "#/m/task/" : "#/task/"}${part}`}>
              #{part}
            </a>
          ) : (
            part
          ),
        )}
      </span>
      {since === "" ? null : <span className={css.since}>{since}</span>}
    </div>
  );
}
