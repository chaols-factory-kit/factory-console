import { UnstyledButton } from "@mantine/core";
import type { ReactNode } from "react";
import { Done } from "../../icons/index.ts";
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
};

export type RoundSpec = { n: number; steps: StepSpec[] };

const NO_KEYS: readonly string[] = [];
const stepKey = (n: number, key: string): string => `${n}-${key}`;

export function Stepper({ rounds }: { rounds: RoundSpec[] }): ReactNode {
  const last = rounds[rounds.length - 1];
  const lastStep = last?.steps[last.steps.length - 1];
  const lastKey = last && lastStep ? stepKey(last.n, lastStep.key) : null;
  const defaults = rounds.flatMap((r) => r.steps.filter((s) => s.defaultOpen).map((s) => stepKey(r.n, s.key)));
  const open = useOpenState(lastKey, defaults.length === 0 ? NO_KEYS : defaults);

  if (rounds.length === 0) return null;

  return (
    <div className="stepper" role="list">
      {rounds.map((r) => (
        <div key={`round-${r.n}`} className="stepper-round-item" role="listitem">
          <div className="stepper-round" data-stepper-round>
            第 {r.n} 輪
          </div>
          <div className="stepper-steps" role="list">
            {r.steps.map((s) => {
              const k = stepKey(r.n, s.key);
              const isOpen = open.isOpen(k);
              return (
                <div key={k} className="stepper-step" data-state={s.state} role="listitem">
                  <span className="stepper-dot" data-stepper-dot data-state={s.state}>
                    {s.state === "done" ? <Done size={16} aria-hidden /> : s.icon}
                  </span>
                  <UnstyledButton
                    className="stepper-title"
                    data-stepper-title
                    aria-expanded={isOpen}
                    onClick={() => open.toggle(k)}
                  >
                    {s.title}
                    <span className="stepper-arrow" data-stepper-arrow aria-hidden />
                  </UnstyledButton>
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
