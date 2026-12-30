import type { MutableRefObject, ReactNode } from "react";
import { effective } from "../../../shared/effective.ts";
import { NO_SETTINGS_TIP } from "../../../shared/gate-change.ts";
import type { GateSettings } from "../../../shared/model.ts";
import { HelpButton } from "../../help/HelpButton.tsx";
import css from "./gateMode.module.css";
import { GateModeEditor } from "./GateModeEditor.tsx";
import { GateModeFields, VALUE_WORD } from "./GateModeFields.tsx";
import { ownsEveryGate } from "./summary.ts";
import type { ParentGate } from "../parentGate.ts";
import type { GateLoad } from "./useGateState.ts";

const NO_PARENT_TIP = "讀不到主任務，不知道這一筆會停在哪幾關。";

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

export interface GateModePanelProps {
  // App 讀好的設定：讀不到就不用問路由。展示版只用它。
  settings: GateSettings | null;
  failed: boolean;
  showcase: boolean;
  labels: string[];
  parentGate: ParentGate;
  load: GateLoad;
  mobile: boolean;
  escLayer: MutableRefObject<(() => void) | null>;
  onReload: () => void;
}

export function GateModePanel({ settings, failed, showcase, labels, parentGate, load, mobile, escLayer, onReload }: GateModePanelProps): ReactNode {
  if (failed || (settings !== null && settings.status !== "ok")) return <Message text={NO_SETTINGS_TIP} />;

  // 展示版沒有關卡狀態可讀：只畫模式與五關的值，只能看。
  if (showcase) {
    if (settings === null) return <Message text="讀取中" warn={false} />;
    if (parentGate.state !== "known" && !ownsEveryGate(labels, settings)) {
      return parentGate.state === "loading" ? <Message text="讀取中" warn={false} /> : <Message text={NO_PARENT_TIP} />;
    }
    const parent = parentGate.state === "known" ? parentGate.parent : null;
    const gates = effective({ gate_labels: labels }, settings, parent);
    return (
      <GateModeFields
        settings={settings}
        value={gates.cells}
        source={gates.source === "own" ? "own" : "base"}
        hasParent={parent !== null}
        disabled
        row={(id) => ({ control: false, note: VALUE_WORD[gates.cells[id]!] })}
      />
    );
  }

  if (load.phase === "loading") return <Message text="讀取中" warn={false} />;
  if (load.phase === "failed") return <Message text={`讀不到關卡狀態：${load.reason}`} />;
  const { response } = load;
  if (!response.ok) return <Message text={`讀不到關卡狀態：${response.reason}`} />;
  if (response.settings.status !== "ok") return <Message text={NO_SETTINGS_TIP} />;
  if (response.parent === "unreadable" && !ownsEveryGate(response.task.gate_labels, response.settings)) {
    return <Message text={NO_PARENT_TIP} />;
  }
  return <GateModeEditor response={response} mobile={mobile} escLayer={escLayer} onReload={onReload} />;
}
