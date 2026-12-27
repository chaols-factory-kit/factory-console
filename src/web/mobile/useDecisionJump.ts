import { useEffect, useRef, useState, type RefObject } from "react";
import type { Decision } from "../../shared/model.ts";
import type { Step, StepKey } from "../task/steps.ts";

// 點一筆決定之後：換站、展開那一步、捲過去、亮一下（specs/mobile-task-info 的 B3）。不寫網址。

// 一次點擊。已經選著那一站也照做，所以記的是「這一次點擊」，不是「站換了沒」。
// find：新的那一站畫出來了，找那一步。open：Stepper 正在展開。show：展開好了，捲、亮。
type Jump = { key: string; station: StepKey; phase: "find" | "open" | "show" };

export function useDecisionJump({
  steps,
  select,
  contentRef,
}: {
  steps: Step[];
  select: (key: StepKey) => void;
  contentRef: RefObject<HTMLElement | null>;
}): {
  reveal: string | null;
  pick: (d: Decision, key: string) => void;
  clear: () => void;
} {
  const [reveal, setReveal] = useState<string | null>(null);
  const [jump, setJump] = useState<Jump | null>(null);
  const unflash = useRef<() => void>(() => {});

  useEffect(() => {
    if (jump === null) return;
    // 子元件的 effect 先跑：這一輪 Stepper 展開，跟下面的 setJump 併成下一次畫面。
    if (jump.phase === "open") {
      setJump({ ...jump, phase: "show" });
      return;
    }
    const scope = contentRef.current;
    // 只有審查、驗證的決定在畫面上有自己的那一步。
    const hit =
      scope === null || (jump.station !== "review" && jump.station !== "verify")
        ? undefined
        : Array.from(scope.querySelectorAll<HTMLElement>("[data-decision-key]")).find((e) => e.dataset.decisionKey === jump.key);
    if (hit === undefined) {
      if (scope !== null && typeof scope.scrollIntoView === "function") scope.scrollIntoView({ block: "start" });
      setJump(null);
      return;
    }
    if (jump.phase === "find") {
      setReveal(jump.key);
      setJump({ ...jump, phase: "open" });
      return;
    }
    if (typeof hit.scrollIntoView === "function") hit.scrollIntoView({ block: "center" });
    const done = (e: Event): void => {
      if (e.target === hit) unflash.current();
    };
    unflash.current = () => {
      hit.removeAttribute("data-flash");
      hit.removeEventListener("animationend", done);
    };
    // 同一筆再點要再亮一次：拿掉之後先讓瀏覽器算一次版面，動畫才會重跑。
    void hit.offsetWidth;
    hit.setAttribute("data-flash", "");
    hit.addEventListener("animationend", done);
    setJump(null);
  }, [jump, contentRef]);

  const clear = (): void => {
    unflash.current();
    setReveal(null);
    setJump(null);
  };

  const pick = (d: Decision, key: string): void => {
    // 看的是步驟列裡有沒有，不是能不能點。
    const step = steps.find((s) => s.key === d.station);
    if (step === undefined) return;
    // 先清掉 reveal：Stepper 同一個值只展開一次。
    clear();
    select(step.key);
    setJump({ key, station: step.key, phase: "find" });
  };

  return { reveal, pick, clear };
}
