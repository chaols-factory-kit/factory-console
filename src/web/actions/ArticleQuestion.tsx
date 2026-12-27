import { Radio, Textarea } from "@mantine/core";
import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { type ArticlePart, AnnotatableText } from "../article-annotate/AnnotatableText.tsx";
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
// annotate 帶了：整篇放進同一個 AnnotatableText，文字段與選項段都能標，行號對到整份提問。
// 不帶：文字段照舊用 Text。
export interface ArticleAnnotate {
  scope: { task: number; station: string };
  mobile: boolean;
}

export function ArticleQuestion({
  markdown,
  questions,
  picks,
  owns,
  onPicks,
  onOwns,
  annotate,
}: {
  markdown: string;
  questions: Question[];
  picks: Picks;
  owns: Owns;
  onPicks: (next: Picks) => void;
  onOwns: (next: Owns) => void;
  annotate?: ArticleAnnotate;
}): ReactNode {
  const segments = useMemo(() => articleSegments(markdown, questions), [markdown, questions]);
  const options = (s: { question: number }, k: number): ReactNode => {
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
  };
  const buildParts = (): ArticlePart[] => {
    const out: ArticlePart[] = [];
    let at = 0; // 前面有幾行
    segments.forEach((s, k) => {
      if (s.kind === "text") {
        const body = s.markdown.endsWith("\n") ? s.markdown.slice(0, -1) : s.markdown;
        out.push({ kind: "text", markdown: s.markdown, from: at });
        at += body.split("\n").length;
      } else {
        const run = questions[s.question].optionLines;
        const to = run != null ? run[1] : at;
        out.push({ kind: "node", lines: [at + 1, Math.max(to, at + 1)], node: options(s, k) });
        at = to;
      }
    });
    return out;
  };

  return (
    // 不能標註時文章分成幾個 Text 畫，整篇的範圍標在這一層（可標註時 AnnotatableText 自己標）
    <div className="article-question" {...(annotate ? {} : { "data-article-root": "" })}>
      {annotate ? (
        <AnnotatableText
          doc="triage"
          markdown={markdown}
          scope={annotate.scope}
          mobile={annotate.mobile}
          parts={buildParts()}
        />
      ) : (
        segments.map((s, k) => (s.kind === "text" ? <Text key={k}>{s.markdown}</Text> : options(s, k)))
      )}
    </div>
  );
}
