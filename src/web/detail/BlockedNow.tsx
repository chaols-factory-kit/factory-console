import { Text as MText } from "@mantine/core";
import type { ReactNode } from "react";
import type { Task } from "../../shared/model.ts";
import { waitingOn } from "../../shared/waiting-on.ts";
import { Heading } from "../heading/Heading.tsx";
import { StationName } from "../icons/StationName.tsx";
import type { RelationsState } from "../relations/useRelations.ts";
import { STATE_TEXT } from "./Now.tsx";
import { StateIcon, stateText } from "../state/StateIcon.tsx";
import { sourceText } from "./sourceText.ts";

// 詳細頁「目前」區的唯讀一段：在等誰、待裁決的來源。沒有就整段不畫。不加按鈕、不發請求。
export function BlockedNow({
  task,
  tasks,
  relations,
}: {
  task: Task;
  tasks: Task[];
  relations: RelationsState | undefined;
}): ReactNode {
  const place = task.place;
  if (place === null || task.state !== "open") return null;
  const view = waitingOn(task, relations ?? { phase: "loading" }, tasks);
  const from = sourceText(task);
  if (view.kind === "free" && from === null) return null;
  const holding = view.kind === "waiting" || view.kind === "children" || view.kind === "spawning" || view.kind === "merging";

  const sub = (
    <>
      <StationName box={place.box} /> · {holding ? "等待中" : STATE_TEXT[place.state]}
    </>
  );
  return (
    <section data-block="blocked" aria-label="卡住">
      <Heading title="目前" sub={sub} help="目前" />
      {view.kind === "waiting" ? (
        <dl className="kv blocked-by">
          <dt>等待中</dt>
          <dd>
            {view.blockers.map((b) => (
              <div key={b.number} className="blocker">
                <StateIcon state={b.state} />{" "}
                <a href={`#/task/${b.number}`}>#{b.number}</a>（{b.box === null ? "所在站讀不到" : <StationName box={b.box} />}）
                {b.via === "parent" ? <span className="via-parent">　主任務掛的</span> : null}
                {b.waitingFor.length === 0 ? null : (
                  <div className="also-waiting">
                    　#{b.number} 也等待{" "}
                    {b.waitingFor.map((m, j) => (
                      <span key={m}>
                        {j > 0 ? " " : null}
                        <a href={`#/task/${m}`}>#{m}</a>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </dd>
        </dl>
      ) : null}
      {view.kind === "children" ? (
        <dl className="kv blocked-by" data-block="children">
          <dt>在等子任務</dt>
          <dd>
            {view.open.map((c) => (
              <div key={c.number} className="blocker">
                <StateIcon state={c.state} /> <a href={`#/task/${c.number}`}>#{c.number}</a>
                {c.state === "waiting" ? (
                  <span className="mc-owner">　{c.source === null ? stateText("waiting") : `${stateText("waiting")}・${c.source}`}</span>
                ) : null}
              </div>
            ))}
            {view.more > 0 ? <div className="blocker">另 {view.more} 筆</div> : null}
          </dd>
        </dl>
      ) : null}
      {view.kind === "spawning" ? (
        <MText data-block="spawning">
          在等規格站補開子任務 {view.got}/{view.blocks}
        </MText>
      ) : null}
      {view.kind === "merging" ? <MText data-block="merging">子任務都關了，等合併</MText> : null}
      {view.kind === "unknown" ? <MText role="alert">⚠ 讀不到擋住者，關聯未知</MText> : null}
      {view.kind === "pending" ? <MText>關係還沒讀</MText> : null}
      {from === null ? null : (
        <dl className="kv stopped-from">
          <dt>來源</dt>
          <dd className="src">{from}</dd>
        </dl>
      )}
    </section>
  );
}
