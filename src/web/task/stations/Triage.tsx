import type { ReactNode } from "react";
import { kindName } from "../../../shared/kind-name.ts";
import type { Task } from "../../../shared/model.ts";
import { classifyComment } from "../../actions/decision.ts";
import { Triage as TriageActions } from "../../actions/Triage.tsx";
import { Heading } from "../../heading/Heading.tsx";
import { Text } from "../../Text.tsx";

// 分辨：只放結果。最新一則路線說明、中文類型；提問收合成「問過的問題」，舊的路線說明收合成「以前的結果」。
// 留言不放作者與時間；標題像分辨站、但不是設定的帳號寫的留言不算，不畫。
// 等你回答（waiting）時，問題、回答框與送出在最上面，「送回分辨」與「判定不做」縮小放最下面。
// （specs/task-middle-column/design.md 6.3）
export function Triage({ task, waiting = false }: { task: Task; waiting?: boolean }): ReactNode {
  const station = task.line?.stations.find((s) => s.station === "分辨");
  const comments = (station?.comments ?? []).filter((c) => !c.impersonated);
  const routes = comments.filter((c) => classifyComment(c.body) === "route");
  const questions = comments.filter((c) => classifyComment(c.body) === "question");
  const latest = routes.at(-1);
  const previous = routes.slice(0, -1).reverse();
  // 等回答時，最新那一則提問在最上面的回答區，不重複放。
  const earlier = (waiting ? questions.slice(0, -1) : questions).reverse();
  const kind = kindName(task.kind_labels);
  return (
    <div className="station-panel-body" data-station-panel="triage">
      {waiting ? <TriageActions task={task} part="answer" /> : null}
      <section data-block="triage-result" aria-label="結果">
        <Heading title="結果" sub="分辨站的判斷" help="各站紀錄" />
        {latest === undefined ? (
          <p>還沒有結果</p>
        ) : (
          <>
            <p data-field="kind">類型：{kind ?? "還沒分類"}</p>
            <Text taskLinks>{latest.body}</Text>
          </>
        )}
      </section>
      {earlier.length === 0 ? null : (
        <details data-block="triage-asked">
          <summary>問過的問題（{earlier.length}）</summary>
          {earlier.map((c, i) => (
            <Text key={`${i}-${c.body.slice(0, 20)}`} taskLinks>
              {c.body}
            </Text>
          ))}
        </details>
      )}
      {previous.length === 0 ? null : (
        <details data-block="triage-previous">
          <summary>以前的結果（{previous.length}）</summary>
          {previous.map((c, i) => (
            <Text key={`${i}-${c.body.slice(0, 20)}`} taskLinks>
              {c.body}
            </Text>
          ))}
        </details>
      )}
      {waiting ? (
        <div data-part="triage-buttons">
          <TriageActions task={task} part="buttons" />
        </div>
      ) : null}
    </div>
  );
}
