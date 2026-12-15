import { Text as MText } from "@mantine/core";
import type { ReactNode } from "react";
import type { GateSettings, PullRequest, Task } from "../../shared/model.ts";
import { Heading } from "../heading/Heading.tsx";
import { formatDuration, formatTokens } from "../line/TraceCard.tsx";
import { RelatedColumn } from "../related/RelatedColumn.tsx";
import { BlockedGraph } from "../relations/BlockedGraph.tsx";
import { graph } from "../relations/graph.ts";
import type { RelationView } from "../relations/useRelations.ts";
import { GateContainerAlert } from "../gate/GateContainerAlert.tsx";
import { CI_STATE, PullCard } from "../detail/PullCard.tsx";
import { Now, type SpecState } from "../detail/Now.tsx";
import { TaskBody } from "../detail/TaskBody.tsx";
import { DecisionLayout } from "../detail/DecisionLayout.tsx";
import { NO_DATA } from "../decide/Header.tsx";
import { Pager } from "../decide/Pager.tsx";
import { Reviewed } from "../decide/Reviewed.tsx";
import { RiskMatrix } from "../decide/RiskMatrix.tsx";
import { Text } from "../Text.tsx";

const openPulls = (t: Task): PullRequest[] => t.pulls.filter((p) => p.state === "open");

// 這一站花了什麼。取自現在所在那一站的 trace.summary；沒有動作紀錄整行寫「還沒有資料」。
function spentText(task: Task): string {
  const station = task.line.stations.find((s) => s.station === task.line.current);
  const trace = station?.trace ?? null;
  if (trace === null) return `花費：${NO_DATA}`;
  const s = trace.summary;
  const tools = trace.rounds.reduce((sum, r) => sum + r.tools.length, 0);
  const tokens = s.tokens === null ? NO_DATA : `${formatTokens(s.tokens)} tokens`;
  const time = s.duration_ms === null ? NO_DATA : formatDuration(s.duration_ms);
  return `花費：${s.rounds} 輪 · ${tokens} · ${time} · ${tools} 次工具呼叫`;
}

function Decision({ task, spec, onSpecDone }: { task: Task; spec: SpecState; onSpecDone: () => void }): ReactNode {
  return (
    <>
      {/* Now 裡已經有退回上一個標籤（StepBack），不另外再畫一顆。 */}
      <Now task={task} spec={spec} onSpecDone={onSpecDone} />
      {openPulls(task).map((p) => (
        <MText key={p.number} size="sm" className="decide-scope">{`一次只作用在 PR #${p.number}`}</MText>
      ))}
      <MText size="sm" className="decide-spent">{spentText(task)}</MText>
      <MText size="sm" className="decide-exit">{`exit code：${NO_DATA}`}</MText>
    </>
  );
}

function Material({
  task,
  repo,
  parent,
  settings,
}: {
  task: Task;
  repo: string;
  parent: Task | null;
  settings: GateSettings | null;
}): ReactNode {
  const pulls = task.pulls.filter((p) => p.risk_note !== null);
  const open = openPulls(task);
  return (
    <>
      <section data-block="risk-note" aria-label="風險說明">
        <Heading title="風險說明" sub={pulls.length === 0 ? "沒有風險說明" : `${pulls.length} 份`} help="風險說明" />
        {pulls.map((p) => (
          <div key={p.number} className="risk-note">
            <MText size="sm" c="dimmed">{`PR #${p.number} · commit ${p.risk_note?.commit ?? ""} · ${p.risk_note?.at ?? ""}`}</MText>
            <Text pull={p.number}>{p.risk_note?.body ?? ""}</Text>
          </div>
        ))}
        <Reviewed task={task} parent={parent} settings={settings} />
        {open.map((p) => (
          <MText key={p.number} size="sm" className="decide-ci">{`CI 狀態：${CI_STATE[p.ci]}`}</MText>
        ))}
      </section>
      <RiskMatrix severity={task.severity} />
      <section data-block="changes" aria-label="變更">
        <Heading title="變更" sub="檔案清單與增減行數" help="變更" />
        <MText size="sm" className="decide-changes">{`變更清單：${NO_DATA}`}</MText>
        {open.map((p) => (
          <MText key={p.number} size="sm">
            <a href={`https://github.com/${repo}/pull/${p.number}`} target="_blank" rel="noreferrer noopener">
              {`在 GitHub 看 PR #${p.number}`}
            </a>
          </MText>
        ))}
      </section>
      <TaskBody body={task.body} />
      <MText size="sm" className="decide-author">{`作者與時間：${NO_DATA}`}</MText>
      <PullCard pulls={task.pulls} />
    </>
  );
}

function Related({
  task,
  tasks,
  relation,
  relations,
  repo,
}: {
  task: Task;
  tasks: Task[];
  relation: RelationView | undefined;
  relations: Record<number, RelationView> | undefined;
  repo: string;
}): ReactNode {
  const drawn = relations !== undefined && graph(tasks, relations).boxes.length > 0;
  return (
    <>
      <RelatedColumn task={task} relation={relation} tasks={tasks} repo={repo} />
      {drawn ? (
        <BlockedGraph tasks={tasks} relations={relations} />
      ) : (
        <MText size="sm" className="decide-graph-empty">{`關係小圖：${NO_DATA}`}</MText>
      )}
    </>
  );
}

// 「決定」分頁：原樣搬自舊決定頁的三欄。按鈕都是現有元件（Now），打現有的動作路由；不新增任何會改 GitHub 的動作。
// 任務在待決定清單裡才畫上一筆、下一筆；不在就寫「現在沒有要你決定的事」。
export function DecideTab({
  task,
  tasks,
  queue,
  relation,
  relations,
  repo,
  parent,
  settings,
  spec,
  onSpecDone,
}: {
  task: Task;
  tasks: Task[];
  queue: Task[];
  relation: RelationView | undefined;
  relations: Record<number, RelationView> | undefined;
  repo: string;
  parent: Task | null;
  settings: GateSettings | null;
  spec: SpecState;
  onSpecDone: () => void;
}): ReactNode {
  if (!queue.some((t) => t.number === task.number)) {
    return (
      <div data-decide="not-waiting">
        <MText>{`#${task.number} 現在沒有要你決定的事`}</MText>
      </div>
    );
  }
  return (
    <>
      <Pager queue={queue} number={task.number} />
      <DecisionLayout
        left={<Related task={task} tasks={tasks} relation={relation} relations={relations} repo={repo} />}
        middle={<Material task={task} repo={repo} parent={parent} settings={settings} />}
        right={<Decision task={task} spec={spec} onSpecDone={onSpecDone} />}
        alert={<GateContainerAlert task={task} />}
      />
    </>
  );
}
