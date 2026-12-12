import { Badge, Button, List, NumberInput, SegmentedControl, Switch } from "@mantine/core";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { EventResult, GateCell, GateSettings } from "../../shared/model.ts";
import { sendAction } from "../api.ts";
import { Icon } from "../icons/Icon.tsx";
import { SHOWCASE } from "../showcase/flag.ts";
import { Skel } from "../skeleton/Skel.tsx";
import { LoosenDialog } from "./LoosenDialog.tsx";
import { stationOf, type StationIcon } from "./stationOf.ts";

const STALE_MARK = "別人先改了";

export async function fetchSettings(): Promise<GateSettings> {
  // seed 模式用網址參數選哪一種 factory.json；github 模式 server 不看它。
  const variant = new URLSearchParams(window.location.search).get("seed-factory");
  const url = variant ? `/api/settings?seed-factory=${encodeURIComponent(variant)}` : "/api/settings";
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as GateSettings;
}

export function parseParallel(text: string): { value: number | null; reason: string | null } {
  const t = text.trim();
  if (t === "") return { value: null, reason: "請填最大工人數量，1 到 32 的整數" };
  if (!/^\d+$/.test(t)) return { value: null, reason: "要是 1 到 32 的整數" };
  const n = Number(t);
  if (n < 1 || n > 32) return { value: null, reason: "要在 1 到 32 之間" };
  return { value: n, reason: null };
}

type Save = (body: unknown) => Promise<EventResult>;

// 讀取中的占位。數量寫死，不讀 settings：1 列工人數、4 塊模式、站分組 3／1／1 列。
const SKELETON_PRESETS = 4;
const SKELETON_GROUPS = [3, 1, 1];

function SettingsSkeleton(): ReactNode {
  return (
    <div className="settings-content" role="status" aria-label="讀取中">
      <div className="settings-row settings-parallel-row">
        <Skel w={96} h={16} />
        <Skel w={120} h={36} />
      </div>

      <hr className="settings-divider" />

      <div className="settings-presets settings-presets-skeleton" style={{ display: "flex", gap: 8 }}>
        {Array.from({ length: SKELETON_PRESETS }, (_, i) => (
          <span key={i} style={{ flex: 1 }}>
            <Skel w="100%" h={44} />
          </span>
        ))}
      </div>

      {SKELETON_GROUPS.map((rows, gi) => (
        <section key={gi} className="settings-station">
          {rows === 1 ? (
            // 一站一格：一列「站名、開關」。
            <div className="settings-station-row" data-skel-row>
              <Skel w={72} h={18} />
              <Skel w={36} h={20} round />
            </div>
          ) : (
            <>
              <div className="settings-station-row">
                <Skel w={72} h={18} />
                <Skel w={36} h={20} round />
              </div>
              <div className="settings-gates settings-subgates">
              {Array.from({ length: rows }, (_, ri) => (
                <div key={ri} className="settings-subgate" data-skel-row>
                  <Skel w={96} h={16} />
                  <Skel w={36} h={20} round />
                </div>
              ))}
              </div>
            </>
          )}
        </section>
      ))}
    </div>
  );
}

export function SettingsContent(props: {
  load?: () => Promise<GateSettings>;
  save?: Save;
  // 儲存列畫進外框留的位置。沒給（undefined）就畫在內容底下；給了 null 是位置還沒掛上。
  saveSlot?: HTMLElement | null;
}): ReactNode {
  const load = props.load ?? fetchSettings;
  const save: Save = props.save ?? ((body) => sendAction("/api/settings", body));
  const [settings, setSettings] = useState<GateSettings | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [cells, setCells] = useState<Record<string, GateCell>>({});
  const [parallelText, setParallelText] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const reload = useCallback(async (): Promise<void> => {
    try {
      const s = await load();
      setSettings(s);
      setLoadError(null);
      setCells({ ...s.cells });
      setParallelText(s.parallel === null ? "" : String(s.parallel));
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : String(e));
    }
  }, [load]);

  useEffect(() => {
    if (SHOWCASE) return;
    void reload();
    // 只在掛上時讀一次。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 展示版沒有設定，也不能改設定（/api/settings 不收進快照）。
  if (SHOWCASE) return null;
  if (loadError !== null) return <p role="alert" className="settings-error">設定讀不到：{loadError}</p>;
  if (settings === null) return <SettingsSkeleton />;
  if (settings.status !== "ok") {
    return <p role="alert" className="settings-error">設定讀不到：{settings.error ?? "原因不明"}</p>;
  }

  const gates = settings.gates;
  const parallel = parseParallel(parallelText);
  const original = settings.parallel === null ? "" : String(settings.parallel);
  const dirty =
    gates.some((g) => cells[g.id] !== settings.cells[g.id]) || parallelText.trim() !== original;
  const parallelReasonShown = parallelText.trim() !== "" || settings.parallel !== null ? parallel.reason : null;
  const canSave = settings.saveable && dirty && parallel.value !== null && !pending;

  const matched = settings.presets.find((p) => gates.every((g) => p.gates[g.id] === cells[g.id]));
  const currentPreset = gates.some((g) => cells[g.id] === "unreadable") ? "unreadable" : (matched?.id ?? "custom");

  const released = gates.filter((g) => settings.cells[g.id] === "stop" && cells[g.id] === "auto");

  // 廠主下一次改動：清掉上一次的結果，儲存列才會收起來。
  const touch = (): void => {
    setDone(false);
    setError(null);
  };
  const revert = (): void => {
    setCells({ ...settings.cells });
    setParallelText(original);
    touch();
  };

  const doSave = async (): Promise<void> => {
    if (parallel.value === null) return;
    setConfirming(false);
    setError(null);
    setDone(false);
    setPending(true);
    const r = await save({ cells, parallel: parallel.value, sha: settings.factory_sha });
    setPending(false);
    if (r.ok) {
      await reload();
      setDone(true);
    } else {
      setError(r.error);
      if (r.error.includes(STALE_MARK)) await reload();
    }
  };

  const onSave = (): void => {
    if (released.length > 0) setConfirming(true);
    else void doSave();
  };

  // 站分組：照 gates 的順序，相鄰同站的格歸一組。
  const groups: { station: string; icon: StationIcon | null; gates: { id: string; label: string; name: string }[] }[] = [];
  for (const g of gates) {
    const s = stationOf(g.name);
    const last = groups[groups.length - 1];
    const item = { id: g.id, label: s.label, name: g.name };
    if (last !== undefined && last.station === s.station) last.gates.push(item);
    else groups.push({ station: s.station, icon: s.icon, gates: [item] });
  }

  const showSave = dirty || pending || error !== null || done;
  const saveRow = showSave ? (
    <div className="settings-save">
      <span className="settings-save-status">
        {pending ? <span role="status">送出中</span> : null}
        {error !== null ? <span className="settings-error" role="alert">儲存失敗：{error}</span> : null}
        {done && error === null && !pending ? <span role="status">已儲存</span> : null}
      </span>
      <span className="settings-save-actions">
        <Button variant="default" disabled={pending} onClick={revert}>還原</Button>
        <Button disabled={!canSave} onClick={onSave}>儲存</Button>
      </span>
    </div>
  ) : null;

  return (
    <div className="settings-content">
      <div className="settings-row settings-parallel-row">
        <label htmlFor="settings-parallel-input" className="settings-row-label">最大工人數量</label>
        <NumberInput
          id="settings-parallel-input"
          className="settings-parallel"
          aria-label="最大工人數量"
          aria-invalid={parallelReasonShown !== null}
          min={1}
          max={32}
          w={120}
          value={parallelText}
          placeholder={settings.parallel === null ? "沒有設定" : undefined}
          onChange={(v) => {
            setParallelText(String(v));
            touch();
          }}
        />
      </div>
      {parallelReasonShown !== null ? <p className="settings-error" role="alert">{parallelReasonShown}</p> : null}

      <hr className="settings-divider" />

      <div className="settings-row settings-gates-head">
        <h3 className="settings-title">決定模式</h3>
        {currentPreset === "custom" ? <Badge variant="light" className="settings-custom">自訂</Badge> : null}
      </div>
      <p className="settings-sub">開啟=自動決定</p>
      <p className="settings-note">任務貼了模式的標籤，會蓋過這裡的設定。</p>

      <SegmentedControl
        className="settings-presets"
        fullWidth
        aria-label="模式"
        value={currentPreset === "custom" || currentPreset === "unreadable" ? "" : currentPreset}
        data={settings.presets.map((p) => {
          const n = gates.filter((g) => p.gates[g.id] === "stop").length;
          return {
            value: p.id,
            label: (
              <span className="settings-preset-label">
                <span>{p.name}</span>
                <small>{n === 0 ? "全自動" : `${n} 關人決定`}</small>
              </span>
            ),
          };
        })}
        onChange={(id) => {
          const p = settings.presets.find((x) => x.id === id);
          if (p === undefined) return;
          setCells({ ...p.gates });
          touch();
        }}
      />

      {groups.map((grp, i) => {
        const title = (
          <h4 className="settings-station-title">
            {grp.icon !== null ? <Icon of={grp.icon} size={16} /> : null}
            <span>{grp.station}</span>
          </h4>
        );
        const gateSwitch = (g: { id: string; name: string }, label: string): ReactNode =>
          cells[g.id] === "unreadable" ? (
            <span className="settings-unreadable">讀不懂</span>
          ) : (
            <span className="settings-switch">
              <Switch
                aria-label={label}
                checked={cells[g.id] === "auto"}
                onChange={(e) => {
                  setCells({ ...cells, [g.id]: e.currentTarget.checked ? "auto" : "stop" });
                  touch();
                }}
              />
            </span>
          );

        // 一站只有一格：一列「圖示、站名、開關」，不畫格名。
        const only = grp.gates[0];
        if (grp.station !== "" && grp.gates.length === 1 && only !== undefined) {
          return (
            <section key={`${grp.station}-${i}`} className="settings-station" aria-label={grp.station}>
              <div className="settings-station-row" data-gate={only.id}>
                {title}
                {gateSwitch(only, grp.station)}
              </div>
            </section>
          );
        }

        // 一站有多格：站列的開關由底下各格算。全 auto 打開、全 stop 關掉，其餘混合。
        let stationRow: ReactNode = null;
        if (grp.station !== "") {
          const values = grp.gates.map((g) => cells[g.id]);
          const allAuto = values.every((v) => v === "auto");
          const allStop = values.every((v) => v === "stop");
          const mixed = !allAuto && !allStop;
          stationRow = (
            <div className="settings-station-row">
              {title}
              {values.includes("unreadable") ? (
                <span className="settings-unreadable">讀不懂</span>
              ) : (
                <span className="settings-switch" data-mixed={mixed ? "true" : undefined}>
                  <Switch
                    aria-label={grp.station}
                    aria-checked={mixed ? "mixed" : undefined}
                    checked={allAuto}
                    onChange={() => {
                      const next: GateCell = allAuto ? "stop" : "auto";
                      setCells({ ...cells, ...Object.fromEntries(grp.gates.map((g) => [g.id, next])) });
                      touch();
                    }}
                  />
                </span>
              )}
            </div>
          );
        }
        return (
          <section key={`${grp.station}-${i}`} className="settings-station" aria-label={grp.station || undefined}>
            {stationRow}
            <List className={grp.station !== "" ? "settings-gates settings-subgates" : "settings-gates"} listStyleType="none">
              {grp.gates.map((g) => (
                <List.Item key={g.id} data-gate={g.id} className={grp.station !== "" ? "settings-subgate" : undefined}>
                  <span>{g.label}</span>
                  {gateSwitch(g, g.name)}
                </List.Item>
              ))}
            </List>
          </section>
        );
      })}

      {props.saveSlot === undefined ? saveRow : props.saveSlot === null ? null : createPortal(saveRow, props.saveSlot)}

      {confirming ? (
        <LoosenDialog
          released={released}
          alwaysStop={settings.always_stop}
          onConfirm={() => void doSave()}
          onCancel={() => setConfirming(false)}
        />
      ) : null}
    </div>
  );
}
