import { Text as MText } from "@mantine/core";
import type { ReactNode } from "react";
import { isQueueChecking } from "../../shared/handling.ts";
import type { PullRequest, Task } from "../../shared/model.ts";
import { Merge, canMerge, mergeBlockers } from "../actions/Merge.tsx";
import { QueueCheckNote } from "../actions/QueueCheckNote.tsx";
import { Triage } from "../actions/Triage.tsx";
import { useReturnSubmit } from "../actions/useReturnSubmit.ts";
import { WontDoActions } from "../actions/WontDo.tsx";
import { verifyDocs, verifyScope } from "../article-annotate/gateDoc.ts";
import { approveBlock } from "../article-annotate/submit.ts";
import { useAnnotationSubmit } from "../article-annotate/useAnnotationSubmit.ts";
import { Sentence, type SpecState } from "../detail/Now.tsx";
import { sourceText } from "../detail/sourceText.ts";
import { Reviewed, ReviewedNote, needsReviewed } from "../decide/Reviewed.tsx";
import { useRowLock } from "../feedback/useRowLock.ts";
import { MergingLines } from "../merging/MergingLine.tsx";
import { NextBar } from "./NextBar.tsx";
import { ReturnBar } from "./ReturnBar.tsx";
import { useGateSettingsContext } from "../settings/GateSettingsContext.tsx";
import { SHOWCASE } from "../showcase/flag.ts";

const openPulls = (t: Task): PullRequest[] => t.pulls.filter((p) => p.state === "open");

const RETURN_HINT = "送出後回到實作站，工人照這段話改。";

// 退回去向算不出來時只剩主要按鈕，沒有退回。
// blocked：退回整個不能送（合併佇列還沒讀到）。note：按鈕列上方的一行，跟按鈕一起貼底。
// noReturn：沒有退回時畫在它原本位置的東西。
function WithReturn({
  task,
  primary,
  onDone,
  blocked = false,
  note = null,
  noReturn = null,
}: {
  task: Task;
  primary: ReactNode;
  onDone?: () => void;
  blocked?: boolean;
  note?: ReactNode;
  noReturn?: ReactNode;
}): ReactNode {
  const r = useReturnSubmit(task, onDone);
  // 合併或看過了送出中，同一排的「退回」鎖住
  const lock = useRowLock(`dock:${task.number}`);
  if (SHOWCASE) return null;
  if (r.target === null) {
    return (
      <div className="return-bar-primary-only">
        {note}
        {primary}
        {noReturn}
      </div>
    );
  }
  return (
    <ReturnBar
      primary={primary}
      scope={r.scope}
      docs={r.docs}
      hint={RETURN_HINT}
      returnLabel="已退回"
      returnState={r.state}
      version={r.version}
      locked={lock.locked}
      blocked={blocked}
      note={note}
      onSubmit={r.submit}
    />
  );
}

// 「一次只作用在 PR #N」：放在按鈕列上面一行，不放進貼底那排。全部都在合併佇列裡就沒有能按的，不畫。
function Scope({ pulls }: { pulls: PullRequest[] }): ReactNode {
  if (pulls.every((p) => p.queue != null)) return null;
  return (
    <>
      {pulls.map((p) => (
        <MText key={p.number} size="sm" className="decide-scope">{`一次只作用在 PR #${p.number}`}</MText>
      ))}
    </>
  );
}

// 驗證關卡的動作：合併與退回。退回送既有的 step-back 事件，去向是 fac-ready。
// 底部列與驗證站「決定」步驟共用。
export function VerifyGateActions({ task, onDone }: { task: Task; onDone?: () => void }): ReactNode {
  const pulls = openPulls(task);
  const done = onDone ? { onDone } : {};
  // 標註擋合併的那一行字放在按鈕列上面
  const ann = useAnnotationSubmit(verifyScope(task.number), verifyDocs(task));
  const annBlock = approveBlock(ann.count, "合併");
  if (pulls.length === 0) return <MText>沒有開著的 PR</MText>;
  const primary = pulls.map((p) =>
    p.evidence === null && p.queue == null ? (
      <MText key={p.number} className="dock-no-evidence">{`PR #${p.number}：沒有證據，不能合併`}</MText>
    ) : (
      <Merge key={p.number} task={task} pull={p} withNote={false} {...done} />
    ),
  );
  return (
    <>
      <Scope pulls={pulls} />
      {annBlock !== null && pulls.some((p) => p.queue == null && p.evidence !== null && canMerge(p) && mergeBlockers(task, p).length === 0) ?<p role="status" className="merge-annotated">{annBlock}</p> : null}
      <WithReturn
        task={task}
        primary={primary}
        blocked={isQueueChecking(task)}
        note={task.queue_check === undefined ? null : <QueueCheckNote check={task.queue_check} />}
        {...done}
      />
    </>
  );
}

// 審查關卡的動作：看過了與退回。
export function ReviewGateActions({ task, parent, onDone }: { task: Task; parent?: Task | null; onDone?: () => void }): ReactNode {
  const settings = useGateSettingsContext();
  const pulls = openPulls(task);
  const done = onDone ? { onDone } : {};
  if (pulls.length === 0) return <MText>沒有開著的 PR</MText>;
  return (
    <>
      <Scope pulls={pulls} />
      <ReviewedNote task={task} parent={parent ?? null} settings={settings} />
      <WithReturn
        task={task}
        primary={needsReviewed(task, settings, parent ?? null) ? <Reviewed task={task} parent={parent ?? null} settings={settings} withNote={false} {...done} /> : null}
        noReturn={<MergingLines task={task} />}
        {...done}
      />
    </>
  );
}

// 底部固定列。只在選中的站就是等你決定的那一站、而且是最新一輪時出現（呼叫的一側判）。
// 內容是現有的動作元件原樣搬，不新增任何會改 GitHub 狀態的按鈕。
// 只放決定的按鈕。很少用的動作在右欄 OtherActions。
export function ActionDock({
  task,
  parent,
  onDone,
}: {
  task: Task;
  // 子任務沿用主任務的模式，判「看過了」要不要出現時用。
  parent?: Task | null;
  // 規格站的核准在 SpecBar，這兩個不再用；留著讓呼叫的一側不用改。
  spec?: SpecState;
  onSpecDone?: () => void;
  onDone?: () => void;
}): ReactNode {
  const box = task.place?.box ?? null;
  const done = onDone ? { onDone } : {};
  const pulls = openPulls(task);
  // 規格站的核准與退回在 SpecBar（規格站只有一組）。沒有內容就不畫容器，免得多一條線。
  if (box === "規格關卡") return null;
  // 審查與驗證的按鈕列自己貼底、自己有線，不再包一層容器（包了就貼不住底）。
  // 看過了、合併與退回送的是既有的事件（reviewed、merge、step-back），不新增種類。
  // 決定一送出，按鈕列原地換成「下一筆」那一條（NextBar）。
  if (box === "審查關卡") {
    return (
      <NextBar task={task}>
        <ReviewGateActions task={task} parent={parent ?? null} {...done} />
      </NextBar>
    );
  }
  if (box === "驗證關卡") {
    return (
      <NextBar task={task}>
        <VerifyGateActions task={task} {...done} />
      </NextBar>
    );
  }
  let body: ReactNode;
  if (box === "待補充" || box === "待裁決") {
    const from = sourceText(task);
    body = (
      <>
        {from === null ? null : <MText className="stopped-from">{from === "待開工" ? from : `來源：${from}`}</MText>}
        <Triage task={task} part="decide" {...done} />
      </>
    );
  } else if (box === "不處理") {
    body = (
      <>
        <Sentence task={task} />
        <WontDoActions task={task} {...done} />
      </>
    );
  } else {
    body = <Sentence task={task} />;
  }
  // 不處理的理由可能很長：跟題目一樣往下長，貼底會蓋住內文。
  const flow = box === "待補充" || box === "待裁決" || box === "不處理";
  return (
    <NextBar task={task} flow={flow}>
      <div
        className="action-dock"
        data-block="action-dock"
        // 等決定的列跟著內容走，不貼底（題目很長時貼底會蓋住題目）
        {...(flow ? { "data-flow": "true" } : {})}
        role="region"
        aria-label="動作"
      >
        {body}
        {pulls.map((p) => (
          <MText key={p.number} size="sm" className="decide-scope">{`一次只作用在 PR #${p.number}`}</MText>
        ))}
      </div>
    </NextBar>
  );
}
