import { Checkbox, TextInput, UnstyledButton } from "@mantine/core";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Icon } from "../icons/Icon.tsx";
import { Calendar, GoTo } from "../icons/index.ts";
import { Skel } from "../skeleton/Skel.tsx";
import classes from "./lists.module.css";
import { dayAt, rangeText, type Interval, type Preset, type Span, type TimeSelection } from "./time.ts";

// 時段列與自訂起訖。規則見 specs/lists-unified/design.md 6.4。時段由各頁記，自訂裡填的字只活在這裡。

const PRESETS: [Preset, string][] = [
  ["1h", "1 小時"],
  ["3h", "3 小時"],
  ["8h", "8 小時"],
  ["24h", "24 小時"],
  ["48h", "48 小時"],
  ["7d", "7 天"],
  ["30d", "30 天"],
  ["all", "全部"],
];

// 起點還不知道。"blank"：讀取中還沒滿 0.3 秒，占位塊的位置留著但看不到；true：畫占位塊。
type UnknownFrom = boolean | "blank";

// 起訖的字，中間是箭頭。已完成頁圖上方的「…完成」也用它。起點還不知道時那一端是占位塊。
export function RangeText({ interval, unknownFrom }: { interval: Interval; unknownFrom?: UnknownFrom }): ReactNode {
  const { from, to } = rangeText(interval);
  return (
    <>
      {unknownFrom ? (
        // 兩種樣子是同一個元素，只差看不看得到，換過去時後面的字不會動
        <span className={unknownFrom === "blank" ? classes.blank : undefined}>
          <Skel w={70} h="1em" />
        </span>
      ) : (
        from
      )}{" "}
      <span className={classes.arrow}><Icon of={GoTo} size={14} label="到" /></span> {to}
    </>
  );
}

// datetime-local 的值：本機時間，到分鐘。
function local(ms: number): string {
  const d = new Date(ms);
  const p = (n: number): string => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

interface Draft {
  from: string;
  to: string;
  toNow: boolean;
  // 起訖鈕離時段列左邊多遠：電腦版的自訂對齊它
  left: number;
}

interface Props {
  selection: TimeSelection;
  interval: Interval;
  now: number;
  // 「全部」的起點要讀完才知道。占位塊要等滿 0.3 秒，之前給 "blank"
  unknownFrom?: UnknownFrom;
  // 各頁清掉 custom 與 zoom
  onPreset: (preset: Preset) => void;
  // 各頁清掉 zoom
  onCustom: (span: Span) => void;
}

export function TimeBar({ selection, interval, now, unknownFrom, onPreset, onCustom }: Props): ReactNode {
  const [draft, setDraft] = useState<Draft | null>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const first = useRef<HTMLInputElement>(null);
  const picked = selection.custom !== null || selection.zoom !== null;
  const open = draft !== null;
  const { from, to } = rangeText(interval);

  useEffect(() => {
    if (open) first.current?.focus();
  }, [open]);

  const close = (): void => {
    setDraft(null);
    toggle.current?.focus();
  };
  // start 是 null：開始欄留空
  const fill = (start: number | null, end: number, toNow: boolean): void => {
    setDraft({ from: start === null ? "" : local(start), to: local(end), toNow, left: toggle.current?.offsetLeft ?? 0 });
  };

  const start = draft === null ? Number.NaN : Date.parse(draft.from);
  const end = draft === null ? Number.NaN : draft.toNow ? now : Date.parse(draft.to);
  const error =
    Number.isNaN(start) || Number.isNaN(end) ? "日期時間沒填完" : start >= end ? "開始要早於結束" : end > now ? "結束不能晚於現在" : null;

  return (
    <div className={classes.when}>
      <div className={classes.seg} role="group" aria-label="時段">
        {PRESETS.map(([preset, label]) => (
          <UnstyledButton
            key={preset}
            type="button"
            className={`${classes.control} ${classes.segment}`}
            aria-pressed={!picked && selection.preset === preset}
            onClick={() => {
              setDraft(null);
              onPreset(preset);
            }}
          >
            {label}
          </UnstyledButton>
        ))}
      </div>
      <UnstyledButton
        ref={toggle}
        type="button"
        className={`${classes.control} ${classes.rangeButton}`}
        data-on={picked ? true : undefined}
        aria-expanded={open}
        aria-label={`自訂時段，現在是 ${unknownFrom ? "讀取中" : from} 到 ${to}`}
        onClick={() => {
          if (open) setDraft(null);
          // 起點還不知道就不填，不寫一個假的
          else fill(unknownFrom ? null : interval.from, interval.to, interval.live);
        }}
      >
        <Icon of={Calendar} />
        <span>
          <RangeText interval={interval} unknownFrom={unknownFrom} />
        </span>
      </UnstyledButton>
      {draft !== null ? (
        <div
          className={classes.panel}
          style={{ "--range-left": `${draft.left}px` } as CSSProperties}
          role="group"
          aria-label="自訂時段"
          onKeyDown={(e) => {
            if (e.key !== "Escape") return;
            e.preventDefault();
            e.stopPropagation();
            close();
          }}
        >
          <TextInput
            ref={first}
            type="datetime-local"
            classNames={{ root: classes.fieldRow, label: classes.fieldLabel, wrapper: classes.fieldWrapper, input: classes.field }}
            radius={8}
            label="開始"
            max={local(now)}
            value={draft.from}
            onChange={(e) => setDraft({ ...draft, from: e.currentTarget.value })}
          />
          <TextInput
            type="datetime-local"
            classNames={{ root: classes.fieldRow, label: classes.fieldLabel, wrapper: classes.fieldWrapper, input: classes.field }}
            radius={8}
            label="結束"
            max={local(now)}
            disabled={draft.toNow}
            value={draft.toNow ? local(now) : draft.to}
            onChange={(e) => setDraft({ ...draft, to: e.currentTarget.value })}
          />
          <Checkbox
            classNames={{ root: classes.toNow }}
            label="到現在"
            checked={draft.toNow}
            // 取消打勾：結束欄留在剛剛看到的「現在」
            onChange={(e) => setDraft({ ...draft, toNow: e.currentTarget.checked, to: draft.toNow ? local(now) : draft.to })}
          />
          <div className={classes.quick}>
            快速填入
            <UnstyledButton type="button" className={`${classes.control} ${classes.fill}`} onClick={() => fill(dayAt(now, 0), now, true)}>
              今天
            </UnstyledButton>
            <UnstyledButton type="button" className={`${classes.control} ${classes.fill}`} onClick={() => fill(dayAt(now, -1), dayAt(now, 0), false)}>
              昨天
            </UnstyledButton>
          </div>
          <div className={classes.foot}>
            <span className={classes.error} role="alert">
              {error}
            </span>
            <UnstyledButton type="button" className={`${classes.control} ${classes.action}`} onClick={close}>
              取消
            </UnstyledButton>
            <UnstyledButton
              type="button"
              className={`${classes.control} ${classes.action} ${classes.apply}`}
              disabled={error !== null}
              onClick={() => {
                onCustom({ from: start, to: draft.toNow ? null : end });
                close();
              }}
            >
              套用
            </UnstyledButton>
          </div>
        </div>
      ) : null}
    </div>
  );
}
