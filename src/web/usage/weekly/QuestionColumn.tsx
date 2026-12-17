import type { ReactNode } from "react";
import type { WeeklyQuestion } from "../../../shared/model.ts";
import { Skel } from "../../skeleton/Skel.tsx";
import { Segs, StepRow } from "./StepRow.tsx";

// 一欄：上面結論，下面步驟。這一題讀不到只有這一欄寫失敗。
export function QuestionColumn({
  qkey,
  label,
  question,
  open,
  onToggle,
  repo,
  loading = false,
}: {
  loading?: boolean;
  qkey: string;
  label: string;
  question: WeeklyQuestion | null;
  open: ReadonlySet<string>;
  onToggle: (key: string) => void;
  repo: string;
}): ReactNode {
  const labelId = `wk-q-${qkey}`;
  let body: ReactNode;
  if (question === null) {
    body = loading ? (
      <div role="status" aria-label="讀取中">
        <Skel shape="pill" w="80%" h={14} />
        <Skel w="100%" h={48} />
      </div>
    ) : (
      <div className="wk-concl wk-red">讀取失敗</div>
    );
  } else if (!question.ok) {
    body = (
      <div className="wk-concl wk-red">讀取失敗：這一題算不出來，不是「沒有問題」。其他兩題照常</div>
    );
  } else {
    // stopped_at 之後不畫：伺服器本來就不給，這裡再切一次。
    const stopIdx = question.stopped_at === null ? -1 : question.steps.findIndex((s) => s.key === question.stopped_at);
    const steps = stopIdx < 0 ? question.steps : question.steps.slice(0, stopIdx + 1);
    body = (
      <>
        <div className="wk-concl">
          <Segs segs={question.conclusion} />
        </div>
        <div role="list" className="wk-steps">
          {steps.map((s, i) => (
            <StepRow
              key={s.key}
              n={i + 1}
              openKey={`${qkey}:${s.key}`}
              step={s}
              open={open.has(`${qkey}:${s.key}`)}
              onToggle={onToggle}
              repo={repo}
            />
          ))}
        </div>
        {question.skipped_why === null ? null : <div className="wk-stop">{question.skipped_why}</div>}
      </>
    );
  }
  return (
    <section className="wk-q" aria-labelledby={labelId} data-question={qkey}>
      <div className="wk-qlbl" id={labelId}>
        {label}
      </div>
      {body}
    </section>
  );
}
