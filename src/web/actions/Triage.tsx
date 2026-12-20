import { Button, NativeSelect, Textarea } from "@mantine/core";
import { useMemo, useState, type ReactNode } from "react";
import { decisionTarget } from "../../shared/decision-target.ts";
import type { Task } from "../../shared/model.ts";
import { decisionQuestions, inlineQuestions, latestQuestion, parseDecision, parseQuestions } from "./decision.ts";
import { ArticleQuestion } from "./ArticleQuestion.tsx";
import { OWN, questionsBody, type Owns, type Picks } from "./ChoiceQuestions.tsx";
import { StationName } from "../icons/StationName.tsx";
import { SHOWCASE } from "../showcase/flag.ts";
import { useDraft } from "../task/DraftStore.tsx";
import { Text } from "../Text.tsx";
import { AnnotatableText } from "../article-annotate/AnnotatableText.tsx";
import { useAnnotationSubmit } from "../article-annotate/useAnnotationSubmit.ts";
import { reloadPage, SendStatus, useSend } from "./common.tsx";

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
  const { pending, error, send } = useSend(onDone);
  const current = task.status_labels[0] ?? "";
  const options = RETRIAGE_OPTIONS.filter((o) => o !== current);
  const [to, setTo] = useState<string>(options[0] ?? "");
  return (
    <div className="retriage">
      <NativeSelect label="改判狀態" data={[...options]} value={to} onChange={(e) => setTo(e.currentTarget.value)} />
      <Button
        type="button"
        variant="default"
        disabled={pending || to === ""}
        onClick={() => void send(`/api/tasks/${task.number}/status`, { to, seen: task.status_labels })}
      >
        改判狀態
      </Button>
      <SendStatus pending={pending} error={error} />
    </div>
  );
}

function ChangeKind({ task, onDone }: { task: Task; onDone: (() => void) | undefined }): ReactNode {
  const { pending, error, send } = useSend(onDone);
  const options = KIND_OPTIONS.filter((o) => !task.kind_labels.includes(o));
  const [to, setTo] = useState<string>(options[0] ?? "");
  return (
    <div className="change-kind">
      <NativeSelect label="改判類型" data={[...options]} value={to} onChange={(e) => setTo(e.currentTarget.value)} />
      <Button
        type="button"
        variant="default"
        disabled={pending || to === "" || task.kind_labels.length > 1}
        onClick={() => void send(`/api/tasks/${task.number}/kind`, { to, seen: task.kind_labels })}
      >
        改判類型
      </Button>
      <SendStatus pending={pending} error={error} />
    </div>
  );
}

function Answer({ task, onDone }: { task: Task; onDone: (() => void) | undefined }): ReactNode {
  const [text, setText] = useDraft("triage-answer");
  const scope = { task: task.number, station: "分辨" };
  const ann = useAnnotationSubmit(scope, ["triage"]);
  const { pending, error, send } = useSend(() => {
    ann.clear();
    (onDone ?? reloadPage)();
  });
  const question = triageQuestion(task);
  const questions = useMemo(() => (question === null ? [] : inlineQuestions(parseQuestions(question))), [question]);
  const [picks, setPicks] = useState<Picks>({});
  const [owns, setOwns] = useState<Owns>({});
  const choosing = questions.some((q) => q.options.length > 0);
  const body = choosing ? questionsBody(questions, picks, owns, text) : text;
  // 沒有標註時 sent 就是原本的字，一個字不動
  const sent = ann.build(choosing ? body : text);
  const st = ann.state(sent);
  return (
    <div className="answer">
      <h4>
        <StationName box="分辨">站的提問</StationName>
      </h4>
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
      <Textarea
        aria-label={choosing ? "補充說明" : "回答"}
        placeholder={choosing ? "補充說明" : "回答"}
        value={text}
        onChange={(e) => setText(e.currentTarget.value)}
      />
      <Button
        type="button"
        disabled={pending || body.trim() === "" || st.disabled}
        onClick={() => void send(`/api/tasks/${task.number}/answer`, { body: sent, seen: task.status_labels })}
      >
        {st.label ?? "送出回答"}
      </Button>
      {choosing && body === "" ? <span className="decide-hint">每一題都要選一個</span> : null}
      {st.hint ? <span className="decide-hint">{st.hint}</span> : null}
      <SendStatus pending={pending} error={error} />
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

function DecideAnswer({ task, onDone }: { task: Task; onDone: (() => void) | undefined }): ReactNode {
  const scope = { task: task.number, station: "待裁決" };
  const ann = useAnnotationSubmit(scope, ["triage"]);
  const { pending, error, send } = useSend(() => {
    ann.clear();
    (onDone ?? reloadPage)();
  });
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
  const shown = parsed.question ?? parsed.source?.body ?? null;
  const target = decisionTarget(task.line.previous_state ?? null);
  const sent = body === "" ? body : ann.build(body);
  const st = ann.state(sent);
  return (
    <div className="decide-answer">
      <h5>工人問的題目</h5>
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
      {parsed.question !== null && parsed.rest !== "" ? (
        <details className="decide-rest">
          <summary>執行紀錄</summary>
          <Text>{parsed.rest}</Text>
        </details>
      ) : null}
      <Textarea
        aria-label={hasOptions ? "補充說明" : "回答"}
        placeholder={hasOptions ? "補充說明" : "回答"}
        value={extra}
        onChange={(e) => setExtra(e.currentTarget.value)}
      />
      <Button
        type="button"
        disabled={pending || needChoice || body === "" || st.disabled}
        onClick={() => void send(`/api/tasks/${task.number}/answer`, { body: sent, seen: task.status_labels })}
      >
        {st.label ?? "送出回答"}
      </Button>
      {needChoice ? <span className="decide-hint">要選一個</span> : null}
      {st.hint ? <span className="decide-hint">{st.hint}</span> : null}
      <p className="decide-target">送出後會換成 {target}</p>
      <SendStatus pending={pending} error={error} />
    </div>
  );
}

// section：answer 只畫題目與回答框；buttons 只畫兩顆小按鈕；all 全畫。
function Decide({ task, onDone, section }: { task: Task; onDone: (() => void) | undefined; section: "all" | "answer" | "buttons" }): ReactNode {
  const { pending, error, send } = useSend(onDone);
  const parked = useMemo(() => parseDecision(task).parked, [task]);
  const answer = section !== "buttons" && !parked ? <DecideAnswer task={task} onDone={onDone} /> : null;
  if (section === "answer") return answer === null ? null : <div className="decide">{answer}</div>;
  return (
    <div className="decide">
      {section === "all" ? <h4>待決定</h4> : null}
      {answer}
      {DECISION_OPTIONS.map((o) => (
        <Button
          key={o}
          type="button"
          variant="default"
          size={section === "buttons" ? "compact-xs" : undefined}
          disabled={pending}
          onClick={() => void send(`/api/tasks/${task.number}/status`, { to: o, seen: task.status_labels })}
        >
          {o === "fac-triage" ? "送回分辨（fac-triage）" : "不做（fac-wont-do）"}
        </Button>
      ))}
      <SendStatus pending={pending} error={error} />
    </div>
  );
}

// 分辨站的面板有沒有東西可畫。不是的時候 Triage 回傳空。
export function triageAvailable(task: Task): boolean {
  return !(SHOWCASE || task.state !== "open" || task.line.anomaly || task.status_labels.length !== 1);
}

// 分辨站的面板：回答、決定、改判。只有開著的任務有。
// part：decide 只畫回答與待決定；other 只畫改判狀態與改判類型；不帶就是兩個都畫。
// answer 只畫問題與回答框（待決定的兩顆按鈕不畫）；buttons 只畫待決定的兩顆小按鈕。分辨站結果頁把兩個拆開放上下。
export function Triage({ task, onDone, part }: { task: Task; onDone?: () => void; part?: "decide" | "other" | "answer" | "buttons" }): ReactNode {
  if (!triageAvailable(task)) return null;
  const current = task.status_labels[0];
  const showDecide = part !== "other";
  const showOther = part === undefined || part === "other";
  const section = part === "answer" || part === "buttons" ? part : "all";
  return (
    <div className="triage">
      {showDecide && part !== "buttons" && current === "fac-needs-info" ? <Answer task={task} onDone={onDone} /> : null}
      {showDecide && current === "fac-needs-decision" ? <Decide task={task} onDone={onDone} section={section} /> : null}
      {showOther && current !== "fac-needs-decision" ? <Retriage task={task} onDone={onDone} /> : null}
      {showOther ? <ChangeKind task={task} onDone={onDone} /> : null}
    </div>
  );
}
