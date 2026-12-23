import { Button, List } from "@mantine/core";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import type { DispatchRun } from "../../shared/model.ts";
import { useSend } from "../actions/common.tsx";
import { sendAction } from "../api.ts";
import { HelpButton } from "../help/HelpButton.tsx";
import { GoTo } from "../icons/index.ts";
import { Icon } from "../icons/Icon.tsx";
import { SHOWCASE } from "../showcase/flag.ts";

// 按鈕：正在跑時關掉。expanded 給頂端用：它帶 aria-expanded，指向結果面板。
export function DispatchTrigger({
  running,
  onRun,
  expanded,
}: {
  running: boolean;
  onRun: () => void;
  expanded?: boolean;
}): ReactNode {
  if (SHOWCASE) return null;
  return (
    <Button
      type="button"
      disabled={running}
      onClick={onRun}
      {...(expanded === undefined ? {} : { "aria-expanded": expanded })}
    >
      {running ? "派工進行中" : "派工"}
    </Button>
  );
}

// 結果：跑完顯示派工清單，其他行與錯誤輸出原樣放下面。
export function DispatchResult({ run, error }: { run: DispatchRun | null; error?: string | undefined }): ReactNode {
  const running = run?.running ?? false;
  return (
    <>
      {error ? <p className="error">{error}</p> : null}
      {run && !running ? (
        <div className="dispatch-result">
          <div className="heading-row">
            <h3>這一輪派了</h3>
            <HelpButton block="這一輪派了" />
          </div>
          {run.jobs.length === 0 ? (
            <p>沒有派任何任務</p>
          ) : (
            <List>
              {run.jobs.map((j) => (
                <List.Item key={`${j.issue}-${j.label}`}>
                  #{j.issue} {j.label} <Icon of={GoTo} size={14} /> {j.skill}
                </List.Item>
              ))}
            </List>
          )}
          {run.others.length > 0 ? <pre className="dispatch-others">{run.others.join("\n")}</pre> : null}
          {run.stderr !== "" ? <pre className="dispatch-stderr">{run.stderr}</pre> : null}
        </div>
      ) : null}
    </>
  );
}

// 純畫面：按鈕與結果放在一起。
export function DispatchView({
  run,
  error,
  onRun,
}: {
  run: DispatchRun | null;
  error?: string | undefined;
  onRun: () => void;
}): ReactNode {
  if (SHOWCASE) return null;
  return (
    <section className="dispatch" aria-label="派工">
      <DispatchTrigger running={run?.running ?? false} onRun={onRun} />
      <DispatchResult run={run} error={error} />
    </section>
  );
}

export interface DispatchState {
  run: DispatchRun | null;
  error: string | undefined;
  onRun: () => void;
}

// 派工的那一份狀態。按鈕與結果是兩個出口，共用它。
// 正在跑的時候每三秒重讀一次，跑完就停。
export function useDispatch(): DispatchState {
  const [run, setRun] = useState<DispatchRun | null>(null);
  const [error, setError] = useState<string | undefined>(undefined);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/dispatch");
      if (res.ok) setRun((await res.json()) as DispatchRun);
    } catch {
      // 讀不到就維持原樣。
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!run?.running) return;
    const t = setInterval(() => void refresh(), 3000);
    return () => clearInterval(t);
  }, [run?.running, refresh]);

  // 送出走共用的 hook：結果進右上角的卡。
  const { pending, send } = useSend(
    () => refresh(),
    { task: null, actionKey: "-:dispatch-run", label: "跑派工", doneLabel: "已跑派工", group: "dispatch" },
    async (path, body) => {
      const r = await sendAction(path, body);
      if (!r.ok) setError(r.error);
      return r;
    },
  );

  const onRun = (): void => {
    if (SHOWCASE || pending) return;
    setError(undefined);
    void send("/api/dispatch/run", {}).then(() => refresh());
  };

  // 按下去的那一個 tick 就算進行中，不等輪詢回報 running；之後以輪詢為準。
  const shown: DispatchRun | null = pending
    ? { jobs: [], others: [], stdout: "", stderr: "", ...run, running: true }
    : run;

  return { run: shown, error, onRun };
}
