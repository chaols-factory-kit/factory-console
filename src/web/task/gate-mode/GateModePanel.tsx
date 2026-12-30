import { SegmentedControl } from "@mantine/core";
import type { ReactNode } from "react";
import { effective, REVIEW_GATE, VERIFY_GATE } from "../../../shared/effective.ts";
import { CLOSED_TIP, NO_SETTINGS_TIP } from "../../../shared/gate-change.ts";
import { gateStates } from "../../../shared/gate-states.ts";
import type { EffectiveGates, GateCell, GateSettings, GateState } from "../../../shared/model.ts";
import { HelpButton } from "../../help/HelpButton.tsx";
import { DecideModeFields, type DecideModeFieldsProps } from "../../settings/DecideModeFields.tsx";
import css from "./gateMode.module.css";
import { ownsEveryGate } from "./summary.ts";
import type { ParentGate } from "../parentGate.ts";
import type { GateLoad } from "./useGateState.ts";

const NO_PARENT_TIP = "讀不到主任務，不知道這一筆會停在哪幾關。";
const CHILDREN_TIP = "審查與驗證只套用在沒有另外設的子任務。";

// 過了的關卡寫原因，不給開關。
const STATE_WORD: Partial<Record<GateState, string>> = {
  passed: "已經過了",
  preapproved: "已經先核准，不會停",
  "round-passed": "這一輪過了",
  queued: "已排進合併，不會停",
  "no-spec": "不寫規格，不會停",
};
const VALUE_WORD: Record<GateCell, string> = { stop: "人決定", "stop-if-ui": "有畫面才停", auto: "自動決定", unreadable: "讀不懂" };

const word = (state: string, text: string): ReactNode => <span data-gate-state={state}>{text}</span>;

// 只有一句話的視窗：讀取中、讀不到。
function Message({ text, warn = true }: { text: string; warn?: boolean }): ReactNode {
  return (
    <>
      <div className="settings-row settings-gates-head">
        <h3 className="settings-title">決定模式</h3>
        <HelpButton block="決定模式" />
      </div>
      <p className={css.tip} data-warn={warn || undefined}>{text}</p>
    </>
  );
}

// 模式與五關，這一步全部只能看。
function Fields({
  settings,
  gates,
  hasParent,
  row,
}: {
  settings: GateSettings;
  gates: EffectiveGates;
  hasParent: boolean;
  row: NonNullable<DecideModeFieldsProps["row"]>;
}): ReactNode {
  return (
    <DecideModeFields
      gates={settings.gates}
      presets={settings.presets}
      value={gates.cells}
      disabled
      onChange={() => {}}
      row={row}
      head={
        <SegmentedControl
          className={css.source}
          fullWidth
          disabled
          aria-label="來源"
          value={gates.source === "own" ? "own" : "base"}
          data={[
            { value: "base", label: hasParent ? "沿用主任務" : "照預設" },
            { value: "own", label: "這筆另外設" },
          ]}
        />
      }
    />
  );
}

export interface GateModePanelProps {
  // App 讀好的設定：讀不到就不用問路由。展示版只用它。
  settings: GateSettings | null;
  failed: boolean;
  showcase: boolean;
  labels: string[];
  parentGate: ParentGate;
  load: GateLoad;
}

export function GateModePanel({ settings, failed, showcase, labels, parentGate, load }: GateModePanelProps): ReactNode {
  if (failed || (settings !== null && settings.status !== "ok")) return <Message text={NO_SETTINGS_TIP} />;

  // 展示版沒有關卡狀態可讀：只畫模式與五關的值。
  if (showcase) {
    if (settings === null) return <Message text="讀取中" warn={false} />;
    if (parentGate.state !== "known" && !ownsEveryGate(labels, settings)) {
      return parentGate.state === "loading" ? <Message text="讀取中" warn={false} /> : <Message text={NO_PARENT_TIP} />;
    }
    const parent = parentGate.state === "known" ? parentGate.parent : null;
    const gates = effective({ gate_labels: labels }, settings, parent);
    return (
      <Fields
        settings={settings}
        gates={gates}
        hasParent={parent !== null}
        row={(id) => ({ control: false, note: VALUE_WORD[gates.cells[id]!] })}
      />
    );
  }

  if (load.phase === "loading") return <Message text="讀取中" warn={false} />;
  if (load.phase === "failed") return <Message text={`讀不到關卡狀態：${load.reason}`} />;
  const { response } = load;
  if (!response.ok) return <Message text={`讀不到關卡狀態：${response.reason}`} />;
  if (response.settings.status !== "ok") return <Message text={NO_SETTINGS_TIP} />;

  const { task, children } = response;
  if (response.parent === "unreadable" && !ownsEveryGate(task.gate_labels, response.settings)) {
    return <Message text={NO_PARENT_TIP} />;
  }
  const parent = response.parent === "unreadable" ? null : response.parent;
  const gates = effective(task, response.settings, parent);
  const states = gateStates(task, gates, parent !== null);
  const closed = task.state === "closed";
  // PR 排進合併或合併了：五關都改不到。
  const gone = task.pull === "merged" || task.queue === "queued";
  // 主任務的審查與驗證還會套到子任務身上，自己過了也照給開關。
  const forChildren = children !== "unreadable" && children.length > 0;

  const row = (id: string): { control: boolean; note?: ReactNode } | undefined => {
    const state = states[id]!;
    const done = STATE_WORD[state];
    const shared = forChildren && (id === REVIEW_GATE || id === VERIFY_GATE);
    if (closed || (gone && !shared)) {
      if (done !== undefined) return { control: false, note: word(state, done) };
      return { control: false, note: closed ? VALUE_WORD[gates.cells[id]!] : word("passed", "已經過了") };
    }
    if (done !== undefined && !shared) return { control: false, note: word(state, done) };
    return { control: true, note: state === "waiting" ? <span className={css.waiting}>正在等你</span> : undefined };
  };

  return (
    <>
      <Fields settings={response.settings} gates={gates} hasParent={parent !== null} row={row} />
      {gates.unread === null ? null : (
        <p className={css.tip} data-warn>{`關卡標籤讀不懂，五關都停。${gates.unread}`}</p>
      )}
      {forChildren && !closed ? <p className={css.tip}>{CHILDREN_TIP}</p> : null}
      {closed ? <p className={css.tip}>{CLOSED_TIP}</p> : null}
    </>
  );
}
