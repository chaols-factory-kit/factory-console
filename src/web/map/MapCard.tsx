import { Code, Text, Tooltip, UnstyledButton } from "@mantine/core";
import { Fragment, type ReactNode } from "react";
import type { FamilyMark } from "../../shared/family.ts";
import { isParked, isQueueChecking } from "../../shared/handling.ts";
import type { Task } from "../../shared/model.ts";
import { shipText } from "../../shared/ship.ts";
import { waitingLine, waitingTitle } from "../../shared/waitingLine.ts";
import { Icon } from "../icons/Icon.tsx";
import { Family } from "../icons/index.ts";
import { SEVERITY, type SeverityLevel } from "../../shared/severity.ts";
import { BLOCKERS_SHOWN, type BlockView, type RelationsInput, sourceText } from "../../shared/waiting-on.ts";
import { OfParent, ofNote, useSubtask } from "../relations/SubtaskContext.tsx";
import { ageOf, ageShort } from "../state/AgeBadge.tsx";
import { HANDLING_NAME, HandlingNote } from "../state/AutoMark.tsx";
import { QueueCheckChip } from "../state/QueueCheckChip.tsx";
import { StateIcon, stateText } from "../state/StateIcon.tsx";
import { cardState, isMerging } from "./cardState.ts";
import { Skel } from "../skeleton/Skel.tsx";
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

// 家族標記：卡片上是一個字，螢幕報讀讀完整的意思。固定文字。
const MARK_TEXT: Record<FamilyMark, string> = { parent: "父", child: "子", sibling: "兄" };
const MARK_READING: Record<FamilyMark, string> = { parent: "主任務", child: "子任務", sibling: "同一個主任務的其他子任務" };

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

// 母任務在等子任務：同一行 mc-block。每筆子任務有狀態圖示與連結，停在待裁決的那一筆旁邊不另寫字（狀態圖示已表示在等廠主；來源看那一筆自己的卡片）。
// 母任務自己仍是等待中，不因此算成等廠主。超過 BLOCKERS_SHOWN 筆的部分是「另 N 筆」。
function Children({ view }: { view: Extract<BlockView, { kind: "children" }> }): ReactNode {
  return (
    <span className="mc-block" data-block="children">
      <span className="mc-block-text">
        等待子任務{" "}
        {view.open.map((c, i) => (
          <Fragment key={c.number}>
            {i > 0 ? " " : null}
            <span className="mc-blocker-item">
              <StateIcon state={c.state} compact />
              <a className="mc-blocker" href={`#/task/${c.number}`} title={`#${c.number} ${stateText(c.state)}`}>
                #{c.number}
              </a>
            </span>
          </Fragment>
        ))}
        {view.more > 0 ? (
          <span className="mc-more" data-more="">
            {" "}
            另 {view.more} 筆
          </span>
        ) : null}
      </span>
    </span>
  );
}

// 補開與等合併是固定字，沒有連結。
function parentNote(view: BlockView): string | null {
  if (view.kind === "spawning") return `等待規格站補開子任務 ${view.got}/${view.blocks}`;
  if (view.kind === "merging") return "子任務都關了，等合併";
  return null;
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
  hasFamily = false,
  pressed = false,
  familyMark,
  dimmed = false,
  onFamily,
}: {
  task: Task;
  now: string;
  flash?: boolean;
  // 這一筆有主任務或子任務（familyOf 不是 null）：右上角畫 icon。
  hasFamily?: boolean;
  // 這一筆就是被點的那張：icon 呈按下狀態。
  pressed?: boolean;
  // 相對於被點的那張，這一筆是父、子還是兄。
  familyMark?: FamilyMark | undefined;
  // 有標出家族，而這一筆不在家族裡。
  dimmed?: boolean;
  onFamily?: (number: number) => void;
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
  const stage = place?.box === "規格" ? (place.spec_stage ?? null) : null;
  // 畫面上只寫標籤，框名已經是「規格」；報讀與提示照舊帶「規格：」，聽的人看不到外面的框。
  const stageText = stage;
  // 合併過、還沒關的：卡片寫上線到哪。
  const ship = shipText(place);
  const label = `${full}，${levelName}${suffix}${note}${stage === null ? "" : `，規格：${stage}`}${ship === null ? "" : `，${ship}`}`;
  const source = place?.box === "待裁決" ? sourceText(task) : null;
  const className = `map-card ${BAR[level]}${place === null ? "" : ` ${place.state}`}${flash ? " flash" : ""}${dimmed ? " fam-dim" : ""}${hasFamily ? " has-fam" : ""}`;
  const flashAttr = flash ? { "data-flash": "" } : {};
  // 第三行：自動或要動手的卡才有，字由 waitingLine 給。等上線、上線中沒有那一行，寫上線到哪。
  const waitingHandling = auto ? "auto" : isParked(task) ? "parked" : "owner";
  // 合併佇列還沒定的不寫第三行：它可能已經在合併，不叫廠主動手。
  const checking = isQueueChecking(task);
  const waiting = checking ? null : (waitingLine(task, waitingHandling) ?? ship);
  const waitingHint = waitingTitle(task, waitingHandling);

  const body = (
    <>
      <span className="mc-head">
        {shown === null ? null : <StateIcon state={shown} compact text={ship} />}
        <Code className="mc-no" fz="xs" bg="transparent" px={0}>
          #{task.number}
        </Code>
        {familyMark === undefined ? null : (
          <span className="fam-mark" aria-label={MARK_READING[familyMark]}>
            {MARK_TEXT[familyMark]}
          </span>
        )}
        {sub.of === null ? null : <OfParent of={sub.of} link={false} />}
        {place?.state === "waiting" && place.box !== "異常" ? (
          <span className={`mc-age tabular-nums age-${ageOf(now, place.since).tone}`}>{ageShort(now, place.since)}</span>
        ) : null}
        {auto ? <HandlingNote handling="auto" label={HANDLING_NAME.auto} /> : null}
      </span>
      <Tooltip label={label}>
        <Text span truncate miw={0} fz={13} data-title="">
          {sub.shown}
        </Text>
      </Tooltip>
      {isMerging(task) ? (
        <span className="mc-merging" data-merging="">
          合併中
        </span>
      ) : null}
      {checking ? <QueueCheckChip /> : null}
      {waiting === null ? null : (
        <span className="mc-waiting-line" data-waiting-line="" {...(waitingHint === undefined ? {} : { title: waitingHint })}>
          {waiting}
        </span>
      )}
    </>
  );
  const sourceLine =
    source !== null ? (
      <span className="mc-source" data-source="">
        {source}
      </span>
    ) : stageText !== null ? (
      <span className="mc-stage" data-stage="">
        {stageText}
      </span>
    ) : null;

  // 按鈕不能放在連結裡：有 icon 的卡片外層是 div，主體 a.mc-main，按鈕是它的兄弟。
  const famButton = hasFamily ? (
    <UnstyledButton type="button" className="fam-btn" aria-label={`標出 #${task.number} 的家族`} aria-pressed={pressed} onClick={() => onFamily?.(task.number)}>
      <Icon of={Family} size={14} />
    </UnstyledButton>
  ) : null;
  const note2 = view === undefined ? null : parentNote(view);
  const unknownLine =
    view?.kind === "unknown" || view?.kind === "pending" ? (
      <span className="mc-block" data-block={view.kind}>
        {view.kind === "pending" ? (
          <span role="status" aria-label="讀取中">
            <Skel shape="pill" w={72} h={12} />
          </span>
        ) : (
          unknownNote(view, relations)
        )}
      </span>
    ) : note2 !== null && view !== undefined ? (
      <span className="mc-block" data-block={view.kind}>
        {note2}
      </span>
    ) : null;

  if (view?.kind === "waiting" || view?.kind === "children") {
    return (
      <div className={`${className} holding`} {...flashAttr}>
        <a className="mc-main" href={taskHref(task)} aria-label={label}>
          {body}
        </a>
        {view.kind === "waiting" ? <Waiting view={view} /> : <Children view={view} />}
        {famButton}
      </div>
    );
  }
  if (hasFamily) {
    return (
      <div className={className} {...flashAttr}>
        <a className="mc-main" href={taskHref(task)} aria-label={label}>
          {body}
        </a>
        {unknownLine}
        {sourceLine}
        {famButton}
      </div>
    );
  }
  return (
    <a className={className} {...flashAttr} href={taskHref(task)} aria-label={label}>
      {body}
      {unknownLine}
      {sourceLine}
    </a>
  );
}
