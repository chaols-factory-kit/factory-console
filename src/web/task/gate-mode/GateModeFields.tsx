// 任務頁的來源、模式與五關。能改的視窗與展示版共用。
import { SegmentedControl } from "@mantine/core";
import type { ReactNode } from "react";
import type { GateCell, GateSettings } from "../../../shared/model.ts";
import { DecideModeFields, type DecideModeFieldsProps } from "../../settings/DecideModeFields.tsx";
import css from "./gateMode.module.css";

export const VALUE_WORD: Record<GateCell, string> = { stop: "人決定", "stop-if-ui": "有畫面才停", auto: "自動決定", unreadable: "讀不懂" };

// base：照預設（子任務是沿用主任務）。own：這筆另外設。
export type GateSource = "base" | "own";

export function GateModeFields({
  settings,
  value,
  source,
  hasParent,
  disabled,
  row,
  onSource = () => {},
  onChange = () => {},
}: {
  settings: GateSettings;
  value: Record<string, GateCell>;
  source: GateSource;
  hasParent: boolean;
  disabled: boolean;
  row: NonNullable<DecideModeFieldsProps["row"]>;
  onSource?: (next: GateSource) => void;
  onChange?: (next: Record<string, GateCell>) => void;
}): ReactNode {
  return (
    <DecideModeFields
      gates={settings.gates}
      presets={settings.presets}
      value={value}
      disabled={disabled}
      onChange={onChange}
      row={row}
      head={
        <SegmentedControl
          className={css.source}
          fullWidth
          disabled={disabled}
          aria-label="來源"
          value={source}
          data={[
            { value: "base", label: hasParent ? "沿用主任務" : "照預設" },
            { value: "own", label: "這筆另外設" },
          ]}
          onChange={(next) => onSource(next as GateSource)}
        />
      }
    />
  );
}
