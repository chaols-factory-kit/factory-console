import { UnstyledButton } from "@mantine/core";
import type { ReactNode } from "react";
import { taskHandling } from "../../shared/handling.ts";
import type { Task } from "../../shared/model.ts";
import { stoppedKind } from "../../shared/stoppedKind.ts";
import { stoppedKindName } from "../../shared/stoppedText.ts";
import type { StationKey } from "../../shared/task-stations.ts";
import { staleNote } from "../detail/CacheNote.tsx";
import type { RelationsState, RelationView } from "../relations/useRelations.ts";
import { KindTag } from "../task/tags/KindTag.tsx";
import { SeverityTag } from "../task/tags/SeverityTag.tsx";
import { kindTag } from "../task/tags/tagTable.ts";
import { SHOWCASE } from "../showcase/flag.ts";
import { HANDLING_NAME, shownHandling } from "../state/AutoMark.tsx";
import { useHandlingCtx } from "../state/useHandlingCtx.ts";
import { AdviceLine } from "../task/AdviceLine.tsx";
import { CrumbTitle } from "../task/CrumbTitle.tsx";
import { Moved } from "../task/Moved.tsx";
import { useGateMode } from "../task/gate-mode/useGateMode.tsx";
import { CI_NAME, PR_STATE_NAME, shownPull } from "../task/pullFacts.ts";
import { kindText, resolve, useSpecRefs, type SpecRef } from "./MobileHome.tsx";
import { MobileStuckNote } from "./MobileStuckNote.tsx";

const mobileHref = (n: number): string => `#/m/task/${n}`;

// 手機任務頁頂端（specs/mobile-task-page-subtract 的 A）。不送任何東西：狀態那一行按了只換展開哪一站，
// 「決定模式」按了只展開看的視窗。
// 標題是別人寫的字，一律當文字節點放。

function KindRow({ task }: { task: Task }): ReactNode {
  const kinds = task.kind_labels.flatMap((l) => kindTag(l) ?? []);
  if (kinds.length === 0) return <>還沒分類</>;
  return (
    <>
      {kinds.map((k) => (
        <KindTag key={k.key} tag={k} />
      ))}
    </>
  );
}

// PR、CI、commit 三列，內容跟電腦右欄一樣（specs/pr-row/design.md 第 6 節 B2）。沒有 PR 只有 PR 那一列。
function PullRows({ task, repo }: { task: Task; repo: string }): ReactNode {
  const pull = shownPull(task);
  if (pull === undefined) {
    return (
      <>
        <dt data-row="pr">PR</dt>
        <dd data-row="pr">還沒有 PR</dd>
      </>
    );
  }
  const number = `#${pull.number}`;
  const sha = pull.head_sha.slice(0, 7);
  return (
    <>
      <dt data-row="pr">PR</dt>
      <dd data-row="pr">
        {repo === "" ? (
          <span>{number}</span>
        ) : (
          <a className="m-task-pr-link text-link" href={`https://github.com/${repo}/pull/${pull.number}`} target="_blank" rel="noreferrer noopener">
            {number}
          </a>
        )}
        <span className="chip">{PR_STATE_NAME[pull.state]}</span>
      </dd>
      <dt data-row="ci">CI</dt>
      <dd data-row="ci">
        <span className="chip">{CI_NAME[pull.ci]}</span>
      </dd>
      <dt data-row="sha">commit</dt>
      <dd data-row="sha">
        {repo === "" ? (
          <span className="info-sha">{sha}</span>
        ) : (
          <a className="m-task-sha-link info-sha text-link" href={`https://github.com/${repo}/commit/${pull.head_sha}`} target="_blank" rel="noreferrer noopener">
            {sha}
          </a>
        )}
      </dd>
    </>
  );
}

function BlockedByRow({ relation }: { relation: RelationView | undefined }): ReactNode {
  if (relation === undefined || relation.status === "loading") return <>讀取中</>;
  if (relation.status !== "ok") return <>讀不到：{relation.reason ?? "沒有原因文字"}</>;
  const numbers = [...relation.blocked_by, ...relation.blocked_by_unlisted];
  if (numbers.length === 0) return <>沒有</>;
  return (
    <>
      {numbers.map((n) => (
        <a key={n} className="m-task-ref" data-part="blocked-by" href={`#/m/task/${n}`}>
          #{n}
        </a>
      ))}
    </>
  );
}

function FetchedSpecs({ children }: { children: (s: SpecRef[]) => ReactNode }): ReactNode {
  return children(useSpecRefs());
}

// 審查與驗證關卡靠狀態標籤，line.waiting 可以是空的，所以不看它。
function GoDecide({ task, specs }: { task: Task; specs: SpecRef[] }): ReactNode {
  if (task.state === "closed") return null;
  const go = resolve(task, specs);
  if (go.kind === "other") return null;
  return (
    <a className="m-task-go" data-part="go-decide" href={go.href}>
      <span className="m-task-go-main">去決定</span>
      <span className="m-task-go-sub">{kindText(go)}</span>
    </a>
  );
}

export function MobileTaskHead({
  task,
  tasks,
  relation,
  relations,
  repo,
  now,
  status,
  onStatus,
  moved,
  specs,
}: {
  task: Task;
  // 規格清單：「去決定」的連結用，跟首頁卡片同一個 resolve。
  specs: SpecRef[];
  tasks: Task[];
  relation: RelationView | undefined;
  relations: RelationsState;
  repo: string;
  now: string;
  // 狀態那一行的字。
  status: string;
  onStatus: () => void;
  // 剛移走：現在的站換了而廠主沒在看它。
  moved: StationKey | null;
}): ReactNode {
  const ctx = useHandlingCtx(tasks, relations);
  const handling = shownHandling(task, taskHandling(task, ctx));
  // 停下來的原因與卡住的提示，判法都跟電腦右欄同一套。
  const stopped = stoppedKind(task);
  const pull = shownPull(task);
  // 規格關卡要對規格清單；頁面沒給清單（手機分支進頁不讀）就在這一格掛上時才讀一次。
  const needsSpecs = specs.length === 0 && task.line.waiting_items.some((i) => i.kind === "spec-gate");
  const gateMode = useGateMode({ task, tasks, relation, relations, layout: "inline" });
  return (
    <header className="m-task-head" data-part="task-head" aria-label="頂端">
      <h2 className="m-task-title">
        <CrumbTitle
          number={task.number}
          title={task.title}
          hrefOf={mobileHref}
          github={repo === "" ? undefined : { href: `https://github.com/${repo}/issues/${task.number}` }}
        />
      </h2>
      <div className="m-task-head-line">
        <UnstyledButton type="button" className="m-task-status" data-part="status" onClick={onStatus}>
          {status}
        </UnstyledButton>
      </div>
      {/* 審查站的內容排在整串站的下面，第一屏看不到，所以建議那一行放在這裡。 */}
      <AdviceLine task={task} />
      {needsSpecs ? (
        <FetchedSpecs>{(s) => <GoDecide task={task} specs={s} />}</FetchedSpecs>
      ) : (
        <GoDecide task={task} specs={specs} />
      )}
      {SHOWCASE || !task.cached_at ? null : (
        // 電腦版同一句同一個條件。平常不寫。
        <p className="m-task-cache" role="status">
          {staleNote(task.cached_at, now)}
        </p>
      )}
      {moved === null ? null : <Moved number={task.number} to={moved} />}
      <dl className="m-task-facts">
        <dt>等級</dt>
        <dd>
          <SeverityTag severity={task.severity} />
        </dd>
        <dt>類型</dt>
        <dd>
          <KindRow task={task} />
        </dd>
        <dt data-row="who">誰處理</dt>
        <dd data-row="who">
          <span className="chip">{HANDLING_NAME[handling]}</span>
          {stopped === null ? null : <span className="chip">{stoppedKindName(stopped)}</span>}
        </dd>
        <dt data-row="gate-mode">決定模式</dt>
        <dd data-row="gate-mode" data-gate-mode>
          {gateMode.value}
        </dd>
        <PullRows task={task} repo={repo} />
        <dt>被擋住</dt>
        <dd>
          <BlockedByRow relation={relation} />
        </dd>
      </dl>
      {gateMode.panel}
      {pull === undefined ? null : <MobileStuckNote task={task} pull={pull} />}
    </header>
  );
}
