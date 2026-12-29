import { Code, Text, Tooltip, UnstyledButton } from "@mantine/core";
import { Fragment, type ReactNode } from "react";
import type { FamilyMark } from "../../shared/family.ts";
import type { Task } from "../../shared/model.ts";
import { Icon } from "../icons/Icon.tsx";
import { Family } from "../icons/index.ts";
import type { SeverityLevel } from "../../shared/severity.ts";
import { BLOCKERS_SHOWN, type BlockView, type RelationsInput } from "../../shared/waiting-on.ts";
import { useMachinesContext } from "../machines/MachinesContext.tsx";
import { OfParent, ofNote, useSubtask, useSubtaskContext } from "../relations/SubtaskContext.tsx";
import { ageOf, ageShort } from "../state/AgeBadge.tsx";
import { HANDLING_NAME, HandlingNote } from "../state/AutoMark.tsx";
import { QueueCheckChip } from "../state/QueueCheckChip.tsx";
import { StateIcon, stateText } from "../state/StateIcon.tsx";
import { Skel } from "../skeleton/Skel.tsx";
import { cardFacts, type CardFacts, type CardRef, NOTE_LABEL } from "./cardFacts.ts";
import styles from "./MapCard.module.css";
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

function Waiting({ blockers }: { blockers: CardRef[] }): ReactNode {
  const shown = blockers.slice(0, BLOCKERS_SHOWN);
  const rest = blockers.slice(BLOCKERS_SHOWN);
  return (
    <span className="mc-block" data-block="waiting" data-fact="blockers">
      <span className="mc-block-text">
        {NOTE_LABEL.blockers}{" "}
        {shown.map((b, i) => (
          <Fragment key={b.number}>
            {i > 0 ? " " : null}
            <span className="mc-blocker-item">
              <StateIcon state={b.state} compact />
              <a className="mc-blocker" href={`#/task/${b.number}`} title={b.title}>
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
function Children({ items }: { items: NonNullable<CardFacts["children"]> }): ReactNode {
  return (
    <span className="mc-block" data-block="children" data-fact="children">
      <span className="mc-block-text">
        {NOTE_LABEL.children}{" "}
        {items.shown.map((c, i) => (
          <Fragment key={c.number}>
            {i > 0 ? " " : null}
            <span className="mc-blocker-item">
              <StateIcon state={c.state} compact />
              <a className="mc-blocker" href={`#/task/${c.number}`} title={c.title}>
                #{c.number}
              </a>
            </span>
          </Fragment>
        ))}
        {items.more > 0 ? (
          <span className="mc-more" data-more="">
            {" "}
            另 {items.more} 筆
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
// 卡上講的事一律從 cardFacts 拿，這裡只讀任務的編號；帶資訊的元素掛 data-fact（cardParity.test.tsx 守著）。
export function MapCard({
  task,
  now,
  flash = false,
  view,
  relations = { phase: "loading" },
  auto = false,
  sent = false,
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
  // 這一筆的決定已經送出（useHeld，呼叫端算）：畫灰卡。
  sent?: boolean;
  view?: BlockView | undefined;
  relations?: RelationsInput;
}): ReactNode {
  const sub = useSubtask(task);
  const { index: titles } = useSubtaskContext();
  const machines = useMachinesContext();
  const facts = cardFacts(task, { view, relations, auto, sub, titles, machines });
  const { number, ship, stage, reason } = facts;
  const shown = facts.state.icon;
  const of = facts.title.of;
  const full = facts.title.full.trim() === "" ? `#${number}` : `#${number} ${facts.title.full}`;
  const suffix = shown === "holding" ? "，等待中" : shown === "unlinked" ? "，關聯未知" : "";
  const note = of === null ? "" : `，${ofNote(of)}`;
  // 畫面上只寫標籤，框名已經是「規格」；報讀與提示照舊帶「規格：」，聽的人看不到外面的框。
  const label = `${full}，${facts.severity.name}${suffix}${note}${stage === null ? "" : `，規格：${stage}`}${ship === null ? "" : `，${ship}`}${facts.machine === null ? "" : `，${facts.machine}`}`;
  const className = `map-card ${BAR[facts.severity.level ?? "unrated"]}${facts.state.place === null ? "" : ` ${facts.state.place}`}${flash ? " flash" : ""}${dimmed ? " fam-dim" : ""}${hasFamily ? " has-fam" : ""}`;
  const flashAttr = flash ? { "data-flash": "" } : {};

  // 灰卡（specs/sent-card-map/design.md 第 6 節 B2）：沒有連結與按鈕，只畫狀態圖示、編號、of #N、「已送出」與標題。
  // 重新派工已送出看任務上的標籤，按鈕鎖放手了也照畫（specs/next-decision-all-sends/design.md 第 6 節 E）。
  if (sent || facts.rerunQueued) {
    return (
      <div className={`map-card map-card-sent ${BAR[facts.severity.level ?? "unrated"]}${dimmed ? " fam-dim" : ""}`} aria-disabled="true" data-sent="">
        <span className="mc-head">
          {shown === null ? null : <StateIcon state={shown} compact text={ship} fact="state" />}
          <Code className="mc-no" fz="xs" bg="transparent" px={0} data-fact="title">
            #{number}
          </Code>
          {of === null ? null : <OfParent of={of} link={false} fact="parent" />}
          <span className="waiting-sent-tag" data-fact="state">
            已送出
          </span>
        </span>
        <Text span truncate miw={0} fz={13} data-title="" data-fact="title">
          {facts.title.shown}
        </Text>
      </div>
    );
  }

  const body = (
    <>
      <span className="mc-head">
        {shown === null ? null : <StateIcon state={shown} compact text={ship} fact="state" />}
        <Code className="mc-no" fz="xs" bg="transparent" px={0} data-fact="title">
          #{number}
        </Code>
        {familyMark === undefined ? null : (
          <span className="fam-mark" aria-label={MARK_READING[familyMark]}>
            {MARK_TEXT[familyMark]}
          </span>
        )}
        {of === null ? null : <OfParent of={of} link={false} fact="parent" />}
        {facts.age === null ? null : (
          <span className={`mc-age tabular-nums age-${ageOf(now, facts.age.since).tone}`} data-fact="age">
            {ageShort(now, facts.age.since)}
          </span>
        )}
        {facts.auto ? <HandlingNote handling="auto" label={HANDLING_NAME.auto} fact="auto" /> : null}
      </span>
      <Tooltip label={label}>
        <Text span truncate miw={0} fz={13} data-title="" data-fact="title">
          {facts.title.shown}
        </Text>
      </Tooltip>
      {facts.merging ? (
        <span className="mc-merging" data-fact="merging" data-merging="">
          合併中
        </span>
      ) : null}
      {facts.machine === null ? null : (
        <span className={styles.lost} data-fact="machine" data-lost="">
          {facts.machine}
        </span>
      )}
      {facts.checking ? <QueueCheckChip fact="checking" /> : null}
      {reason === null ? null : (
        <span className="mc-waiting-line" data-waiting-line="" data-fact={reason.onState ? "state" : "reason"} {...(reason.hint === undefined ? {} : { title: reason.hint })}>
          {reason.text}
        </span>
      )}
    </>
  );
  const sourceLine =
    facts.source !== null ? (
      <span className="mc-source" data-source="" data-fact="source">
        {facts.source.line}
      </span>
    ) : stage !== null ? (
      <span className="mc-stage" data-stage="" data-fact="stage">
        {stage}
      </span>
    ) : null;

  // 按鈕不能放在連結裡：有 icon 的卡片外層是 div，主體 a.mc-main，按鈕是它的兄弟。
  const famButton = hasFamily ? (
    <UnstyledButton type="button" className="fam-btn" aria-label={`標出 #${number} 的家族`} aria-pressed={pressed} onClick={() => onFamily?.(number)}>
      <Icon of={Family} size={14} />
    </UnstyledButton>
  ) : null;
  const unread = facts.relations?.onMap === true ? facts.relations : null;
  const unknownLine =
    unread !== null ? (
      <span className="mc-block" data-block={unread.state === "pending" ? "pending" : "unknown"} data-fact="relations">
        {unread.state === "pending" ? (
          <span role="status" aria-label="讀取中">
            <Skel shape="pill" w={72} h={12} />
          </span>
        ) : (
          unread.line
        )}
      </span>
    ) : facts.progress !== null && view !== undefined ? (
      <span className="mc-block" data-block={view.kind} data-fact="progress">
        {facts.progress.line}
      </span>
    ) : null;

  if (facts.blockers !== null || facts.children !== null) {
    return (
      <div className={`${className} holding`} {...flashAttr}>
        <a className="mc-main" href={taskHref(task)} aria-label={label}>
          {body}
        </a>
        {facts.blockers !== null ? <Waiting blockers={facts.blockers} /> : null}
        {facts.children !== null ? <Children items={facts.children} /> : null}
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
