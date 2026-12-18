import type { ReactNode } from "react";
import { gateAlerts, type GateAlert } from "../../shared/gate-alert.ts";
import type { Task } from "../../shared/model.ts";
import { ContainerCard } from "../detail/ContainerCard.tsx";
import { HelpButton } from "../help/HelpButton.tsx";
import { Icon } from "../icons/Icon.tsx";
import { Failed, Refresh, Warn } from "../icons/index.ts";
import { runHref } from "../task/stepHref.ts";
import { useContainers, type ContainersState } from "../detail/useContainers.ts";

const KIND_TEXT: Record<GateAlert["kind"], string> = {
  "container-failed": "容器失敗",
  "docker-unreadable": "讀不到 Docker",
  "round-failed": "第 N 輪失敗",
};

const label = (a: GateAlert): string => (a.kind === "round-failed" ? `第 ${a.round} 輪失敗` : KIND_TEXT[a.kind]);

// 每一種狀況一行：圖示與文字都不同，不只靠顏色。
function AlertRow({ alert: a }: { alert: GateAlert }): ReactNode {
  const glyph = a.kind === "container-failed" ? Failed : a.kind === "docker-unreadable" ? Warn : Refresh;
  return (
    <div className="container-row gate-alert-row" data-alert-kind={a.kind}>
      <span className="container-icon bad">
        <span className="container-glyph">
          <Icon of={glyph} />
        </span>
      </span>
      <div>
        <div className="container-name">{label(a)}</div>
        {a.kind === "container-failed" ? <div className="container-meta">{a.names.join("、")}</div> : null}
        {a.kind === "docker-unreadable" ? (
          <>
            <div className="container-err">{a.reason}</div>
            <div className="container-meta">這不等於容器正常。</div>
          </>
        ) : null}
        {a.kind === "round-failed" ? <div className="container-meta">{a.skill}（取自動作紀錄）</div> : null}
      </div>
    </div>
  );
}

// 畫面本身。狀態由外面給，所以每一種都測得到。不放任何按鈕。沒有狀況就回 null，不留空位。
export function GateContainerAlertView({ task, state }: { task: Task; state: ContainersState }): ReactNode {
  const alerts = gateAlerts(task, state);
  if (alerts.length === 0) return null;
  const containers = state.phase === "loaded" && state.result.status === "ok" ? state.result.containers : [];
  const onlyRound = alerts.every((a) => a.kind === "round-failed");
  const goneNotice = onlyRound && state.phase === "loaded" && state.result.status === "ok" && containers.length === 0;
  return (
    <section className="gate-alert" aria-label="容器有狀況">
      <div className="heading-row">
        <h3 className="gate-alert-title">
          <Icon of={Failed} /> 容器有狀況
        </h3>
        <HelpButton block="關卡的 container 警示" />
      </div>
      <p className="gate-alert-sub">{alerts.map(label).join("、")}</p>
      <p className="container-source">來自 Docker，不是 GitHub</p>
      {alerts.map((a) => (
        <AlertRow key={a.kind} alert={a} />
      ))}
      {goneNotice ? (
        <p className="container-meta">這一輪的容器已經不在，log 在任務頁看存下來的檔案</p>
      ) : (
        containers.map((c) => <ContainerCard key={c.name} container={c} />)
      )}
      <a href={runHref(task.number)} data-block-target="run">
        完整 log 與動作紀錄
      </a>
    </section>
  );
}

export function GateContainerAlert({ task }: { task: Task }): ReactNode {
  const state = useContainers(task.number);
  return <GateContainerAlertView task={task} state={state} />;
}
