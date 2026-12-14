import { Button, Text as MText } from "@mantine/core";
import type { ReactNode } from "react";
import { taskHandling } from "../../shared/handling.ts";
import type { GateSettings, PullRequest, Task } from "../../shared/model.ts";
import { useGateSettingsContext } from "../settings/GateSettingsContext.tsx";
import { Reviewed } from "./Reviewed.tsx";
import { reloadPage } from "../actions/common.tsx";
import { GateContainerAlert } from "../gate/GateContainerAlert.tsx";
import { Heading } from "../heading/Heading.tsx";
import { GoTo } from "../icons/index.ts";
import { Icon } from "../icons/Icon.tsx";
import { formatDuration, formatTokens } from "../line/TraceCard.tsx";
import { RelatedColumn } from "../related/RelatedColumn.tsx";
import { BlockedGraph } from "../relations/BlockedGraph.tsx";
import { graph } from "../relations/graph.ts";
import type { RelationView } from "../relations/useRelations.ts";
import { CI_STATE, PullCard } from "../detail/PullCard.tsx";
import { Now, type SpecState } from "../detail/Now.tsx";
import { TaskBody } from "../detail/TaskBody.tsx";
import { DecisionLayout } from "../detail/DecisionLayout.tsx";
import { Text } from "../Text.tsx";
import { Header, NO_DATA } from "./Header.tsx";
import { Pager } from "./Pager.tsx";
import { decisionQueue } from "./queue.ts";
import { RiskMatrix } from "./RiskMatrix.tsx";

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

// 決定頁：#/decide/<編號>。三欄，DOM 順序右、左、中。
// 按鈕都是現有元件（Now），打現有的動作路由；這一頁不新增任何會改 GitHub 的動作。
export function DecidePage({
  number,
  raw,
  tasks,
  now,
  repo = "",
  relation,
  relations,
  spec = { phase: "idle" },
  onSpecDone = reloadPage,
  loading = false,
  full = { state: "ready", reason: null, retry: () => {} },
}: {
  // 重讀還沒回來。只在編號不在清單裡時有意義：寫讀取中，不寫找不到。
  loading?: boolean;
  // 這一筆是精簡版時，讀完整版的進度（useFullTask）。讀取中與失敗都不畫站與時間線。
  full?: { state: "ready" | "loading" | "failed"; reason: string | null; retry: () => void };
  number: number | null;
  raw: string;
  tasks: Task[];
  now: string;
  repo?: string;
  relation?: RelationView;
  // 全部任務的關係，關係小圖用。沒有就寫「還沒有資料」。
  relations?: Record<number, RelationView>;
  spec?: SpecState;
  onSpecDone?: () => void;
}): ReactNode {
  const settings = useGateSettingsContext();
  const parentNumberOf = (n: number): number | null => {
    const r = relations?.[n];
    return r?.status === "ok" ? r.parent : null;
  };
  const gate = settings === null ? undefined : { settings, parentOf: parentNumberOf };
  const queue = decisionQueue(tasks, gate);
  // 審查停的任務被加進待決定時 place 已經改成 waiting，所以從 queue 找。
  const task = number === null ? undefined : (queue.find((t) => t.number === number) ?? tasks.find((t) => t.number === number));
  const parentNumber = task === undefined ? null : parentNumberOf(task.number);
  const parent = parentNumber === null ? null : (tasks.find((t) => t.number === parentNumber) ?? null);
  if (task === undefined) {
    if (raw === "" && queue.length === 0) {
      return (
        <article className="decide" data-decide="empty">
          <MText>沒有任務待決定</MText>
          <a href="#/">回產線</a>
        </article>
      );
    }
    if (loading) {
      return (
        <article className="decide" data-decide="loading">
          <MText>讀取中</MText>
        </article>
      );
    }
    return (
      <article className="decide" data-decide="not-found">
        <MText role="alert">{`找不到 #${number ?? raw}`}</MText>
      </article>
    );
  }
  if (full.state !== "ready") {
    return (
      <article className="decide" data-decide={full.state}>
        {full.state === "loading" ? (
          <MText>讀取中</MText>
        ) : (
          <>
            <MText role="alert">{full.reason}</MText>
            <Button type="button" variant="default" onClick={full.retry}>重試</Button>
          </>
        )}
      </article>
    );
  }
  if (!queue.some((t) => t.number === task.number)) {
    return (
      <article className="decide" data-decide="not-waiting">
        <MText>{`#${task.number} 現在沒有要你決定的事`}</MText>
        <a href={`#/task/${task.number}`}>任務詳情 <Icon of={GoTo} size={14} /></a>
      </article>
    );
  }
  return (
    <article className="decide" data-decide={task.number}>
      <Header
        task={task}
        now={now}
        pager={<Pager queue={queue} number={task.number} />}
        handling={taskHandling(task, { settings, parent: () => parent })}
      />
      <DecisionLayout
        left={<Related task={task} tasks={tasks} relation={relation} relations={relations} repo={repo} />}
        middle={<Material task={task} repo={repo} parent={parent} settings={settings} />}
        right={<Decision task={task} spec={spec} onSpecDone={onSpecDone} />}
        alert={<GateContainerAlert task={task} />}
      />
    </article>
  );
}
