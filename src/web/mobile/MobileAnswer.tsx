import { Button, NativeSelect, Textarea } from "@mantine/core";
import { useState, type ReactNode } from "react";
import type { EventResult, Task } from "../../shared/model.ts";
import { RETRIAGE_LABELS } from "../../shared/triage-labels.ts";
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
  const last = station?.comments.at(-1);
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
  const current = task?.status_labels[0] ?? "";
  const options = RETRIAGE_LABELS.filter((l) => l !== current);
  const [to, setTo] = useState<string>("");
  const chosen = options.includes(to) ? to : (options[0] ?? "");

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
  const waiting = task.status_labels.length === 1 && current === "fac-needs-info";

  const run = async (path: string, body: unknown): Promise<void> => {
    setResult(null);
    setResult(await sendAction(path, body, { onPending: setPending }));
  };
  const submit = (): void => {
    if (text.trim() === "") {
      setHint(true);
      return;
    }
    setHint(false);
    void run(`/api/tasks/${task.number}/answer`, { body: text, seen: task.status_labels });
  };

  return (
    <section aria-label="回答">
      {bar}
      {BACK}
      <div className="heading-row">
        <AnswerHeading task={task} />
        <HelpButton block="手機答覆" />
      </div>
      <h3>廠主原本寫的話</h3>
      <p className="m-text">{task.body}</p>
      <h3>
        <StationName box="分辨">站的提問</StationName>
      </h3>
      {question === null ? (
        <p>讀不到提問</p>
      ) : (
        <>
          <p className="m-ask-at">{formatTime(question.at)}</p>
          <p className="m-text">{question.body}</p>
        </>
      )}
      {waiting ? (
        <>
          <div>
            <Textarea label="回答" className="m-answer-input" value={text} onChange={(e) => setText(e.currentTarget.value)} />
            {hint ? <p role="alert">要填回答</p> : null}
            <Button type="button" disabled={pending} onClick={submit}>
              送出回答
            </Button>
          </div>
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
