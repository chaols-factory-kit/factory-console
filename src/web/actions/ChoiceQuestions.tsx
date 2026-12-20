import { Badge, Radio } from "@mantine/core";
import type { ReactNode } from "react";
import type { Question } from "./decision.ts";

export const OWN = "__own";

// 每題已選：題序 → 代號或 OWN。
export type Picks = Record<number, string>;

// 多題單選。只畫題目與選項；補充說明由呼叫端持有。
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
                  label={
                    <>
                      {o.id}：{o.text}
                      {q.recommended === o.id ? <Badge ml="xs">工人推薦</Badge> : null}
                    </>
                  }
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

// 送出的內文。有選項的題少選一題回空字串。
export function questionsBody(questions: Question[], value: Picks, extra: string): string {
  const note = extra.trim();
  const withOptions = questions.map((q, i) => ({ q, i })).filter((x) => x.q.options.length > 0);
  if (withOptions.length === 0) return note;
  if (withOptions.some((x) => value[x.i] === undefined)) return "";
  const lines = withOptions.map(({ q, i }) => {
    const pick = value[i];
    if (pick === OWN) return withOptions.length === 1 ? null : `第 ${i + 1} 題：自己寫`;
    const text = q.options.find((o) => o.id === pick)?.text ?? "";
    return withOptions.length === 1 ? `選 ${pick}：${text}` : `第 ${i + 1} 題：選 ${pick}：${text}`;
  });
  const joined = lines.filter((l): l is string => l !== null).join("\n");
  if (joined === "") return note;
  return note === "" ? joined : `${joined}\n\n${note}`;
}
