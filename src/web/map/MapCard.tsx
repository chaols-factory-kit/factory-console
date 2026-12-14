import { Code, Text, Tooltip } from "@mantine/core";
import { Fragment, type ReactNode } from "react";
import type { Task } from "../../shared/model.ts";
import { SEVERITY, type SeverityLevel } from "../../shared/severity.ts";
import { BLOCKERS_SHOWN, type BlockView, type RelationsInput, sourceText } from "../../shared/waiting-on.ts";
import { OfParent, ofNote, useSubtask } from "../relations/SubtaskContext.tsx";
import { ageOf, ageShort } from "../state/AgeBadge.tsx";
import { HANDLING_NAME, HandlingNote } from "../state/AutoMark.tsx";
import { StateIcon, stateText } from "../state/StateIcon.tsx";
import { cardState } from "./cardState.ts";
import { unknownNote } from "./classify.ts";
import { taskHref } from "./taskHref.ts";

// 色條的 class。圖例用同一份。
export const BAR: Record<SeverityLevel | "unrated", string> = {
  major: "bar-major",
  important: "bar-important",
  notice: "bar-notice",
  normal: "bar-normal",
  unrated: "bar-unrated",
};

// 卡片上最多列幾個擋住者，其餘收成「＋N」。定義在 shared，母任務那一條與卡片用同一個。
export { BLOCKERS_SHOWN };

function Waiting({ view }: { view: Extract<BlockView, { kind: "waiting" }> }): ReactNode {
  const shown = view.blockers.slice(0, BLOCKERS_SHOWN);
  const rest = view.blockers.slice(BLOCKERS_SHOWN);
  return (
    <span className="mc-block" data-block="waiting">
      <span className="mc-block-text">
        等待{" "}
        {shown.map((b, i) => (
          <Fragment key={b.number}>
            {i > 0 ? " " : null}
            <span className="mc-blocker-item">
              <StateIcon state={b.state} compact />
              <a
                className="mc-blocker"
                href={`#/task/${b.number}`}
                title={b.via === "parent" ? `#${b.number}（主任務掛的）` : `#${b.number}`}
              >
                #{b.number}
              </a>
            </span>
          </Fragment>
        ))}
        {rest.length > 0 ? (
          <span className="mc-more" data-more="" title={rest.map((b) => `#${b.number} ${stateText(b.state)}`).join(" ")}>
            {" "}
            ＋{rest.length}
          </span>
        ) : null}
      </span>
    </span>
  );
}

// 產線圖框裡的任務卡。整張是連到詳細頁的連結。
// 左邊 4px 色條是等級（還沒分級是虛線色條，不再有圖示）；第一行：狀態圖示、#編號、等待時間；第二行是標題（Mantine truncate 一行截斷，Tooltip 顯示 #編號 標題 全文）。
// view 是這一筆排隊任務的分類（classifyQueued）：等待中的多一行「等待中 #N」，擋住者的編號是連結，
// 所以等待中的卡片外層不是 <a>（連結不能套連結），主體仍是連到這一筆的連結。
// 待裁決的卡片多一行來源，只用固定站名。
export function MapCard({
  task,
  now,
  flash = false,
  view,
  relations = { phase: "loading" },
  auto = false,
}: {
  task: Task;
  now: string;
  flash?: boolean;
  // 這一筆在等人而且是自動決定（taskHandling 判的，呼叫端算）。要畫「自動」標記。
  auto?: boolean;
  view?: BlockView | undefined;
  relations?: RelationsInput;
}): ReactNode {
  const place = task.place;
  const level = task.severity.level ?? "unrated";
  const levelName = task.severity.level === null ? "還沒分級" : SEVERITY[task.severity.level].name;
  const full = task.title.trim() === "" ? `#${task.number}` : `#${task.number} ${task.title}`;
  const shown = cardState(task, view);
  const suffix = shown === "holding" ? "，等待中" : shown === "unlinked" ? "，關聯未知" : "";
  const sub = useSubtask(task);
  const note = sub.of === null ? "" : `，${ofNote(sub.of)}`;
  const label = `${full}，${levelName}${suffix}${note}`;
  const source = place?.box === "待裁決" ? sourceText(task) : null;
  const className = `map-card ${BAR[level]}${place === null ? "" : ` ${place.state}`}${flash ? " flash" : ""}`;
  const flashAttr = flash ? { "data-flash": "" } : {};

  const body = (
    <>
      <span className="mc-head">
        {shown === null ? null : <StateIcon state={shown} compact />}
        <Code className="mc-no" fz="xs" bg="transparent" px={0}>
          #{task.number}
        </Code>
        {sub.of === null ? null : <OfParent of={sub.of} link={false} />}
        {place?.state === "waiting" ? (
          <span className={`mc-age tabular-nums age-${ageOf(now, place.since).tone}`}>{ageShort(now, place.since)}</span>
        ) : null}
        {auto ? <HandlingNote handling="auto" label={HANDLING_NAME.auto} /> : null}
      </span>
      <Tooltip label={label}>
        <Text span truncate miw={0} fz={13} data-title="">
          {sub.shown}
        </Text>
      </Tooltip>
    </>
  );
  const sourceLine = source === null ? null : (
    <span className="mc-source" data-source="">
      {source}
    </span>
  );

  if (view?.kind === "waiting") {
    return (
      <div className={`${className} holding`} {...flashAttr}>
        <a className="mc-main" href={taskHref(task)} aria-label={label}>
          {body}
        </a>
        <Waiting view={view} />
      </div>
    );
  }
  return (
    <a className={className} {...flashAttr} href={taskHref(task)} aria-label={label}>
      {body}
      {view?.kind === "unknown" || view?.kind === "pending" ? (
        <span className="mc-block" data-block={view.kind}>
          {unknownNote(view, relations)}
        </span>
      ) : null}
      {sourceLine}
    </a>
  );
}
