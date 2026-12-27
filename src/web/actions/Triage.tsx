import { NativeSelect } from "@mantine/core";
import { useMemo, useState, type ReactNode } from "react";
import { decisionTarget } from "../../shared/decision-target.ts";
import type { Task } from "../../shared/model.ts";
import { decisionQuestions, inlineQuestions, latestQuestion, parseDecision, parseQuestions } from "./decision.ts";
import { AnswerBar } from "./AnswerBar.tsx";
import { ArticleQuestion } from "./ArticleQuestion.tsx";
import { OWN, questionsBody, type Owns, type Picks } from "./ChoiceQuestions.tsx";
import { StationName } from "../icons/StationName.tsx";
import { SHOWCASE } from "../showcase/flag.ts";
import { useDraft } from "../task/DraftStore.tsx";
import { NextBar } from "../task/NextBar.tsx";
import { blankConsumed, parseWorkerText } from "../task/decide/WorkerText.ts";
import { Text } from "../Text.tsx";
import { AnnotatableText } from "../article-annotate/AnnotatableText.tsx";
import { useAnnotationSubmit } from "../article-annotate/useAnnotationSubmit.ts";
import { TriageButtons } from "../task/stations/TriageButtons.tsx";
import { ActionButton } from "../feedback/ActionButton.tsx";
import { useRefreshTask } from "../feedback/RefreshTask.tsx";
import { useSend } from "./common.tsx";
import { signatureOf } from "./sentDecision.ts";

// 選項表。server 端也照這三張表擋。
export const RETRIAGE_OPTIONS = ["fac-ready", "fac-needs-spec", "fac-needs-info", "fac-needs-decision", "fac-wont-do"] as const;
export const DECISION_OPTIONS = ["fac-triage", "fac-wont-do"] as const;
export const KIND_OPTIONS = ["fac-kind-bug", "fac-kind-feature", "fac-kind-copy", "fac-kind-chore"] as const;

// 分辨站問的問題：分辨站最新一則分類為提問的留言。
export function triageQuestion(task: Task): string | null {
  const station = task.line.stations.find((s) => s.station === "分辨");
  return latestQuestion(station?.comments ?? [])?.body ?? null;
}

function Retriage({ task, onDone }: { task: Task; onDone: (() => void) | undefined }): ReactNode {
  const { stateOf, send } = useSend(onDone, {
    task: task.number,
    actionKey: `${task.number}:retriage`,
    label: "改判狀態",
    doneLabel: "已改判狀態",
    group: `dock:${task.number}`,
  });
  const current = task.status_labels[0] ?? "";
  const options = RETRIAGE_OPTIONS.filter((o) => o !== current);
  const [to, setTo] = useState<string>(options[0] ?? "");
  return (
    <div className="retriage">
      <NativeSelect label="改判狀態" data={[...options]} value={to} onChange={(e) => setTo(e.currentTarget.value)} />
      <ActionButton
        label="改判狀態"
        doneLabel="已改判狀態"
        actionKey={`${task.number}:retriage`}
        state={stateOf()}
        disabled={to === ""}
        onClick={() => void send(`/api/tasks/${task.number}/status`, { to, seen: task.status_labels })}
      />
    </div>
  );
}

function ChangeKind({ task, onDone }: { task: Task; onDone: (() => void) | undefined }): ReactNode {
  const { stateOf, send } = useSend(onDone, {
    task: task.number,
    actionKey: `${task.number}:kind`,
    label: "改判類型",
    doneLabel: "已改判類型",
    group: `dock:${task.number}`,
  });
  const options = KIND_OPTIONS.filter((o) => !task.kind_labels.includes(o));
  const [to, setTo] = useState<string>(options[0] ?? "");
  return (
    <div className="change-kind">
      <NativeSelect label="改判類型" data={[...options]} value={to} onChange={(e) => setTo(e.currentTarget.value)} />
      <ActionButton
        label="改判類型"
        doneLabel="已改判類型"
        actionKey={`${task.number}:kind`}
        state={stateOf()}
        disabled={to === "" || task.kind_labels.length > 1}
        onClick={() => void send(`/api/tasks/${task.number}/kind`, { to, seen: task.kind_labels })}
      />
    </div>
  );
}

// wrap：按鈕列自己包一條「下一筆」，決定一送出只換掉按鈕列，問題照樣看得到。
// 底部固定列（ActionDock）整個包在外面，不傳，免得出兩條。flow：按鈕列不貼底、跟在題目後面。
function Buttons({ task, wrap, flow, children }: { task: Task; wrap: boolean; flow: boolean; children: ReactNode }): ReactNode {
  if (!wrap) return children;
  return (
    <NextBar task={task} flow={flow}>
      {children}
    </NextBar>
  );
}

// bare：中欄自己有「問題」大標，這裡不再放小標。
function Answer({ task, onDone, bare, nextBar }: { task: Task; onDone: (() => void) | undefined; bare: boolean; nextBar: boolean }): ReactNode {
  const [text, setText] = useDraft("triage-answer");
  const scope = { task: task.number, station: "分辨" };
  const ann = useAnnotationSubmit(scope, ["triage"]);
  const refresh = useRefreshTask();
  const { stateOf, send } = useSend(
    () => {
      ann.clear();
      return (onDone ?? (() => refresh(task.number)))();
    },
    {
      task: task.number,
      actionKey: `${task.number}:answer`,
      label: "送出回答",
      doneLabel: "已送出回答",
      group: `dock:${task.number}`,
      decision: true,
      seenAt: signatureOf(task),
    },
  );
  const question = triageQuestion(task);
  const questions = useMemo(() => (question === null ? [] : inlineQuestions(parseQuestions(question))), [question]);
  const [picks, setPicks] = useState<Picks>({});
  const [owns, setOwns] = useState<Owns>({});
  const choosing = questions.some((q) => q.options.length > 0);
  const body = choosing ? questionsBody(questions, picks, owns, text) : text;
  // 沒有標註時 sent 就是原本的字，一個字不動
  const sent = ann.build(choosing ? body : text);
  const st = ann.state(sent);
  const submit = {
    label: st.label ?? "送出回答",
    disabled: body.trim() === "" || st.disabled,
    state: stateOf(),
    doneLabel: "已送出回答",
    actionKey: `${task.number}:answer`,
    onClick: () => void send(`/api/tasks/${task.number}/answer`, { body: sent, seen: task.status_labels }),
  };
  return (
    <div className="answer">
      {bare ? null : (
        <h4>
          <StationName box="分辨">站的提問</StationName>
        </h4>
      )}
      {question === null ? (
        <p>
          找不到<StationName box="分辨">站的提問</StationName>
        </p>
      ) : choosing ? (
        <ArticleQuestion
          markdown={question}
          questions={questions}
          picks={picks}
          owns={owns}
          onPicks={setPicks}
          onOwns={setOwns}
          annotate={{ scope, mobile: false }}
        />
      ) : (
        <AnnotatableText doc="triage" markdown={question} scope={scope} mobile={false} />
      )}
      <Buttons task={task} wrap={nextBar} flow={false}>
        <AnswerBar
          hasOptions={choosing}
          note={text}
          onNote={setText}
          submit={submit}
          actions={<TriageButtons task={task} scene="asking" submit={{ key: "submit", primary: true, ...submit }} onDone={onDone} />}
          hints={
            <>
              {choosing && body === "" ? <span className="decide-hint">每一題都要選一個</span> : null}
              {st.hint ? <span className="decide-hint">{st.hint}</span> : null}
            </>
          }
        />
      </Buttons>
    </div>
  );
}

// 留言本文的三種形狀：選項（加補充）、自己寫、認不出選項只寫輸入框。
export function decisionBody(hasOptions: boolean, choice: string | null, text: string | null, extra: string): string {
  const note = extra.trim();
  if (!hasOptions || choice === OWN) return note;
  if (choice === null || text === null) return "";
  return note === "" ? `選 ${choice}：${text}` : `選 ${choice}：${text}\n\n${note}`;
}

// page：待裁決任務頁的新排版。標題、副標、「工人說」由頁面畫，這裡把那幾行從題目文字拿掉（行數不變，選項位置不動）；
// 工人的字認不出時，全文由頁面畫在上面，這裡不再收進「執行紀錄」。回答與按鈕跟在題目後面。
function DecideAnswer({
  task,
  onDone,
  bare,
  page = false,
  nextBar,
}: {
  task: Task;
  onDone: (() => void) | undefined;
  bare: boolean;
  page?: boolean;
  nextBar: boolean;
}): ReactNode {
  const scope = { task: task.number, station: "待裁決" };
  const ann = useAnnotationSubmit(scope, ["triage"]);
  const refresh = useRefreshTask();
  const { stateOf, send } = useSend(
    () => {
      ann.clear();
      return (onDone ?? (() => refresh(task.number)))();
    },
    {
      task: task.number,
      actionKey: `${task.number}:answer`,
      label: "送出回答",
      doneLabel: "已送出回答",
      group: `dock:${task.number}`,
      decision: true,
      seenAt: signatureOf(task),
    },
  );
  const parsed = useMemo(() => parseDecision(task), [task]);
  const [choice, setChoice] = useState<string | null>(null);
  const [extra, setExtra] = useDraft("decide-extra");
  const [owns, setOwns] = useState<Owns>({});
  const questions = useMemo(() => decisionQuestions(parsed), [parsed]);
  const hasOptions = questions.length > 0;
  const picks: Picks = choice === null ? {} : { 0: choice };
  const picked = parsed.options.find((o) => o.id === choice) ?? null;
  // 選了自己寫，自己寫的字取代補充說明的位置。
  const body = decisionBody(hasOptions, choice, picked?.text ?? null, choice === OWN ? (owns[0] ?? "") : extra);
  const needChoice = hasOptions && choice === null;
  const worker = useMemo(() => (page && parsed.source !== null ? parseWorkerText(parsed.source.body) : null), [page, parsed]);
  const asked = parsed.question ?? parsed.source?.body ?? null;
  const shown = asked !== null && worker !== null ? blankConsumed(asked, worker.consumed) : asked;
  const target = decisionTarget(task.line.previous_state ?? null);
  const sent = body === "" ? body : ann.build(body);
  const st = ann.state(sent);
  const submit = {
    label: st.label ?? "送出回答",
    disabled: needChoice || body === "" || st.disabled,
    state: stateOf(),
    doneLabel: "已送出回答",
    actionKey: `${task.number}:answer`,
    onClick: () => void send(`/api/tasks/${task.number}/answer`, { body: sent, seen: task.status_labels }),
  };
  return (
    <div className="decide-answer">
      {bare ? null : <h5>工人問的題目</h5>}
      {shown === null ? (
        <p>找不到題目</p>
      ) : hasOptions ? (
        <ArticleQuestion
          markdown={shown}
          questions={questions}
          picks={picks}
          owns={owns}
          onPicks={(next) => setChoice(next[0] ?? null)}
          onOwns={setOwns}
          annotate={{ scope, mobile: false }}
        />
      ) : (
        <AnnotatableText doc="triage" markdown={shown} scope={scope} mobile={false} />
      )}
      {parsed.question !== null && parsed.rest !== "" && !(page && worker === null) ? (
        <details className="decide-rest">
          <summary>執行紀錄</summary>
          <Text>{parsed.rest}</Text>
        </details>
      ) : null}
      <Buttons task={task} wrap={nextBar} flow={page}>
        <AnswerBar
          hasOptions={hasOptions}
          note={extra}
          onNote={setExtra}
          submit={submit}
          actions={<TriageButtons task={task} scene="deciding" submit={{ key: "submit", primary: true, ...submit }} onDone={onDone} />}
          hints={
            <>
              {needChoice ? <span className="decide-hint">要選一個</span> : null}
              {st.hint ? <span className="decide-hint">{st.hint}</span> : null}
              <p className="decide-target">送出後會換成 {target}</p>
            </>
          }
        />
      </Buttons>
    </div>
  );
}

// 先放著：開始、判定不做。其他待裁決：題目、回答框，下面是送出回答、送回分辨、判定不做三顆並排。
function Decide({ task, onDone, section, page, nextBar }: { task: Task; onDone: (() => void) | undefined; section: "all" | "answer"; page: boolean; nextBar: boolean }): ReactNode {
  const parked = useMemo(() => parseDecision(task).parked, [task]);
  return (
    <div className="decide">
      {section === "all" ? <h4>待決定</h4> : null}
      {parked ? (
        <Buttons task={task} wrap={nextBar} flow>
          <TriageButtons task={task} scene="parked" onDone={onDone} />
        </Buttons>
      ) : (
        <DecideAnswer task={task} onDone={onDone} bare={section === "answer"} page={page} nextBar={nextBar} />
      )}
    </div>
  );
}

// 分辨站的面板有沒有東西可畫。不是的時候 Triage 回傳空。
export function triageAvailable(task: Task): boolean {
  return !(SHOWCASE || task.state !== "open" || task.line.anomaly || task.status_labels.length !== 1);
}

// 分辨站的面板：回答、決定、改判。只有開著的任務有。
// part：decide 只畫回答與待決定；other 只畫改判狀態與改判類型；不帶就是兩個都畫。
// answer 跟 decide 一樣，只是待決定不畫「待決定」小標。分辨站中欄用它。
// nextBar：任務頁中欄直接畫回答區的地方才傳，按鈕列原地換成「下一筆」那一條。
export function Triage({
  task,
  onDone,
  part,
  page = false,
  nextBar = false,
}: {
  task: Task;
  onDone?: () => void;
  part?: "decide" | "other" | "answer";
  page?: boolean;
  nextBar?: boolean;
}): ReactNode {
  if (!triageAvailable(task)) return null;
  const current = task.status_labels[0];
  const showDecide = part !== "other";
  const showOther = part === undefined || part === "other";
  const section = part === "answer" ? "answer" : "all";
  return (
    <div className="triage">
      {showDecide && current === "fac-needs-info" ? <Answer task={task} onDone={onDone} bare={part === "answer"} nextBar={nextBar} /> : null}
      {showDecide && current === "fac-needs-decision" ? <Decide task={task} onDone={onDone} section={section} page={page} nextBar={nextBar} /> : null}
      {showOther && current !== "fac-needs-decision" ? <Retriage task={task} onDone={onDone} /> : null}
      {showOther ? <ChangeKind task={task} onDone={onDone} /> : null}
    </div>
  );
}
