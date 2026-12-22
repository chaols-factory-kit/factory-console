import { Button, List, Text as MText } from "@mantine/core";
import { useState, type MutableRefObject, type ReactNode } from "react";
import { taskHandling } from "../../shared/handling.ts";
import { kindName } from "../../shared/kind-name.ts";
import type { PullRequest, Task } from "../../shared/model.ts";
import { SEVERITY } from "../../shared/severity.ts";
import { QueueTrail } from "../detail/QueueTrail.tsx";
import { useQueueTrail, type Held } from "../detail/useQueueTrail.ts";
import { Children } from "../relations/Children.tsx";
import { openBlockers } from "../relations/graph.ts";
import type { RelationsState, RelationView } from "../relations/useRelations.ts";
import { HANDLING_NAME } from "../state/AutoMark.tsx";
import { useHandlingCtx } from "../state/useHandlingCtx.ts";
import { formatTime } from "../time.ts";
import type { StationKey } from "../../shared/task-stations.ts";
import { RunRail, type RunShare } from "./run/RunRail.tsx";
import { DecisionRow } from "./DecisionRow.tsx";
import { decisionKey } from "./decisionKey.ts";
import { HelpButton, HelpPop } from "./HelpPop.tsx";
import type { RailHelpKey } from "./railHelp.ts";

const noJump = (): void => {};

// PR 卡住：CI 紅了，或派工停手而且還沒合併。只看任務身上已有的欄位，不發請求。
export function prStuck(task: Task, pull: PullRequest): boolean {
  if (pull.state !== "open") return false;
  if (pull.ci === "failure") return true;
  return task.dispatch_stopped !== undefined && !task.dispatch_stopped.merged_at;
}

// 展開才掛載：useQueueTrail 在這個元件裡，沒展開就不存在，也不發請求。
function TrailBody({ number, cache }: { number: number; cache: MutableRefObject<Held | null> }): ReactNode {
  return <QueueTrail state={useQueueTrail(number, cache)} />;
}

// 卡住的提示：紅色左框，粗體寫原因，下面「看合併佇列的經過」，點了才掛載 TrailBody。
function StuckRow({ task, pull, cache }: { task: Task; pull: PullRequest; cache: MutableRefObject<Held | null> }): ReactNode {
  const [open, setOpen] = useState(false);
  if (!prStuck(task, pull)) return null;
  return (
    <div className="info-note" data-note="stuck" data-info-row="pr">
      <div className="info-bold">{pull.ci === "failure" ? "CI 失敗，PR 卡住了" : "派工停手，PR 還沒合併"}</div>
      <Button type="button" variant="subtle" size="compact-xs" data-info-toggle="queue" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {open ? "收起合併佇列的經過" : "看合併佇列的經過"}
      </Button>
      {open ? <TrailBody number={task.number} cache={cache} /> : null}
    </div>
  );
}

// 被擋住的提示：橘色左框，一筆一列，編號加標題；找不到標題的只寫編號。
function BlockedNote({ blockedBy, tasks }: { blockedBy: number[]; tasks: Task[] }): ReactNode {
  const open = openBlockers(blockedBy, tasks);
  if (open.length === 0) return null;
  return (
    <div className="info-note" data-note="blocked">
      <div className="info-bold">被 {open.length} 筆擋住</div>
      {open.map((n) => {
        const title = tasks.find((t) => t.number === n)?.title ?? "";
        return (
          <div key={n} className="info-one" {...(title ? { title } : {})}>
            <span className="info-nowrap">#{n}</span>
            {title ? ` ${title}` : ""}
          </div>
        );
      })}
    </div>
  );
}

const PR_STATE_NAME: Record<PullRequest["state"], string> = { open: "開著", merged: "已合併", closed: "已關掉" };
const CI_NAME: Record<PullRequest["ci"], string> = { success: "通過", failure: "失敗", pending: "跑著", none: "沒有" };

function Tag({ children, tone }: { children: ReactNode; tone?: string }): ReactNode {
  return (
    <span className="chip" {...(tone ? { "data-tone": tone } : {})}>
      {children}
    </span>
  );
}

// 一列：欄位名、值（chip）、問號；說明框開在這一列裡面、值的正下方。
function FactRow({
  rowKey,
  label,
  helpKey,
  openKey,
  onToggle,
  current,
  children,
}: {
  rowKey: string;
  label: string;
  helpKey?: RailHelpKey;
  openKey: RailHelpKey | null;
  onToggle: (key: RailHelpKey) => void;
  current?: readonly string[];
  children: ReactNode;
}): ReactNode {
  return (
    <div className="info-row" data-row={rowKey}>
      <dt className="info-muted">{label}</dt>
      <dd>
        {children}
        {helpKey ? <HelpButton helpKey={helpKey} open={openKey === helpKey} onToggle={onToggle} /> : null}
      </dd>
      {helpKey && openKey === helpKey ? <HelpPop helpKey={helpKey} current={current ?? []} /> : null}
    </div>
  );
}

function Block({ name, title, children }: { name: string; title: string; children: ReactNode }): ReactNode {
  return (
    <section data-info={name} aria-label={title}>
      <h3 className="info-title">{title}</h3>
      {children}
    </section>
  );
}

function ChildrenBody({ relation, tasks }: { relation: RelationView | undefined; tasks: Task[] }): ReactNode {
  if (relation === undefined) return <MText className="info-muted">關係還沒讀</MText>;
  if (relation.status !== "ok") return null;
  if (relation.children.length === 0) return <MText className="info-muted">沒有子任務</MText>;
  return <Children children={relation.children} tasks={tasks} />;
}

// 右欄：這筆任務、子任務、執行紀錄、決定、標籤經過。不依賴選中的步驟，不放按鈕。
// 每一區各自處理失敗；右欄自己只在展開合併佇列時發請求。
export function InfoRail({
  task,
  tasks,
  relation,
  relations,
  queueCache,
  selectedStation = null,
  run,
  onShare,
  onJump,
  repo,
}: {
  repo?: string | undefined;
  task: Task;
  tasks: Task[];
  relation: RelationView | undefined;
  relations?: RelationsState;
  queueCache: MutableRefObject<Held | null>;
  selectedStation?: StationKey | null;
  run?: number | "latest" | undefined;
  onShare?: ((share: RunShare) => void) | undefined;
  onJump?: ((key: string) => void) | undefined;
}): ReactNode {
  const ctx = useHandlingCtx(tasks, relations);
  const handling = taskHandling(task, ctx);
  const pull = task.pulls.filter((p) => p.state === "open").at(-1) ?? task.pulls.at(-1);
  const level = task.severity.level;
  const [helpOpen, setHelpOpen] = useState<RailHelpKey | null>(null);
  const toggleHelp = (key: RailHelpKey): void => setHelpOpen((cur) => (cur === key ? null : key));
  const sevText = level === null ? (task.severity.conflict ? "標籤互相矛盾" : "還沒分級") : SEVERITY[level].name;
  const kindText = kindName(task.kind_labels) ?? "還沒分類";
  const blockedBy = relation !== undefined && relation.status === "ok" ? relation.blocked_by : [];
  const decisions = task.decisions ?? [];
  const labelEvents = task.label_events ?? [];
  return (
    <div className="info-rail">
      <Block name="task" title="這筆任務">
        <dl className="info-facts">
          <FactRow rowKey="sev" label="等級" helpKey="sev" openKey={helpOpen} onToggle={toggleHelp} current={[sevText]}>
            <Tag>{sevText}</Tag>
          </FactRow>
          <FactRow rowKey="kind" label="類型" helpKey="kind" openKey={helpOpen} onToggle={toggleHelp} current={[kindText]}>
            <Tag>{kindText}</Tag>
          </FactRow>
          <FactRow rowKey="who" label="誰處理" helpKey="who" openKey={helpOpen} onToggle={toggleHelp} current={[HANDLING_NAME[handling]]}>
            <Tag>{HANDLING_NAME[handling]}</Tag>
          </FactRow>
          <FactRow rowKey="pr" label="PR" helpKey="pr" openKey={helpOpen} onToggle={toggleHelp} current={pull ? [PR_STATE_NAME[pull.state]] : []}>
            {pull === undefined ? (
              <span className="info-none">還沒有</span>
            ) : (
              <>
                {repo ? (
                  <a className="chip" href={`https://github.com/${repo}/pull/${pull.number}`} target="_blank" rel="noreferrer noopener">
                    #{pull.number}
                  </a>
                ) : (
                  <Tag>#{pull.number}</Tag>
                )}
                <Tag>{PR_STATE_NAME[pull.state]}</Tag>
              </>
            )}
          </FactRow>
          {pull === undefined ? null : (
            <>
              <FactRow rowKey="ci" label="CI" helpKey="ci" openKey={helpOpen} onToggle={toggleHelp} current={[CI_NAME[pull.ci]]}>
                <Tag>{CI_NAME[pull.ci]}</Tag>
              </FactRow>
              <FactRow rowKey="sha" label="commit" openKey={helpOpen} onToggle={toggleHelp}>
                <span className="info-sha">{pull.head_sha.slice(0, 7)}</span>
              </FactRow>
            </>
          )}
        </dl>
        {pull === undefined ? null : <StuckRow task={task} pull={pull} cache={queueCache} />}
        <BlockedNote blockedBy={blockedBy} tasks={tasks} />
      </Block>
      <Block name="children" title="子任務">
        <ChildrenBody relation={relation} tasks={tasks} />
      </Block>
      <Block name="runs" title="執行紀錄">
        <RunRail task={task} stations={task.line?.stations ?? []} selectedStation={selectedStation} run={run} onShare={onShare} />
      </Block>
      <Block name="decisions" title="決定">
        {decisions.length === 0 ? (
          <MText className="info-muted">沒有決定</MText>
        ) : (
          <div className="decision-rows">
            {decisions.map((d) => (
              <DecisionRow key={decisionKey(task, d)} task={task} decision={d} onJump={onJump ?? noJump} />
            ))}
          </div>
        )}
      </Block>
      <Block name="labels" title="標籤經過">
        {labelEvents.length === 0 ? (
          <MText className="info-muted">沒有標籤紀錄</MText>
        ) : (
          <List>
            {labelEvents.map((e, i) => (
              <List.Item key={`${e.at}-${e.label}-${i}`}>
                <span className="info-muted info-nowrap">{formatTime(e.at)}</span>　{e.action === "labeled" ? "貼上" : "撕掉"} {e.label}
              </List.Item>
            ))}
          </List>
        )}
      </Block>
    </div>
  );
}
