import { Text as MText } from "@mantine/core";
import type { ReactNode } from "react";
import type { Task } from "../../shared/model.ts";
import type { RelatedState, RelationInput } from "../../shared/related.ts";
import { relatedCards } from "../../shared/related.ts";
import { Icon } from "../icons/Icon.tsx";
import { Failed, Warn } from "../icons/index.ts";
import { RelatedCard } from "./RelatedCard.tsx";

function subtitle(state: RelatedState): string {
  switch (state.kind) {
    case "loading": return "讀取中";
    case "unreadable": return "讀不到";
    case "no-credential": return "沒有憑證";
    case "empty": return "0 筆";
    case "cards": return `${state.cards.length} 筆`;
  }
}

// 外殼：呼叫 relatedCards，交給畫面。不新增請求。
export function RelatedColumn(props: { task: Task; relation: RelationInput | undefined; tasks: Task[]; repo: string }): ReactNode {
  return <RelatedColumnView state={relatedCards(props.task, props.relation, props.tasks)} tasks={props.tasks} repo={props.repo} />;
}

// 畫面本身。狀態由外面給。讀不到只在這一欄顯示，不丟例外。
export function RelatedColumnView({ state, repo }: { state: RelatedState; tasks: Task[]; repo: string }): ReactNode {
  return (
    <section className="related-column" aria-label="關聯的任務">
      <header className="related-header">
        <MText fw={400}>關聯的任務</MText>
        <MText size="sm" c="dimmed">{subtitle(state)}</MText>
      </header>
      <Content state={state} repo={repo} />
    </section>
  );
}

function Content({ state, repo }: { state: RelatedState; repo: string }): ReactNode {
  switch (state.kind) {
    case "loading":
      return <div className="related-frame" data-frame="loading">讀取中</div>;
    case "unreadable":
      return (
        <div className="related-frame" data-frame="unreadable" role="alert">
          <div><Icon of={Failed} /> 關係讀不到</div>
          <div>這不等於沒有關聯的任務</div>
          {state.reason === "" ? null : <div className="related-reason">{state.reason}</div>}
        </div>
      );
    case "no-credential":
      return (
        <div className="related-frame" data-frame="no-credential" role="alert">
          <Icon of={Warn} /> 沒有憑證，讀不到關係
        </div>
      );
    case "empty":
      return <div className="related-frame" data-frame="empty">沒有關聯的任務</div>;
    case "cards":
      return (
        <div className="related-cards">
          {state.cards.map((c) => (
            <RelatedCard key={c.number} card={c} repo={repo} />
          ))}
        </div>
      );
  }
}
