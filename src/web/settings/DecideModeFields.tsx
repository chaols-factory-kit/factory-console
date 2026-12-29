import { Badge, List, SegmentedControl, Switch } from "@mantine/core";
import type { ReactNode } from "react";
import { REQUIREMENTS_GATE } from "../../shared/effective.ts";
import type { GateCell, GateSettings } from "../../shared/model.ts";
import { HelpButton } from "../help/HelpButton.tsx";
import { Icon } from "../icons/Icon.tsx";
import { stationOf, type StationIcon } from "./stationOf.ts";

// 每一列右邊固定寬度的開關欄。右緣在同一條線上。
const SWITCH_LABELS = { onLabel: "自動", offLabel: "親自" } as const;

// 「需求」那一格的三段式：順序人決定、有畫面才停、自動決定。
const REQUIREMENTS_OPTIONS = [
  { value: "stop", label: "人決定" },
  { value: "stop-if-ui", label: "有畫面才停" },
  { value: "auto", label: "自動決定" },
];
const REQUIREMENTS_NOTES: Record<string, string> = {
  stop: "有沒有畫面都停",
  "stop-if-ui": "規格有畫面才停，沒有就自動",
  auto: "不停，派工替你過",
};

export interface DecideModeFieldsProps {
  gates: GateSettings["gates"];
  presets: GateSettings["presets"];
  value: Record<string, GateCell>;
  onChange: (next: Record<string, GateCell>) => void;
  disabled?: boolean;
  // 標題下面、模式上面。
  head?: ReactNode;
  // 某一格多寫的字；control 是 false 時那一列只寫字，不給改。
  row?: (gateId: string) => { note?: ReactNode; control: boolean } | undefined;
}

// 決定模式：標題、模式、規格／審查／驗證五格。設定選單與任務頁共用。存檔列由用的人自己畫。
export function DecideModeFields(props: DecideModeFieldsProps): ReactNode {
  const { gates, presets, value, disabled = false } = props;
  const change = (next: Record<string, GateCell>): void => {
    if (!disabled) props.onChange(next);
  };

  const matched = presets.find((p) => gates.every((g) => p.gates[g.id] === value[g.id]));
  const currentPreset = gates.some((g) => value[g.id] === "unreadable") ? "unreadable" : (matched?.id ?? "custom");

  const autoCount = (p: GateSettings["presets"][number]): number => gates.filter((g) => p.gates[g.id] === "auto").length;
  const presetNote = (n: number): string =>
    gates.length > 0 && n === gates.length ? "全自動" : n === 0 ? "全親自" : `${n} 關自動`;

  // 站分組：照 gates 的順序，相鄰同站的格歸一組。
  const groups: { station: string; icon: StationIcon | null; gates: { id: string; label: string; name: string }[] }[] = [];
  for (const g of gates) {
    const s = stationOf(g.name);
    const last = groups[groups.length - 1];
    const item = { id: g.id, label: s.label, name: g.name };
    if (last !== undefined && last.station === s.station) last.gates.push(item);
    else groups.push({ station: s.station, icon: s.icon, gates: [item] });
  }

  const gateControl = (g: { id: string }, label: string): ReactNode => {
    const v = value[g.id];
    if (g.id === REQUIREMENTS_GATE && v !== "unreadable") {
      return (
        <span className="settings-three-col">
          <SegmentedControl
            className="settings-three"
            size="xs"
            aria-label={label}
            disabled={disabled}
            value={v ?? ""}
            data={REQUIREMENTS_OPTIONS}
            onChange={(next) => change({ ...value, [g.id]: next as GateCell })}
          />
          <small className="settings-three-note">{v !== undefined ? (REQUIREMENTS_NOTES[v] ?? "") : ""}</small>
        </span>
      );
    }
    return (
      <span className="settings-switch-col">
        {v === "unreadable" ? (
          <span className="settings-unreadable">讀不懂</span>
        ) : (
          <span className="settings-switch">
            <Switch
              aria-label={label}
              {...SWITCH_LABELS}
              size="md"
              withThumbIndicator={false}
              classNames={{ root: "settings-switch-root", track: "settings-switch-track" }}
              checked={v === "auto"}
              disabled={disabled}
              onChange={(e) => change({ ...value, [g.id]: e.currentTarget.checked ? "auto" : "stop" })}
            />
          </span>
        )}
      </span>
    );
  };

  // 一列右邊：沒有多寫的字就只有控制項，DOM 跟設定選單原本一樣。
  const gateRight = (g: { id: string }, label: string): ReactNode => {
    const extra = props.row?.(g.id);
    if (extra === undefined) return gateControl(g, label);
    if (extra.control && extra.note === undefined) return gateControl(g, label);
    return (
      <span className="settings-gate-right">
        <span className="settings-gate-note">{extra.note}</span>
        {extra.control ? gateControl(g, label) : null}
      </span>
    );
  };

  return (
    <>
      <div className="settings-row settings-gates-head">
        <h3 className="settings-title">決定模式</h3>
        <HelpButton block="決定模式" />
        {currentPreset === "custom" ? <Badge variant="light" className="settings-custom">自訂</Badge> : null}
      </div>

      {props.head}

      <SegmentedControl
        className="settings-presets"
        fullWidth
        disabled={disabled}
        aria-label="模式"
        value={currentPreset === "custom" || currentPreset === "unreadable" ? "" : currentPreset}
        data={presets.map((p) => {
          return {
            value: p.id,
            label: (
              <span className="settings-preset-label">
                <span>{p.name}</span>
                <small>{presetNote(autoCount(p))}</small>
              </span>
            ),
          };
        })}
        onChange={(id) => {
          const p = presets.find((x) => x.id === id);
          if (p !== undefined) change({ ...p.gates });
        }}
      />

      {groups.map((grp, i) => {
        const title = (
          <h4 className="settings-station-title">
            {grp.icon !== null ? <Icon of={grp.icon} size={16} /> : null}
            <span>{grp.station}</span>
          </h4>
        );

        // 一站只有一格：一列「圖示、站名、開關」，不畫格名。
        const only = grp.gates[0];
        if (grp.station !== "" && grp.gates.length === 1 && only !== undefined) {
          return (
            <section key={`${grp.station}-${i}`} className="settings-station" aria-label={grp.station}>
              <div className="settings-station-row" data-gate={only.id}>
                {title}
                {gateRight(only, grp.station)}
              </div>
            </section>
          );
        }

        // 一站有多格：站列只有圖示與站名，沒有開關；開關在底下各格。
        const stationRow: ReactNode = grp.station !== "" ? <div className="settings-station-row">{title}</div> : null;
        return (
          <section key={`${grp.station}-${i}`} className="settings-station" aria-label={grp.station || undefined}>
            {stationRow}
            <List className={grp.station !== "" ? "settings-gates settings-subgates" : "settings-gates"} listStyleType="none">
              {grp.gates.map((g) => (
                <List.Item key={g.id} data-gate={g.id} className={grp.station !== "" ? "settings-subgate" : undefined}>
                  <span>{g.label}</span>
                  {gateRight(g, g.name)}
                </List.Item>
              ))}
            </List>
          </section>
        );
      })}
    </>
  );
}
