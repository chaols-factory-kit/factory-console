import type { CSSProperties, ReactNode } from "react";

// 讀取中的骨架，照 stepper 排（task-stepper-2 第 2 塊，design 6.1）。
// 一個輪數、四個步驟；每步有圓點、標題、靠右的時間；最後一步下面幾行長短不同的字。
const LINE_WIDTHS = ["92%", "78%", "55%"] as const;

function Bar({ w, h = 14, ...data }: { w: number | string; h?: number } & Record<`data-${string}`, boolean>): ReactNode {
  const style: CSSProperties = { width: w, height: h };
  return <span className="stepper-skel-bar" style={style} {...data} />;
}

export function StepperSkel(): ReactNode {
  return (
    <div className="stepper" role="status" aria-label="讀取中">
      <div className="stepper-round-item">
        <div className="stepper-round" data-skel-round>
          <Bar w={56} />
        </div>
        <div className="stepper-steps">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="stepper-step" data-skel-step data-state="done">
              <span className="stepper-dot stepper-skel-dot" data-skel-dot />
              <div className="stepper-head">
                <span className="stepper-skel-title" data-skel-title>
                  <Bar w={88} h={18} />
                </span>
                <span className="stepper-time" data-skel-time>
                  <Bar w={96} h={12} />
                </span>
              </div>
              {i === 3 ? (
                <div className="stepper-body">
                  {LINE_WIDTHS.map((w) => (
                    <div key={w} className="stepper-skel-line" data-skel-line style={{ width: w }}>
                      <Bar w="100%" />
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
