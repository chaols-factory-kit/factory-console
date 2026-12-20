import { Button, NativeSelect, Textarea } from "@mantine/core";
import { useMemo, useState, type ReactNode } from "react";
import type { EventResult, Task } from "../../shared/model.ts";
import { RETRIAGE_LABELS } from "../../shared/triage-labels.ts";
import { ArticleQuestion } from "../actions/ArticleQuestion.tsx";
import { OWN, questionsBody, type Owns, type Picks } from "../actions/ChoiceQuestions.tsx";
import { decisionQuestions, inlineQuestions, latestQuestion, parseDecision, parseQuestions } from "../actions/decision.ts";
import { DECISION_OPTIONS, decisionBody } from "../actions/Triage.tsx";
import { Text } from "../Text.tsx";
import { AnnotatableText } from "../article-annotate/AnnotatableText.tsx";
import { useAnnotationSubmit } from "../article-annotate/useAnnotationSubmit.ts";
import { sendAction } from "../api.ts";
import { HelpButton } from "../help/HelpButton.tsx";
import { StationName } from "../icons/StationName.tsx";
import { SHOWCASE } from "../showcase/flag.ts";
import { OfParent, useSubtask } from "../relations/SubtaskContext.tsx";
import { formatTime } from "../time.ts";
import { MobileBanners, type MobileBannersProps } from "./MobileBanners.tsx";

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

function Done({ result }: { result: EventResult | null }): ReactNode {
  if (result === null) return null;
  if (!result.ok) return <p role="alert">失敗：{result.error}</p>;
  return (
    <p role="status">
      成功。 <a href="#/m">回待決定</a>
    </p>
  );
}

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

export function MobileAnswer({
  task,
  failure,
  number,
  banners,
}: {
  task: Task | null;
  failure: string | null;
  number: number | null;
  banners?: MobileBannersProps;
}): ReactNode {
  const [text, setText] = useState("");
  const [hint, setHint] = useState(false);
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<EventResult | null>(null);
  const [picks, setPicks] = useState<Picks>({});
  const [owns, setOwns] = useState<Owns>({});
  const current = task?.status_labels[0] ?? "";
  const options = RETRIAGE_LABELS.filter((l) => l !== current);
  const [to, setTo] = useState<string>("");
  const chosen = options.includes(to) ? to : (options[0] ?? "");
  const askBody = useMemo(() => (task === null ? null : (lastQuestion(task)?.body ?? null)), [task]);
  const questions = useMemo(() => (askBody === null ? [] : inlineQuestions(parseQuestions(askBody))), [askBody]);
  const decision = useMemo(() => (task === null ? null : parseDecision(task)), [task]);
  const decided = useMemo(() => (decision === null ? [] : decisionQuestions(decision)), [decision]);
  const scope = { task: task?.number ?? 0, station: task?.status_labels[0] === "fac-needs-decision" ? "待裁決" : "分辨" };
  const ann = useAnnotationSubmit(scope, ["triage"]);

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

  const run = async (path: string, payload: unknown, answered = false): Promise<void> => {
    setResult(null);
    const r = await sendAction(path, payload, { onPending: setPending });
    // 送出成功才清草稿；失敗原樣顯示，草稿留著
    if (r.ok && answered) ann.clear();
    setResult(r);
  };
  const submit = (): void => {
    if (body.trim() === "") {
      setHint(true);
      return;
    }
    setHint(false);
    void run(`/api/tasks/${task.number}/answer`, { body: sent, seen: task.status_labels }, true);
  };
  const answerBox = (
    <div>
      <Textarea
        aria-label={choosing ? "補充說明" : "回答"}
        placeholder={choosing ? "補充說明" : "回答"}
        className="m-answer-input"
        value={text}
        onChange={(e) => setText(e.currentTarget.value)}
      />
      {hint && !choosing ? <p role="alert">要填回答</p> : null}
      {needChoice ? <p role="alert">每一題都要選一個</p> : null}
      {st.hint ? <p role="alert">{st.hint}</p> : null}
      <Button type="button" disabled={pending || needChoice || st.disabled} onClick={submit}>
        {st.label ?? "送出回答"}
      </Button>
    </div>
  );

  return (
    <section aria-label="回答">
      {bar}
      {BACK}
      <div className="heading-row">
        <AnswerHeading task={task} />
        <HelpButton block="手機答覆" />
      </div>
      <h3>廠主原本寫的話</h3>
      <div className="m-text">
        <Text>{task.body}</Text>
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
      {parked ? <p>先放著：這筆還沒開始，先不用回答。</p> : null}
      {deciding ? (
        <>
          {parked ? null : answerBox}
          <div className="m-decide-actions">
            {DECISION_OPTIONS.map((o) => (
              <Button
                key={o}
                type="button"
                variant="default"
                disabled={pending}
                onClick={() => void run(`/api/tasks/${task.number}/status`, { to: o, seen: task.status_labels })}
              >
                {o === "fac-triage" ? "送回分辨" : "不做"}
              </Button>
            ))}
          </div>
        </>
      ) : waiting ? (
        <>
          {answerBox}
          <div>
            <NativeSelect label="改判狀態" data={[...options]} value={chosen} onChange={(e) => setTo(e.currentTarget.value)} />
            <Button
              type="button"
              variant="default"
              disabled={pending || chosen === ""}
              onClick={() => void run(`/api/tasks/${task.number}/status`, { to: chosen, seen: task.status_labels })}
            >
              改判
            </Button>
          </div>
        </>
      ) : (
        <p>這筆現在不在等回答</p>
      )}
      <Done result={result} />
      <p>歷史與關係，請在電腦版看。</p>
    </section>
  );
}
