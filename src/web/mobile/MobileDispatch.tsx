import { Button } from "@mantine/core";
import { useState, type ReactNode } from "react";
import { DispatchResult, useDispatch } from "../dispatch/DispatchButton.tsx";

// 手機跑派工頁：按鈕、確認、進行中、結果。自己持有一份 useDispatch。
export function MobileDispatch(): ReactNode {
  const dispatch = useDispatch();
  const [asking, setAsking] = useState(false);
  const running = dispatch.run?.running ?? false;
  const confirming = asking && !running;

  return (
    <section className="m-dispatch" aria-label="跑派工">
      <Button type="button" disabled={running} onClick={() => setAsking(true)}>
        {running ? "派工進行中" : "跑派工"}
      </Button>
      {confirming ? (
        <div className="m-dispatch-confirm" role="group" aria-label="確認跑派工">
          <p>會起工人、花額度</p>
          <div className="m-dispatch-confirm-actions">
            <Button
              type="button"
              onClick={() => {
                setAsking(false);
                dispatch.onRun();
              }}
            >
              跑
            </Button>
            <Button type="button" variant="default" onClick={() => setAsking(false)}>
              取消
            </Button>
          </div>
        </div>
      ) : null}
      {running ? (
        <p className="dispatch-running" role="status">
          派工進行中
        </p>
      ) : null}
      <DispatchResult run={dispatch.run} error={dispatch.error} />
    </section>
  );
}
