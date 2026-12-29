import { Code, Group, Text, Tooltip, UnstyledButton } from "@mantine/core";
import { useReducedMotion } from "@mantine/hooks";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { HelpButton } from "../help/HelpButton.tsx";
import { HELP_RETURN_ATTR } from "../help/HelpProvider.tsx";
import { Icon } from "../icons/Icon.tsx";
import { SeverityMajor } from "../icons/index.ts";
import { StationName } from "../icons/StationName.tsx";
import { OfParent, ofNote, useSubtask } from "../relations/SubtaskContext.tsx";
import { HANDLING_NAME, HandlingNote } from "../state/AutoMark.tsx";
import { CHECKING_ROW, QueueCheckChip } from "../state/QueueCheckChip.tsx";
import { Skel } from "../skeleton/Skel.tsx";
import { StateIcon } from "../state/StateIcon.tsx";
import type { Card, CellKey, MachinePart } from "./cells.ts";
import styles from "./StatusCard.module.css";
import { CAROUSEL_SPAN, useCarousel } from "./useCarousel.ts";

// 一張卡：上段（標籤、數字、圖示）、分隔線、下段（一次兩筆）。
// 上段與卡的空白處不是連結；只有下段那兩列是 <a href>，點了只改 hash，不送請求。
// 換筆只改這裡的 React state，不呼叫任何 API。

// 問號讀的區塊名，與 CONTEXT.md 區塊說明的條目一一對上。
// block 要寫成字面字串，覆蓋測試靠掃字面值。
function help(key: CellKey): ReactNode {
  switch (key) {
    case "waiting":
      return <HelpButton block="待決定" />;
    case "major":
      return <HelpButton block="重大與重要" />;
    case "running":
      return <HelpButton block="進行中" />;
    case "queued":
      return <HelpButton block="待派工與等待中" />;
  }
}

function glyph(key: CellKey): ReactNode {
  switch (key) {
    case "waiting":
    case "running":
    case "queued":
      return <StateIcon state={key} compact />;
    case "major":
      return <Icon of={SeverityMajor} label="重大" />;
  }
}

function Empty({ card }: { card: Card }): ReactNode {
  // 讀取失敗不畫成空狀態：failed 先判，即使讀得到的筆數是 0。
  if (card.failed) return <Text fz={13} c="red.6">讀取失敗</Text>;
  if (card.loading === true) {
    return (
      <div role="status" aria-label="讀取中" data-loading="">
        <Skel shape="pill" w="70%" h={13} />
      </div>
    );
  }
  if (card.count === 0) return <Text fz={13} c="dimmed">沒有任務</Text>;
  if (card.key === "queued" && card.blocked > 0 && !card.blockedPending) return <Text fz={13} c="dimmed">沒有待派工的任務</Text>;
  return <Text fz={13} c="dimmed">沒有可顯示的時間</Text>;
}

// 膠囊裡的字。重大與重要卡的項目帶 mark：框名配框的圖示，「決定」配待決定的圖示，沒位置不畫圖示。
function pillOf(item: Card["items"][number]): ReactNode {
  const mark = item.mark;
  if (mark === undefined || mark === null) return item.pill;
  if (mark.kind === "box") return <StationName box={mark.box} />;
  return (
    <span className="station-name">
      <StateIcon state="waiting" compact />
      <span className="station-name-text">{item.pill}</span>
    </span>
  );
}

// 下段的一列。hook 在這裡面，所以兩列各自讀自己那一筆的子任務關係。
function ItemRow({ item, animate }: { item: Card["items"][number]; animate: boolean }): ReactNode {
  const sub = useSubtask({ number: item.number, title: item.title ?? "" });
  return (
    <a className={["status-item", animate ? "is-enter" : "", item.checking === true ? CHECKING_ROW : ""].filter(Boolean).join(" ")} href={item.href}>
      <span className={item.alert ? "status-pill is-alert" : "status-pill"}>{pillOf(item)}</span>
      <Code fz="xs" className="status-no">
        #{item.number}
      </Code>
      {sub.of === null ? null : <OfParent of={sub.of} link={false} />}
      {item.title === null ? null : (
        <Tooltip label={sub.of === null ? item.title : `${item.title}（${ofNote(sub.of)}）`} multiline maw={360}>
          <Text span truncate="end" fz={13} className="status-title">
            {sub.shown}
          </Text>
        </Tooltip>
      )}
      {item.checking === true ? <QueueCheckChip /> : null}
      {item.auto === true ? <HandlingNote handling="auto" label={HANDLING_NAME.auto} /> : null}
    </a>
  );
}

// 有輔機時的那一行：「比平常久 N」之後一台一段，用「・」分開。分隔點跟在前一段後面，紅字不含它。
function machineLine(slow: ReactNode, machines: MachinePart[]): ReactNode {
  const parts = [
    ...(slow === null ? [] : [{ key: "slow", body: slow, bad: false }]),
    ...machines.map((m) => ({ key: m.key, body: m.text, bad: m.bad })),
  ];
  return (
    <div className={`status-extra ${styles.line}`} data-extra="">
      {parts.map((p, i) => (
        <span key={p.key} className={`num-tabular ${styles.part}`}>
          {p.bad ? (
            <span className={styles.lost} data-lost="">
              {p.body}
            </span>
          ) : (
            p.body
          )}
          {i < parts.length - 1 ? "・" : null}
        </span>
      ))}
    </div>
  );
}

// 筆數下方的補充一行，只寫數字與每一台的情況。待決定卡有自己的 handling 那一行，不在這裡。
// 整行不畫：沒有輔機而進行中讀取失敗。
function extra(card: Card): ReactNode {
  const num = (n: number, attr: string): ReactNode => (
    <span className="num-tabular" {...{ [attr]: "" }}>
      {n}
    </span>
  );
  switch (card.key) {
    case "major":
      if (card.severity === undefined) return null;
      return (
        <div className="status-extra" data-extra="">
          重大 {num(card.severity.major, "data-major")}・重要 {num(card.severity.important, "data-important")}
        </div>
      );
    case "running": {
      const slow =
        card.failed || card.slow === undefined || card.slow === null ? null : <>比平常久 {num(card.slow, "data-slow")}</>;
      if (card.machines !== undefined) return machineLine(slow, card.machines);
      if (slow === null) return null;
      return (
        <div className="status-extra" data-extra="">
          {slow}
        </div>
      );
    }
    case "queued":
      if (card.blockedPending) {
        return (
          <div className="status-extra" data-extra="">
            待派工 {num(card.queuedFree, "data-free")}・
            <span role="status" aria-label="讀取中" data-loading="">
              <Skel shape="pill" w={48} h={12} />
            </span>
          </div>
        );
      }
      return (
        <div className="status-extra" data-extra="">
          待派工 {num(card.queuedFree, "data-free")}・等待中 {num(card.blocked, "data-blocked")}
          {card.blockedUnknown === undefined || card.blockedUnknown === 0 ? null : (
            <>
              ・關聯未知 {num(card.blockedUnknown, "data-unknown")}
            </>
          )}
        </div>
      );
    default:
      return null;
  }
}

// 範圍：「1–2」或最後一組只有一筆的「7」。
function rangeOf(index: number, span: number): string {
  return span >= 2 ? `${index + 1}–${index + span}` : `${index + 1}`;
}

export function StatusCard({ card, lessSpecs = false }: { card: Card; lessSpecs?: boolean }): ReactNode {
  const reduced = useReducedMotion();
  const numbers = card.items.map((i) => i.number);
  const { index, span, pause, resume, next } = useCarousel(numbers, reduced);
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  useEffect(() => {
    if (hover || focus) pause();
    else resume();
  }, [hover, focus, pause, resume]);

  // 第一次畫出來不滑，換筆才滑。
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
  }, []);

  const group = card.items.slice(index, index + span);
  const total = card.items.length;
  const pos = `${rangeOf(index, span)}/${total}`;
  const alert = card.items.some((i) => i.alert);
  // 待決定卡有親自決定的任務：筆數與「親自決定」的數字改成待決定的代表色。
  const ownerHot = card.key === "waiting" && card.handling !== undefined && card.handling.owner > 0;
  // 筆數是 0 但清單有東西（只有合併佇列還沒定的那幾筆）不變淡。
  const faded = card.count === 0 && card.items.length === 0 && !card.blockedPending;
  const cls = ["status-card", `is-${card.key}`, faded ? "is-zero" : ""].filter(Boolean).join(" ");

  return (
    <div
      data-cell={card.key}
      className={cls}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onFocus={(e) => {
        // 關掉說明時程式送回問號的焦點，不算使用者把焦點移進卡。
        if (e.target instanceof Element && e.target.hasAttribute(HELP_RETURN_ATTR)) return;
        setFocus(true);
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocus(false);
      }}
    >
      <div className="status-top">
        <div className={card.machines === undefined ? undefined : styles.text}>
          <div className="status-head">
            <Text fz="xs" fw={500} c="dimmed">
              {card.label}
            </Text>
            {card.key === "waiting" && lessSpecs ? <span className="count-warn">可能少算</span> : null}
            {help(card.key)}
          </div>
          <Group gap={4} align="baseline" wrap={card.key === "queued" ? "wrap" : "nowrap"}>
            <Text fz={24} fw={700} className={ownerHot ? "num-tabular is-owner" : "num-tabular"} c={alert ? "red.6" : undefined} data-count="">
              {card.count}
            </Text>
            {card.max === null ? null : (
              <Text fz="xs" c="dimmed" className="num-tabular" data-max="">
                /{card.max}
              </Text>
            )}
            <Text fz="xs" c="dimmed">
              筆
            </Text>
          </Group>
          {extra(card)}
          {card.handling === undefined ? null : (
            <div className="status-handling" data-handling="">
              {HANDLING_NAME.owner} <span className={ownerHot ? "num-tabular is-owner" : "num-tabular"} data-owner="">{card.handling.owner}</span>
              ・{HANDLING_NAME.parked} <span className="num-tabular" data-parked="">{card.handling.parked}</span>
              ・{HANDLING_NAME.auto} <span className="num-tabular" data-auto="">{card.handling.auto}</span>
            </div>
          )}
        </div>
        <span className="status-icon">{glyph(card.key)}</span>
      </div>
      <hr className="status-divider" />
      {group.length === 0 ? (
        <div className="status-lower" data-empty="">
          <Empty card={card} />
        </div>
      ) : (
        <div className="status-lower" role="group" aria-label={`第 ${rangeOf(index, span)} 筆，共 ${total} 筆`}>
          <div className="status-rows">
            {group.map((item) => (
              <ItemRow key={item.number} item={item} animate={mounted.current} />
            ))}
            {/* 最後一組只有一筆：第二列留空，高度不變。 */}
            {group.length < 2 ? <div className="status-item is-blank" data-blank="" aria-hidden="true" /> : null}
          </div>
          {total > CAROUSEL_SPAN ? (
            reduced ? (
              <>
                <UnstyledButton type="button" className="status-pos" aria-label="換下一組" onClick={next}>
                  {pos}
                </UnstyledButton>
                <UnstyledButton type="button" className="status-next" aria-label="換下一組" onClick={next}>
                  ›
                </UnstyledButton>
              </>
            ) : (
              <span className="status-pos">{pos}</span>
            )
          ) : null}
        </div>
      )}
    </div>
  );
}
