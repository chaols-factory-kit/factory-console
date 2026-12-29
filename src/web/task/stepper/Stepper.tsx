import { UnstyledButton } from "@mantine/core";
import { useEffect, useRef, type ReactNode } from "react";
import { Done, GoTo } from "../../icons/index.ts";
import { RunPlaceTag } from "../run/RunPlaceTag.tsx";
import { formatClock, formatElapsed, noteText, roundTimeText, type RoundTime, type StepTime, type TimeNote } from "./stepTime.ts";
import { useReveal } from "./RevealContext.ts";
import { useNow } from "./useNow.ts";
import { useOpenState } from "./useOpenState.ts";

// 任務頁中欄每一站共用的 stepper 骨架（middle-stepper 第 1 塊，design 6.1）。
// 只管外框：輪分隔線、一步一個標題與圓點、點標題展開收合。內容由呼叫的一側用 children 傳入。
// 畫面稿：docs/design/task-stepper/。

export type StepSpec = {
  key: string;
  title: string;
  state: "done" | "current";
  icon: ReactNode;
  children: ReactNode;
  defaultOpen?: boolean;
  time?: StepTime;
  // 右欄用來找這一步（只有「決定」那一步帶）。
  decisionKey?: string;
};

export type RoundSpec = { n: number; steps: StepSpec[]; time?: RoundTime };

export type { RoundTime, StepTime, TimeNote } from "./stepTime.ts";

const NO_KEYS: readonly string[] = [];
const stepKey = (n: number, key: string): string => `${n}-${key}`;

// 只有帶 since 的 note 與還在跑的輪才吃時鐘；其他不起計時器。
function NoteText({ note }: { note: TimeNote }): ReactNode {
  const now = useNow("since" in note);
  return noteText(note, now);
}

function RoundTimeLine({ time }: { time: RoundTime }): ReactNode {
  const now = useNow(time.running && time.from !== null);
  const t = roundTimeText(time, now);
  if (t === null) return null;
  return (
    <span className="stepper-round-time" data-stepper-round-time>
      <span>{t.start}</span>
      {t.end === null ? null : (
        <>
          <GoTo size={14} aria-hidden />
          <span>{t.end}</span>
        </>
      )}
      {t.total === "" ? null : <span>{t.total}</span>}
    </span>
  );
}

export function Stepper({ rounds, reveal: revealProp = null }: { rounds: RoundSpec[]; reveal?: string | null }): ReactNode {
  const fromPage = useReveal();
  const reveal = revealProp ?? fromPage;
  const last = rounds[rounds.length - 1];
  const lastStep = last?.steps[last.steps.length - 1];
  const lastKey = last && lastStep ? stepKey(last.n, lastStep.key) : null;
  const defaults = rounds.flatMap((r) => r.steps.filter((s) => s.defaultOpen).map((s) => stepKey(r.n, s.key)));
  const open = useOpenState(lastKey, defaults.length === 0 ? NO_KEYS : defaults);

  // reveal：指到的步驟若收著就展開，同一個值只做一次。找不到就不標記，等資料進來再找。
  const revealed = useRef<string | null>(null);
  const openStep = open.open;
  useEffect(() => {
    if (reveal === null) {
      revealed.current = null;
      return;
    }
    if (revealed.current === reveal) return;
    for (const r of rounds) {
      for (const s of r.steps) {
        const k = stepKey(r.n, s.key);
        if (reveal === k || reveal === s.decisionKey) {
          openStep(k);
          revealed.current = reveal;
          return;
        }
      }
    }
  }, [reveal, rounds, openStep]);

  if (rounds.length === 0) return null;

  return (
    <div className="stepper" role="list">
      {rounds.map((r) => (
        <div key={`round-${r.n}`} className="stepper-round-item" role="listitem">
          <div className="stepper-round" data-stepper-round>
            第 {r.n} 輪
            {r.time ? <RoundTimeLine time={r.time} /> : null}
          </div>
          <div className="stepper-steps" role="list">
            {r.steps.map((s) => {
              const k = stepKey(r.n, s.key);
              const isOpen = open.isOpen(k);
              return (
                <div
                  key={k}
                  className="stepper-step"
                  data-state={s.state}
                  {...(s.decisionKey === undefined ? {} : { "data-decision-key": s.decisionKey })}
                  role="listitem"
                >
                  <span className="stepper-dot" data-stepper-dot data-state={s.state}>
                    {s.state === "done" ? <Done size={16} aria-hidden /> : s.icon}
                  </span>
                  <div className="stepper-head">
                    <UnstyledButton
                      className="stepper-title"
                      data-stepper-title
                      aria-expanded={isOpen}
                      onClick={() => open.toggle(k)}
                    >
                      {s.title}
                      <span className="stepper-arrow" data-stepper-arrow aria-hidden />
                    </UnstyledButton>
                    {/* 只有正在跑的那一輪寫在哪一台。key 認得出執行紀錄；標題在上線站會換字。 */}
                    {r === last && s.state === "current" && s.key.includes("執行紀錄") ? <RunPlaceTag /> : null}
                    {s.time ? (
                      <span className="stepper-time" data-stepper-time>
                        <span data-stepper-at>{s.time.at === null ? "" : formatClock(s.time.at)}</span>
                        <span data-stepper-note>{s.time.note === null ? "" : <NoteText note={s.time.note} />}</span>
                        {s.time.waited === undefined ? null : (
                          <span className="stepper-wait" data-stepper-wait>
                            等了 {formatElapsed(s.time.waited)}
                          </span>
                        )}
                      </span>
                    ) : null}
                  </div>
                  {isOpen ? (
                    <div className="stepper-body" data-stepper-body>
                      {s.children}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
