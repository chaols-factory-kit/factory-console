import { Radio } from "@mantine/core";
import type { ReactNode } from "react";
import type { Question } from "./decision.ts";

export const OWN = "__own";

// 每題已選：題序 → 代號或 OWN。
export type Picks = Record<number, string>;

// 每題自己寫的字：題序 → 字。由呼叫端持有，改選別的也不丟。
export type Owns = Record<number, string>;

// 舊的獨立單選畫面。第 3 塊把電腦與手機都換成 ArticleQuestion 之後就刪。
export function ChoiceQuestions({
  questions,
  value,
  onChange,
}: {
  questions: Question[];
  value: Picks;
  onChange: (next: Picks) => void;
}): ReactNode {
  return (
    <div className="choice-questions">
      {questions.map((q, i) =>
        q.options.length === 0 ? null : (
          <div className="choice-question" key={i}>
            {q.title === "" ? null : <h5>{q.title}</h5>}
            <Radio.Group
              value={value[i] ?? null}
              onChange={(v) => onChange({ ...value, [i]: v })}
              name={`choice-${i}`}
              aria-label={q.title === "" ? `第 ${i + 1} 題` : q.title}
            >
              {q.options.map((o) => (
                <Radio
                  key={o.id}
                  value={o.id}
                  label={`${o.id}：${o.text}`}
                  description={o.effect === "" ? undefined : o.effect}
                />
              ))}
              <Radio value={OWN} label="自己寫" />
            </Radio.Group>
          </div>
        ),
      )}
    </div>
  );
}

// 送出的內文。有選項的題少選一題、或選了自己寫而字是空的，回空字串。
export function questionsBody(questions: Question[], picks: Picks, owns: Owns, extra: string): string {
  const note = extra.trim();
  const withOptions = questions.map((q, i) => ({ q, i })).filter((x) => x.q.options.length > 0);
  if (withOptions.length === 0) return note;
  if (withOptions.some((x) => picks[x.i] === undefined)) return "";
  const single = withOptions.length === 1;
  const lines: string[] = [];
  for (const { q, i } of withOptions) {
    const pick = picks[i];
    if (pick === OWN) {
      const own = (owns[i] ?? "").trim();
      if (own === "") return "";
      lines.push(single ? own : `第 ${i + 1} 題：自己寫\n${own}`);
      continue;
    }
    const text = q.options.find((o) => o.id === pick)?.text ?? "";
    lines.push(single ? `選 ${pick}：${text}` : `第 ${i + 1} 題：選 ${pick}：${text}`);
  }
  const joined = lines.join("\n");
  return note === "" ? joined : `${joined}\n\n${note}`;
}

// 過渡用：舊畫面只有一個輸入框，自己寫的字就是它。第 3 塊刪掉。
export function legacyQuestionsBody(questions: Question[], picks: Picks, text: string): string {
  const owns: Owns = {};
  questions.forEach((_, i) => {
    owns[i] = text;
  });
  const own = Object.values(picks).includes(OWN);
  return questionsBody(questions, picks, owns, own ? "" : text);
}
