import { Button, NativeSelect } from "@mantine/core";
import { useMemo, useRef, useState, type ReactNode } from "react";
import { taskHandling } from "../../shared/handling.ts";
import type { Task } from "../../shared/model.ts";
import { RETRIAGE_LABELS } from "../../shared/triage-labels.ts";
import { AnswerBar } from "../actions/AnswerBar.tsx";
import { ArticleQuestion } from "../actions/ArticleQuestion.tsx";
import { OWN, questionsBody, type Owns, type Picks } from "../actions/ChoiceQuestions.tsx";
import { decisionQuestions, inlineQuestions, latestQuestion, parseDecision, parseQuestions } from "../actions/decision.ts";
import { DECISION_OPTIONS, decisionBody } from "../actions/Triage.tsx";
import { Text } from "../Text.tsx";
import { AnnotatableText } from "../article-annotate/AnnotatableText.tsx";
import { useAnnotationSubmit } from "../article-annotate/useAnnotationSubmit.ts";
import { ArticlePullSource } from "../article-lightbox/pullSource.tsx";
import { useSend } from "../actions/common.tsx";
import { signatureOf, useGiveUp, type Succeeded } from "../actions/sentDecision.ts";
import { useDecisionQueue } from "../task/DecisionQueueContext.tsx";
import { NextBar } from "../task/NextBar.tsx";
import { ActionButton, type ActionButtonState } from "../feedback/ActionButton.tsx";
import { useRefreshTask } from "../feedback/RefreshTask.tsx";
import { HelpButton } from "../help/HelpButton.tsx";
import { StationName } from "../icons/StationName.tsx";
import { SHOWCASE } from "../showcase/flag.ts";
import { OfParent, useSubtask } from "../relations/SubtaskContext.tsx";
import { formatTime } from "../time.ts";
import { MobileBanners, type MobileBannersProps } from "./MobileBanners.tsx";
import { MobileTocScope } from "./MobileTocScope.tsx";

// 手機回答畫面。送出走電腦版同一條 /answer 與 /status，不新增路由。
// 任務內文與提問是別人寫的，一律當文字節點放。
export function lastQuestion(task: Task): { body: string; at: string } | null {
  const station = task.line.stations.find((s) => s.station === "分辨");
  const last = latestQuestion(station?.comments ?? []);
  return last ? { body: last.body, at: last.at } : null;
}

// 每個畫面最上面一行的返回連結。
const BACK = (
  <a className="m-back" href="#/m">
    ‹ 待決定
  </a>
);

function AnswerHeading({ task }: { task: Task }): ReactNode {
  const view = useSubtask(task);
  return (
    <h2>
      #{task.number}
      {view.of === null ? null : (
        <>
          {" "}
          <OfParent of={view.of} link={false} />
        </>
      )}
      {"　"}
      {view.shown}
    </h2>
  );
}

interface MobileAnswerProps {
  task: Task | null;
  failure: string | null;
  number: number | null;
  banners?: MobileBannersProps;
}

// key：從這一頁按「決定下一筆」到另一筆的回答頁，上一筆的字與成功狀態不帶過去。
export function MobileAnswer(props: MobileAnswerProps): ReactNode {
  return <AnswerPage key={props.number ?? "none"} {...props} />;
}

function AnswerPage({ task, failure, number, banners }: MobileAnswerProps): ReactNode {
  const [text, setText] = useState("");
  // 按下去那一刻的按鈕列是不是跟在題目後面（先放著的那一筆沒有貼底的回答列）。
  const [flowAtPress, setFlowAtPress] = useState(false);
  const [hint, setHint] = useState(false);
  const [picks, setPicks] = useState<Picks>({});
  const [owns, setOwns] = useState<Owns>({});
  const current = task?.status_labels[0] ?? "";
  const options = RETRIAGE_LABELS.filter((l) => l !== current);
  const [to, setTo] = useState<string>("");
  const { queue, ctx } = useDecisionQueue();
  const chosen = options.includes(to) ? to : (options[0] ?? "");
  const askBody = useMemo(() => (task === null ? null : (lastQuestion(task)?.body ?? null)), [task]);
  const questions = useMemo(() => (askBody === null ? [] : inlineQuestions(parseQuestions(askBody))), [askBody]);
  const decision = useMemo(() => (task === null ? null : parseDecision(task)), [task]);
  const decided = useMemo(() => (decision === null ? [] : decisionQuestions(decision)), [decision]);
  const scope = { task: task?.number ?? 0, station: task?.status_labels[0] === "fac-needs-decision" ? "待裁決" : "分辨" };
  const ann = useAnnotationSubmit(scope, ["triage"]);
  const refresh = useRefreshTask();
  const taskNumber = task?.number ?? null;
  const running = useRef<{ key: string; answered: boolean } | null>(null);
  // 成功之後按鈕先不打開：讀到新資料的停到離開這一頁，沒有新資料的超過上限放開。key 是成功那一顆的 actionKey。
  const [succeeded, setSucceeded] = useState<(Succeeded & { key: string }) | null>(null);
  useGiveUp(succeeded === null ? [] : [succeeded], signatureOf(task), () => setSucceeded(null));
  const { stateOf: hookState, send } = useSend(
    async () => {
      const cur = running.current;
      if (cur === null) return;
      // 送出成功才清草稿；失敗草稿留著
      if (cur.answered) ann.clear();
      setSucceeded({ key: cur.key, okAt: Date.now(), seenAt: signatureOf(task) });
      if (taskNumber !== null) await refresh(taskNumber);
    },
    {
      task: taskNumber,
      actionKey: `${taskNumber ?? "-"}:answer`,
      label: "回答",
      doneLabel: "已送出",
      group: `m:answer:${taskNumber ?? "-"}`,
      decision: true,
      seenAt: signatureOf(task),
    },
  );
  const stateOf = (key: string): ActionButtonState =>
    succeeded !== null ? (succeeded.key === key ? "ok" : "locked") : hookState(key);

  if (SHOWCASE) return null;
  const bar = banners === undefined ? null : <MobileBanners {...banners} />;
  if (failure !== null) {
    return (
      <section>
        {bar}
        {BACK}
        <p role="alert">讀取失敗：{failure}</p>
      </section>
    );
  }
  if (task === null) {
    return (
      <section>
        {bar}
        {BACK}
        <p>{number === null ? "任務編號不合法" : `找不到任務 #${number}`}</p>
      </section>
    );
  }

  const question = lastQuestion(task);
  const single = task.status_labels.length === 1;
  const waiting = single && current === "fac-needs-info";
  const deciding = single && current === "fac-needs-decision";
  const parked = deciding && decision !== null && decision.parked;
  const shown = decision === null ? null : (decision.question ?? decision.source?.body ?? null);

  // 待補充：每題單選。待裁決：只有一題，用同一個元件。
  const asked = deciding ? decided : questions;
  const choosing = asked.some((q) => q.options.length > 0);
  const inline = choosing && !parked;
  const decideBody = decisionBody(
    true,
    picks[0] ?? null,
    asked[0]?.options.find((o) => o.id === picks[0])?.text ?? null,
    picks[0] === OWN ? (owns[0] ?? "") : text,
  );
  const body = choosing ? (deciding ? decideBody : questionsBody(asked, picks, owns, text)) : text.trim();
  const needChoice = choosing && body === "";

  // 沒有標註時 sent 就是原本的字，一個字不動
  const sent = body.trim() === "" ? (choosing ? body : text) : ann.build(choosing ? body : text);
  const st = ann.state(sent);
  const annotate = { scope, mobile: true };

  const answerKey = `${task.number}:answer`;
  const statusKey = (to: string): string => `${task.number}:status:${to}`;
  const run = async (
    path: string,
    payload: unknown,
    key: string,
    over: { label: string; doneLabel: string; decision?: boolean },
    answered = false,
  ): Promise<void> => {
    running.current = { key, answered };
    setFlowAtPress(parked);
    await send(path, payload, { actionKey: key, ...over });
  };
  const submit = (): void => {
    if (body.trim() === "") {
      setHint(true);
      return;
    }
    setHint(false);
    void run(`/api/tasks/${task.number}/answer`, { body: sent, seen: task.status_labels }, answerKey, { label: "回答", doneLabel: "已送出" }, true);
  };
  const answerBox = (
    <AnswerBar
      hasOptions={choosing}
      note={text}
      onNote={setText}
      submit={{
        label: st.label ?? "送出回答",
        disabled: needChoice || st.disabled,
        onClick: submit,
        state: stateOf(answerKey),
        doneLabel: "已送出回答",
        actionKey: answerKey,
      }}
      hints={
        <>
          {hint && !choosing ? <p role="alert">要填回答</p> : null}
          {needChoice ? <p role="alert">每一題都要選一個</p> : null}
          {st.hint ? <p role="alert">{st.hint}</p> : null}
        </>
      }
    />
  );

  return (
    <ArticlePullSource pulls={task.pulls}>
      <section aria-label="回答">
        {bar}
        {BACK}
        <div className="heading-row">
          <AnswerHeading task={task} />
          <HelpButton block="手機答覆" />
        </div>
        <MobileTocScope tocKey="answer">
          <h3>廠主原本寫的話</h3>
          <div className="m-text">
            <Text taskLinks>{task.body}</Text>
          </div>
          {deciding ? (
            <>
              <h3>工人問的題目</h3>
              {shown === null ? (
                <p>找不到題目</p>
              ) : (
                <div className="m-text">
                  {inline ? (
                    <ArticleQuestion
                      markdown={shown}
                      questions={asked}
                      picks={picks}
                      owns={owns}
                      onPicks={setPicks}
                      onOwns={setOwns}
                      annotate={annotate}
                    />
                  ) : (
                    <AnnotatableText doc="triage" markdown={shown} scope={scope} mobile />
                  )}
                </div>
              )}
            </>
          ) : (
            <>
              <h3>
                <StationName box="分辨">站的提問</StationName>
              </h3>
              {question === null ? (
                <p>讀不到提問</p>
              ) : (
                <>
                  <p className="m-ask-at">{formatTime(question.at)}</p>
                  <div className="m-text">
                    {inline ? (
                      <ArticleQuestion
                        markdown={question.body}
                        questions={asked}
                        picks={picks}
                        owns={owns}
                        onPicks={setPicks}
                        onOwns={setOwns}
                        annotate={annotate}
                      />
                    ) : (
                      <AnnotatableText doc="triage" markdown={question.body} scope={scope} mobile />
                    )}
                  </div>
                </>
              )}
            </>
          )}
        </MobileTocScope>
        {parked ? <p>先放著：這筆還沒開始，先不用回答。</p> : null}
        <NextBar task={task} flow={flowAtPress}>
          {deciding ? (
            <>
              {parked ? null : answerBox}
              <div className="m-decide-actions">
                {DECISION_OPTIONS.map((o) => {
                  const name = o === "fac-triage" ? "送回分辨" : "不做";
                  return (
                    <ActionButton
                      key={o}
                      label={name}
                      doneLabel={o === "fac-triage" ? "已送回分辨" : "已判不做"}
                      actionKey={statusKey(o)}
                      state={stateOf(statusKey(o))}
                      onClick={() =>
                        void run(`/api/tasks/${task.number}/status`, { to: o, seen: task.status_labels }, statusKey(o), {
                          label: name,
                          doneLabel: o === "fac-triage" ? "已送回分辨" : "已判不做",
                        })
                      }
                    />
                  );
                })}
              </div>
            </>
          ) : waiting ? (
            <>
              {answerBox}
              <div>
                <NativeSelect label="改判狀態" data={[...options]} value={chosen} onChange={(e) => setTo(e.currentTarget.value)} />
                <ActionButton
                  label="改判"
                  doneLabel="已改判"
                  actionKey={statusKey(chosen)}
                  state={stateOf(statusKey(chosen))}
                  disabled={chosen === ""}
                  onClick={() =>
                    // 親自決定的那一筆改判也記成已送出，出現下一筆那一條（specs/next-decision-all-sends/design.md 的 D、F）。
                    void run(`/api/tasks/${task.number}/status`, { to: chosen, seen: task.status_labels }, statusKey(chosen), {
                      label: `改判成 ${chosen}`,
                      doneLabel: "已改判",
                      decision: ctx !== null && taskHandling(task, ctx) === "owner" && queue.some((t) => t.number === task.number),
                    })
                  }
                />
              </div>
            </>
          ) : (
            <p>這筆現在不在等回答</p>
          )}
        </NextBar>
        {succeeded !== null ? <p role="status">成功。</p> : null}
      </section>
    </ArticlePullSource>
  );
}
