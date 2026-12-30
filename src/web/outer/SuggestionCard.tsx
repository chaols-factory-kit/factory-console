import { Button, Textarea } from "@mantine/core";
import { Fragment, useState, type ReactNode } from "react";
import type { OuterDecision, OuterDecisionWord, OuterProblem, OuterSuggestion, OuterView } from "../../shared/outer-loop.ts";
import { CardTop, Decided, SendError } from "./CardParts.tsx";
import styles from "./OuterLoopPage.module.css";
import type { Sent } from "./sent.ts";
import { SourceList } from "./SourceList.tsx";
import { countOf, day, declined, DROPPED, keptDifferent, KEPT, NONE, problemsOf } from "./StationPanels.tsx";
import { useOuterSend } from "./useOuterSend.ts";

// 決定那一站：一個建議一張卡，一次決定一個。欄位從哪裡來見 specs/outer-loop-page/design.md 第 6 節「決定與選擇」。
// 工人寫的字一律當純文字畫。「來源」展開才查，清單在 SourceList。

const DONE: Record<OuterDecision, { label: string; note: string }> = {
  approved: { label: "核准", note: "工人會照這一句改，改好下一輪生效" },
  declined: { label: "不改", note: "同一件事不會再提，除非變得更嚴重" },
  returned: { label: "已送出", note: "工人照你的話重寫這一條，再回來等你決定" },
};

const SENT: Record<OuterDecisionWord, { decision: OuterDecision; label: string }> = {
  approve: { decision: "approved", label: "核准" },
  decline: { decision: "declined", label: "不改" },
  return: { decision: "returned", label: "退回" },
};

interface Props {
  view: OuterView;
  // 從 1 算。
  k: number;
  remember: (s: Sent) => void;
}

// 這一個建議現在的決定。正在重寫的那一個，伺服器給的 decision 是 null。
const decisionOf = (view: OuterView, k: number): OuterDecision | null => (view.rewrite === k ? "returned" : (view.suggestions[k - 1]?.decision ?? null));

function SuggestionCard({ view, k, remember }: Props): ReactNode {
  const suggestion: OuterSuggestion = view.suggestions[k - 1]!;
  const problem: OuterProblem | null = (suggestion.problem === null ? undefined : problemsOf(view)[suggestion.problem]) ?? null;
  const { pending, error, post } = useOuterSend(view.issue, `outer-${k}`);
  // null 是沒在退回；字串是那一格打的字。
  const [note, setNote] = useState<string | null>(null);
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const decision = decisionOf(view, k);
  // 同時退回兩個，派工只會重寫一個。
  const other = view.suggestions.findIndex((_s, i) => i + 1 !== k && decisionOf(view, i + 1) === "returned");
  const busy = other === -1 ? null : `建議 ${other + 1} 正在重寫，回來再退回`;

  const send = (word: OuterDecisionWord): void => {
    const version = suggestion.version ?? "";
    const body = { k, version, decision: word, ...(word === "return" ? { note: note?.trim() ?? "" } : {}) };
    post(`/api/outer-loop/${view.issue}/decision`, body, `建議 ${k} ${SENT[word].label}`, () => {
      setNote(null);
      remember({ kind: "decision", k: k, version, decision: SENT[word].decision });
    });
  };

  const facts: [string, string | null][] = [
    ["為什麼會", problem?.cause ?? NONE],
    ["不改會怎樣", suggestion.if_not],
    ["改哪個檔案", suggestion.files.join("、") || NONE],
  ];

  // 核准之後，改的跟建議不一樣、廠主又選過的：照「進行」那一站的判斷寫，不能再寫會生效。
  const chosen = (d: OuterDecision): { label: string; note: string } => {
    if (d !== "approved") return DONE[d];
    if (declined(view, suggestion, k)) return { label: DONE.declined.label, note: DROPPED };
    return keptDifferent(view, k) ? { label: DONE.approved.label, note: KEPT } : DONE.approved;
  };

  const actions = (): ReactNode => {
    if (decision !== null) return <Decided {...chosen(decision)} />;
    // 不是決定的時候（已經在改、收掉了）沒有按鈕。
    if (view.phase !== "deciding") return null;
    if (note !== null) {
      return (
        <div className={styles.buttons}>
          <Textarea
            className={styles.ask}
            aria-label="哪裡要改"
            placeholder="哪裡要改？"
            autosize
            minRows={3}
            value={note}
            disabled={pending}
            onChange={(e) => setNote(e.currentTarget.value)}
          />
          <Button color="violet" disabled={pending || busy !== null || note.trim() === ""} onClick={() => send("return")}>
            送出
          </Button>
          <Button variant="default" disabled={pending} onClick={() => setNote(null)}>
            取消
          </Button>
          {busy === null ? null : <span className={styles.hint}>{busy}</span>}
        </div>
      );
    }
    return (
      <div className={styles.buttons}>
        <Button color="violet" disabled={pending} onClick={() => send("approve")}>
          核准
        </Button>
        <Button variant="default" disabled={pending} onClick={() => send("decline")}>
          不改
        </Button>
        <Button variant="default" disabled={pending || busy !== null} onClick={() => setNote("")}>
          退回
        </Button>
        {busy === null ? null : <span className={styles.hint}>{busy}</span>}
      </div>
    );
  };

  return (
    <article className={styles.card} data-suggestion={k}>
      <CardTop of={[{ k, station: problem?.station ?? null }]} unsure={suggestion.unsure_scaffold} />
      <h2 className={styles.heading}>{problem?.title ?? NONE}</h2>
      <p className={styles.lead}>
        {day(view.find?.since ?? view.since)} 之後遇到 {problem === null ? NONE : countOf(problem)}。建議：{suggestion.title ?? NONE}
      </p>
      <div className={styles.compare} data-compare="">
        <span>改前</span>
        <span>{suggestion.before ?? NONE}</span>
        <span>改後</span>
        <span>{suggestion.after ?? NONE}</span>
      </div>
      <dl className={styles.facts}>
        {facts.map(([term, value]) =>
          value === null ? null : (
            <Fragment key={term}>
              <dt>{term}</dt>
              <dd>{value}</dd>
            </Fragment>
          ),
        )}
      </dl>
      {view.issue === null || problem === null || problem.sources.length === 0 ? null : (
        <details className={styles.details} onToggle={(e) => setSourcesOpen(e.currentTarget.open)}>
          <summary>來源</summary>
          {sourcesOpen ? <SourceList issue={view.issue} problem={suggestion.problem!} total={problem.sources.length} kind={problem.kind} /> : null}
        </details>
      )}
      <SendError error={error} />
      {actions()}
    </article>
  );
}

// 一次外迴圈最多兩張。沒有一次決定兩個的按鈕。
export function DecidePanel({ view, remember }: { view: OuterView; remember: (s: Sent) => void }): ReactNode {
  return (
    <div data-panel="決定">
      {view.suggestions.slice(0, 2).map((_s, i) => (
        <SuggestionCard key={i} view={view} k={i + 1} remember={remember} />
      ))}
    </div>
  );
}
