import { Text as MText } from "@mantine/core";
import type { ReactNode } from "react";
import type { RelatedCard as Card, RelatedKind } from "../../shared/related.ts";
import { historyOf } from "../../shared/related.ts";
import { Icon } from "../icons/Icon.tsx";
import { Blocked, Child, Parent } from "../icons/index.ts";
import { StationName } from "../icons/StationName.tsx";
import { formatTime } from "../time.ts";

const KIND_TEXT: Record<RelatedKind, { icon: ReactNode; text: string }> = {
  parent: { icon: <Icon of={Parent} />, text: "父任務" },
  child: { icon: <Icon of={Child} />, text: "子任務" },
  blocked_by: { icon: <Icon of={Blocked} />, text: "擋住這筆" },
  blocks: { icon: "⏸", text: "被這筆擋住" },
  mentioned_by: { icon: "@", text: "提到這筆" },
};

function placeText(card: Card): ReactNode {
  if (card.task === null) return "讀不到";
  if (card.task.state === "closed") return "已關掉";
  const box = card.task.place?.box;
  return box === undefined ? "讀不到" : <StationName box={box} />;
}

// 一張卡。原生 <details>：預設收起，不產生 button。內文與歷史一律文字節點。
export function RelatedCard({ card, repo }: { card: Card; repo: string }): ReactNode {
  const task = card.task;
  return (
    <details className="related-card" data-number={card.number}>
      <summary className="related-card-summary">
        <span className="related-kinds">
          {card.kinds.map((k) => (
            <span key={k} className="related-kind">
              {typeof KIND_TEXT[k].icon === "string" ? <span aria-hidden="true">{KIND_TEXT[k].icon}</span> : KIND_TEXT[k].icon}{" "}
              {KIND_TEXT[k].text}
            </span>
          ))}
        </span>
        <span className="related-number">#{card.number}</span>
        <span className="related-title">{task === null ? "" : task.title}</span>
        <span className="related-place">{placeText(card)}</span>
      </summary>
      <div className="related-card-body">
        {task === null ? (
          <>
            <MText size="sm">內容與歷史讀不到</MText>
            <a href={`https://github.com/${repo}/issues/${card.number}`} target="_blank" rel="noopener noreferrer">
              在 GitHub 開 #{card.number}
            </a>
          </>
        ) : (
          <>
            <div className="related-scroll related-body-text">{task.body === "" ? "沒有內文" : task.body}</div>
            <History task={task} />
            <a href={`#/task/${card.number}`}>開任務詳細</a>
          </>
        )}
      </div>
    </details>
  );
}

function History({ task }: { task: NonNullable<Card["task"]> }): ReactNode {
  const events = historyOf(task);
  return (
    <div className="related-scroll related-history">
      {events.length === 0
        ? "還沒有標籤事件"
        : events.map((e, i) => (
            <div key={i} className="related-history-row">
              {formatTime(e.at)}　{e.action === "labeled" ? "貼上" : "撕掉"}　{e.label}　{e.actor}
            </div>
          ))}
    </div>
  );
}
