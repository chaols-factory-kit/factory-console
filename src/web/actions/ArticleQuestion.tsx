import { Radio, Textarea } from "@mantine/core";
import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { Text } from "../Text.tsx";
import { OWN, type Owns, type Picks } from "./ChoiceQuestions.tsx";
import { articleSegments, type Question } from "./decision.ts";

// 選了「自己寫」才掛上。掛上時游標進去；改選別的就卸掉，字留在呼叫端的 Owns。
function OwnInput({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }): ReactNode {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return <Textarea ref={ref} aria-label={label} value={value} onChange={(e) => onChange(e.currentTarget.value)} />;
}

// 提問只畫一次：文字段用 Text，選項段原地換成單選，每題最後一個是「自己寫」。
export function ArticleQuestion({
  markdown,
  questions,
  picks,
  owns,
  onPicks,
  onOwns,
}: {
  markdown: string;
  questions: Question[];
  picks: Picks;
  owns: Owns;
  onPicks: (next: Picks) => void;
  onOwns: (next: Owns) => void;
}): ReactNode {
  const segments = useMemo(() => articleSegments(markdown, questions), [markdown, questions]);
  return (
    <div className="article-question">
      {segments.map((s, k) => {
        if (s.kind === "text") return <Text key={k}>{s.markdown}</Text>;
        const i = s.question;
        const q = questions[i];
        const name = q.title === "" ? `第 ${i + 1} 題` : q.title;
        return (
          <div className="choice-question" key={k}>
            <Radio.Group value={picks[i] ?? null} onChange={(v) => onPicks({ ...picks, [i]: v })} name={`choice-${i}`} aria-label={name}>
              {q.options.map((o) => (
                <Radio key={o.id} value={o.id} label={`${o.id}：${o.text}`} description={o.effect === "" ? undefined : o.effect} />
              ))}
              <Radio value={OWN} label="自己寫" />
            </Radio.Group>
            {picks[i] === OWN ? (
              <OwnInput value={owns[i] ?? ""} onChange={(v) => onOwns({ ...owns, [i]: v })} label={`${name}：自己寫`} />
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
