import { Button } from "@mantine/core";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { Comment, Task } from "../../shared/model.ts";
import { stationStates, type StationKey } from "../../shared/task-stations.ts";
import { useFullTask } from "../detail/useFullTask.ts";
import { LoadingScreen } from "../load/LoadingScreen.tsx";
import { TASK_LOAD_KEYS } from "../load/pageNeeds.ts";
import type { LoadState } from "../load/useLoad.ts";
import { RelationsBar } from "../relations/RelationsBar.tsx";
import { relationOf, type RelationsState, type RelationView } from "../relations/useRelations.ts";
import { Skel } from "../skeleton/Skel.tsx";
import { stationOfStep } from "../task/stepHref.ts";
import { taskSteps, type StepKey } from "../task/steps.ts";
import { statusLine } from "../task/ThreeColHead.tsx";
import { formatTime } from "../time.ts";
import type { SpecRef } from "./MobileHome.tsx";
import { MobilePageSkel } from "./MobilePageSkel.tsx";
import { MobileTaskHead } from "./MobileTaskHead.tsx";

// 手機任務頁（specs/mobile-task-page）。只讀：沒有任何會送出的東西，唯一的 button 是失敗時的重試。
// 內文與留言是別人寫的字，一律當文字節點放，不當 Markdown 或 HTML。

export interface MobileTaskProps {
  // null：還沒讀完。
  tasks: Task[] | null;
  number: number | null;
  raw: string;
  // 讀取失敗的原因。沒有失敗是 null。
  failure: string | null;
  relations: RelationsState;
  // 這一筆的關聯，供步驟找子任務與主任務。
  relation: RelationView | undefined;
  repo: string;
  // 規格清單：步驟列的規格那一站用（B）。
  specs: SpecRef[];
  // 畫面上的現在，由 App 的時鐘傳進來。
  now: string;
  onRetry: () => void;
  // 直接開網址、單筆還沒讀完（或失敗、找不到）：整頁換成這一份。其餘時候不給。
  direct?: { phase: "loading" | "failed" | "not-found"; load: LoadState | null; reason: string | null; retry: () => void };
}

// 各站的留言攤平，由舊到新。同一時間的保持原順序。
export function sortedComments(task: Task): Comment[] {
  const all = task.line.stations.flatMap((s) => s.comments);
  return all
    .map((c, i) => ({ c, i, t: Date.parse(c.at) }))
    .sort((a, b) => (Number.isNaN(a.t) || Number.isNaN(b.t) ? a.i - b.i : a.t - b.t || a.i - b.i))
    .map((x) => x.c);
}

function Back({ to }: { to: "line" | "done" }): ReactNode {
  return (
    <a className="m-back" href={to === "line" ? "#/m/line" : "#/m/done"}>
      {to === "line" ? "‹ 產線" : "‹ 已完成"}
    </a>
  );
}

// 一個區塊裡的內容還沒到：幾條膠囊。
function SectionSkel(): ReactNode {
  return (
    <div role="status" aria-label="讀取中">
      <Skel shape="pill" w="100%" h="1em" />
      <Skel shape="pill" w="70%" h="1em" />
    </div>
  );
}

function Notice({ children }: { children: ReactNode }): ReactNode {
  return (
    <div className="m-task">
      <Back to="line" />
      {children}
    </div>
  );
}

function TaskRef({ n, tasks }: { n: number; tasks: Task[] }): ReactNode {
  const t = tasks.find((x) => x.number === n);
  if (t === undefined) return <span className="m-task-ref">#{n}</span>;
  return (
    <a className="m-task-ref" href={`#/m/task/${n}`}>
      #{n} {t.title}
    </a>
  );
}

function RelationGroup({ title, numbers, tasks }: { title: string; numbers: number[]; tasks: Task[] }): ReactNode {
  if (numbers.length === 0) return null;
  return (
    <div className="m-task-rel">
      <h4>{title}</h4>
      <div role="list">
        {numbers.map((n) => (
          <div role="listitem" key={n}>
            <TaskRef n={n} tasks={tasks} />
          </div>
        ))}
      </div>
    </div>
  );
}

function RelationsBody({ task, tasks, relations }: { task: Task; tasks: Task[]; relations: RelationsState }): ReactNode {
  const r = relationOf(relations, task.number);
  if (r.status === "loading") return <SectionSkel />;
  if (r.status !== "ok") return <p role="alert">讀不到：{r.reason ?? "沒有原因文字"}</p>;
  const blockedBy = [...r.blocked_by, ...r.blocked_by_unlisted];
  const empty = r.parent === null && r.children.length === 0 && blockedBy.length === 0 && r.blocks.length === 0;
  if (empty) return <p>沒有關聯</p>;
  return (
    <>
      <RelationGroup title="父任務" numbers={r.parent === null ? [] : [r.parent]} tasks={tasks} />
      <RelationGroup title="子任務" numbers={r.children} tasks={tasks} />
      <RelationGroup title="被擋住" numbers={blockedBy} tasks={tasks} />
      <RelationGroup title="擋住別人" numbers={r.blocks} tasks={tasks} />
    </>
  );
}

function TaskBody({
  task,
  tasks,
  relations,
  relation,
  repo,
  now,
}: {
  task: Task;
  tasks: Task[];
  relations: RelationsState;
  relation: RelationView | undefined;
  repo: string;
  now: string;
}): ReactNode {
  // 已關任務在清單裡是精簡版，進頁讀一次完整版。開著的不讀，也不發請求。
  const full = useFullTask(task);
  const shown = full.task ?? task;
  // 狀態那一行與剛移走提醒用的步驟：規格四步用不到，不讀規格。
  const parentNumber = relation !== undefined && relation.status === "ok" ? relation.parent : null;
  const parent = parentNumber === null ? null : (tasks.find((t) => t.number === parentNumber) ?? null);
  const childNumbers = relation !== undefined && relation.status === "ok" ? relation.children : null;
  const kids = useMemo(() => (childNumbers ?? []).flatMap((n) => tasks.find((t) => t.number === n) ?? []), [childNumbers, tasks]);
  const states = useMemo(() => stationStates(task, parent, kids), [task, parent, kids]);
  const current: StationKey = states.stations.find((s) => s.status === "waiting")?.key ?? states.current;
  const steps = useMemo(() => taskSteps(task, parent, kids, null, now), [task, parent, kids, now]);
  // 展開哪一步。這一塊只有狀態那一行會設它；步驟列由 B 接。
  const [expanded, setExpanded] = useState<StepKey | null>(null);
  const expandedStation = expanded === null ? null : stationOfStep(expanded);
  // 輪詢帶來新的「現在的站」，而廠主不在看它：不跳，只出提醒。跟電腦版一樣。
  const [seen, setSeen] = useState<StationKey>(current);
  useEffect(() => {
    if (expandedStation === current && seen !== current) setSeen(current);
  }, [expandedStation, current, seen]);
  const moved = seen !== current && expandedStation !== current ? current : null;
  const comments = useMemo(() => sortedComments(shown), [shown]);
  const fullPending = full.state === "loading";
  const fullFailed = full.state === "failed";
  const wait = fullPending ? <SectionSkel /> : null;
  const failed = fullFailed ? (
    <>
      <p role="alert">讀不到：{full.reason ?? "沒有原因文字"}</p>
      <Button type="button" className="m-task-retry" onClick={full.retry}>
        重試
      </Button>
    </>
  ) : null;
  const back = <Back to={task.state === "closed" ? "done" : "line"} />;
  // 讀取中：Back 之下整塊換成一個讀取畫面，不是每一節各一個。
  if (fullPending && full.load !== null) {
    return (
      <div className="m-task">
        {back}
        <LoadingScreen state={full.load} only={TASK_LOAD_KEYS} />
      </div>
    );
  }
  if (full.state === "not-found") {
    return (
      <div className="m-task">
        {back}
        <p>找不到 #{task.number}</p>
      </div>
    );
  }
  return (
    <div className="m-task">
      {back}
      <MobileTaskHead
        task={task}
        tasks={tasks}
        relation={relation}
        relations={relations}
        repo={repo}
        now={now}
        status={statusLine(task, steps, current)}
        onStatus={() => setExpanded(current)}
        moved={moved}
      />
      <details className="m-task-sec" data-section="body">
        <summary>內文</summary>
        {wait ?? failed ?? (shown.body.trim() === "" ? <p>沒有內文</p> : <p className="m-task-text">{shown.body}</p>)}
      </details>
      <details className="m-task-sec" data-section="relations">
        <summary>關聯</summary>
        <RelationsBody task={task} tasks={tasks} relations={relations} />
      </details>
      <details className="m-task-sec" data-section="comments">
        <summary>留言</summary>
        {wait ??
          failed ??
          (comments.length === 0 ? (
            <p>沒有留言</p>
          ) : (
            <div className="m-task-comments" role="list">
              {comments.map((c, i) => (
                <div role="listitem" key={`${c.at}-${i}`}>
                  <div className="m-task-comment-head">
                    {formatTime(c.at)} · {c.station ?? "沒有歸站"}
                  </div>
                  <p className="m-task-text">{c.body}</p>
                </div>
              ))}
            </div>
          ))}
      </details>
    </div>
  );
}

export function MobileTask({ tasks, number, raw, failure, relations, relation, repo, now, onRetry, direct }: MobileTaskProps): ReactNode {
  if (direct !== undefined) {
    if (direct.phase === "not-found") return <Notice><p>找不到 #{number ?? raw}</p></Notice>;
    if (direct.phase === "failed") {
      return (
        <Notice>
          <p role="alert">讀取失敗：{direct.reason ?? "沒有原因文字"}</p>
          <Button type="button" className="m-task-retry" onClick={direct.retry}>
            重試
          </Button>
        </Notice>
      );
    }
    return <Notice>{direct.load === null ? <MobilePageSkel /> : <LoadingScreen state={direct.load} only={TASK_LOAD_KEYS} />}</Notice>;
  }
  if (failure !== null) {
    return (
      <Notice>
        <p role="alert">讀取失敗：{failure}</p>
        <Button type="button" className="m-task-retry" onClick={onRetry}>
          重試
        </Button>
      </Notice>
    );
  }
  if (tasks === null) {
    return (
      <Notice>
        <MobilePageSkel />
      </Notice>
    );
  }
  if (number === null) return <Notice><p>找不到 #{raw}</p></Notice>;
  const task = tasks.find((t) => t.number === number);
  if (task === undefined) return <Notice><p>找不到 #{number}</p></Notice>;
  return (
    <>
      <div className="m-banners">
        <RelationsBar />
      </div>
      <TaskBody key={task.number} task={task} tasks={tasks} relations={relations} relation={relation} repo={repo} now={now} />
    </>
  );
}
