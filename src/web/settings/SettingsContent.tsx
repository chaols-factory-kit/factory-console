import { Badge, Button, List, NumberInput, SegmentedControl, Switch } from "@mantine/core";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useSend } from "../actions/common.tsx";
import { ActionButton } from "../feedback/ActionButton.tsx";
import type { EventResult, GateCell, GateSettings, LoadKey } from "../../shared/model.ts";
import { LoadingScreen } from "../load/LoadingScreen.tsx";
import { usePageLoad } from "../load/usePageLoad.ts";
import { releasedGates, REQUIREMENTS_GATE } from "../../shared/effective.ts";
import { sendAction } from "../api.ts";
import { HelpButton } from "../help/HelpButton.tsx";
import { Icon } from "../icons/Icon.tsx";
import { SHOWCASE } from "../showcase/flag.ts";
import { Skel } from "../skeleton/Skel.tsx";
import { LoosenDialog } from "./LoosenDialog.tsx";
import { stationOf, type StationIcon } from "./stationOf.ts";

const STALE_MARK = "別人先改了";

const SETTINGS_KEYS: readonly LoadKey[] = ["gates", "factory"];
// 預覽參數照搬給 /load：選哪一種 factory.json、造慢、造失敗。github 模式 server 不看。
const PASS_PARAMS = ["seed-factory", "seed-page-slow", "seed-page-fail"];

export function settingsLoadUrl(search: string): string {
  const from = new URLSearchParams(search);
  const to = new URLSearchParams();
  for (const k of PASS_PARAMS) {
    const v = from.get(k);
    if (v !== null) to.set(k, v);
  }
  const qs = to.toString();
  return qs === "" ? "/api/settings/load" : `/api/settings/load?${qs}`;
}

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
  if (t === "") return { value: null, reason: "請填工人數，1 到 32 的整數" };
  if (!/^\d+$/.test(t)) return { value: null, reason: "要是 1 到 32 的整數" };
  const n = Number(t);
  if (n < 1 || n > 32) return { value: null, reason: "要在 1 到 32 之間" };
  return { value: n, reason: null };
}

type Save = (body: unknown) => Promise<EventResult>;

// helper-0、helper-1…是登記的第幾台輔機。
type Zone = "parallel" | "cells" | `helper-${number}`;
const helperIndex = (zone: Zone): number | null => (zone.startsWith("helper-") ? Number(zone.slice("helper-".length)) : null);
type ZoneStatus = { pending: boolean; error: string | null; done: boolean };
const IDLE: ZoneStatus = { pending: false, error: null, done: false };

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
              <span className="settings-switch-col">
                <Skel w={36} h={20} round />
              </span>
            </div>
          ) : (
            <>
              {/* 多格的站：標題列只有站名，沒有開關位置。 */}
              <div className="settings-station-row">
                <Skel w={72} h={18} />
              </div>
              <div className="settings-gates settings-subgates">
              {Array.from({ length: rows }, (_, ri) => (
                <div key={ri} className="settings-subgate" data-skel-row>
                  <Skel w={96} h={16} />
                  <span className="settings-switch-col">
                    <Skel w={36} h={20} round />
                  </span>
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
}): ReactNode {
  const load = props.load ?? fetchSettings;
  const save: Save = props.save ?? ((body) => sendAction("/api/settings", body));
  // 送出走共用的 hook：登記進送出紀錄、同一頁的儲存互相鎖住。結果另外留一份給這一頁的存檔列用。
  const lastResult = useRef<EventResult | null>(null);
  const { stateOf, send: post } = useSend(
    () => undefined,
    { task: null, actionKey: "-:settings", label: "儲存設定", group: "settings" },
    async (_path, body) => {
      const r = await save(body);
      lastResult.current = r;
      return r;
    },
  );
  const [settings, setSettings] = useState<GateSettings | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  // 每一區各一份草稿、各一組送出狀態。存的時候只送那一區。
  const [cells, setCells] = useState<Record<string, GateCell>>({});
  const [parallelText, setParallelText] = useState("");
  // 輔機的草稿：沒改過的那一台沒有值，畫已存的。
  const [helperTexts, setHelperTexts] = useState<Record<number, string>>({});
  const [status, setStatus] = useState<Partial<Record<Zone, ZoneStatus>>>({});
  const [confirming, setConfirming] = useState(false);
  const anyPending = Object.values(status).some((s) => s?.pending === true);

  // zone 指定要把哪一區的草稿換成已存值；其他區的草稿不動。
  const reload = useCallback(
    async (zone: Zone | "all"): Promise<void> => {
      try {
        const s = await load();
        setSettings(s);
        setLoadError(null);
        if (zone === "all" || zone === "cells") setCells({ ...s.cells });
        if (zone === "all" || zone === "parallel") setParallelText(s.parallel === null ? "" : String(s.parallel));
        const index = zone === "all" ? null : helperIndex(zone);
        if (zone === "all") setHelperTexts({});
        else if (index !== null) setHelperTexts(({ [index]: _saved, ...rest }) => rest);
      } catch (e) {
        setLoadError(e instanceof Error ? e.message : String(e));
      }
    },
    [load],
  );

  // 第一次讀：走 /api/settings/load，超過 1 秒才畫讀取畫面。
  // 展示版是靜態快照、沒有 /load，而呼叫端自己給了 load 的（測試）照舊直接讀。這兩種 pageUrl 是 null。
  const pageUrl = props.load !== undefined || SHOWCASE ? null : settingsLoadUrl(window.location.search);
  const page = usePageLoad<GateSettings>(pageUrl, SETTINGS_KEYS);

  useEffect(() => {
    if (pageUrl === null) void reload("all");
    // 只在掛上時讀一次。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const s = page.body;
    if (s === undefined) return;
    setSettings(s);
    setLoadError(null);
    setCells({ ...s.cells });
    setParallelText(s.parallel === null ? "" : String(s.parallel));
    setHelperTexts({});
  }, [page.body]);

  // 展示版：畫快照裡的設定，全部唯讀，不畫存檔列、不掛確認視窗。
  if (loadError !== null) return <p role="alert" className="settings-error">設定讀不到：{loadError}</p>;
  if (settings === null) {
    if (pageUrl !== null && page.visible && page.load !== null) {
      return <LoadingScreen state={page.load} only={SETTINGS_KEYS.slice()} compact noTip title="正在讀取設定" />;
    }
    return <SettingsSkeleton />;
  }
  if (settings.status !== "ok") {
    return <p role="alert" className="settings-error">設定讀不到：{settings.error ?? "原因不明"}</p>;
  }

  const gates = settings.gates;
  const parallel = parseParallel(parallelText);
  const original = settings.parallel === null ? "" : String(settings.parallel);
  const parallelDirty = parallelText.trim() !== original;
  const cellsDirty = gates.some((g) => cells[g.id] !== settings.cells[g.id]);
  const parallelReasonShown = parallelText.trim() !== "" || settings.parallel !== null ? parallel.reason : null;
  const canSaveCells = settings.saveable && cellsDirty && !anyPending;

  const matched = settings.presets.find((p) => gates.every((g) => p.gates[g.id] === cells[g.id]));
  const currentPreset = gates.some((g) => cells[g.id] === "unreadable") ? "unreadable" : (matched?.id ?? "custom");

  const releasedIds = releasedGates(settings.cells, cells);
  const released = gates.filter((g) => releasedIds.includes(g.id));
  const helpers = settings.helpers ?? [];

  const setZone = (zone: Zone, s: ZoneStatus): void => setStatus((prev) => ({ ...prev, [zone]: s }));
  // 廠主下一次改動那一區：清掉那一區上一次的結果，存檔列才會收起來。
  const touch = (zone: Zone): void => setZone(zone, IDLE);
  const revert = (zone: Zone): void => {
    const index = helperIndex(zone);
    if (zone === "cells") setCells({ ...settings.cells });
    else if (index === null) setParallelText(original);
    else setHelperTexts(({ [index]: _draft, ...rest }) => rest);
    touch(zone);
  };

  const doSave = async (zone: Zone): Promise<void> => {
    let body: unknown;
    let label = "儲存決定模式";
    const index = helperIndex(zone);
    if (zone === "parallel") {
      if (parallel.value === null) return;
      body = { parallel: parallel.value, sha: settings.factory_sha };
      label = "儲存同時做幾筆";
    } else if (index !== null) {
      const value = parseParallel(helperTexts[index] ?? "").value;
      if (value === null) return;
      body = { machine: { index, slots: value }, sha: settings.factory_sha };
      label = `儲存${helpers[index]?.label ?? "輔機"}的工人數`;
    } else {
      body = { cells, sha: settings.factory_sha };
    }
    setConfirming(false);
    setZone(zone, { pending: true, error: null, done: false });
    lastResult.current = null;
    await post("/api/settings", body, { actionKey: `-:settings-${zone}`, label, doneLabel: "已儲存設定" });
    const r = lastResult.current as EventResult | null;
    if (r === null) {
      // 送出時被攔下（展示版）或沒有結果：不留在送出中
      setZone(zone, IDLE);
      return;
    }
    if (r.ok) {
      // 讀回來才算完：重讀完成之前另一區的儲存不開放（要拿新的 sha）。
      await reload(zone);
      setZone(zone, { pending: false, error: null, done: true });
    } else {
      setZone(zone, { pending: false, error: r.error, done: false });
      if (r.error.includes(STALE_MARK)) {
        // 別人改過 factory.json，輔機的順序可能換了：第幾台的草稿不能留著。
        setHelperTexts({});
        await reload(zone);
      }
    }
  };

  const onSaveCells = (): void => {
    if (released.length > 0) setConfirming(true);
    else void doSave("cells");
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

  // 一區的存檔列：改了才有按鈕；存完只留狀態字。
  const saveRow = (
    zone: Zone,
    dirty: boolean,
    canSave: boolean,
    onSave: () => void,
    cls: string,
    note: string | null,
  ): ReactNode => {
    const st = status[zone] ?? IDLE;
    if (!dirty && !st.pending && st.error === null && !st.done) return null;
    return (
      <div className={`settings-save ${cls}`}>
        <span className="settings-save-status">
          {dirty && note !== null ? <span>{note}</span> : null}
          {st.done && st.error === null && !st.pending ? <span role="status">已儲存</span> : null}
        </span>
        {dirty ? (
          <span className="settings-save-actions">
            <Button variant="default" disabled={st.pending} onClick={() => revert(zone)}>還原</Button>
            <ActionButton
              primary
              label="儲存"
              doneLabel="已儲存"
              actionKey={`-:settings-${zone}`}
              state={stateOf(`-:settings-${zone}`)}
              disabled={!canSave}
              onClick={onSave}
            />
          </span>
        ) : null}
      </div>
    );
  };

  // 一台一格：一列「標題、數字框」，底下是那一格自己的存檔列。
  const workerRow = (row: {
    zone: Zone;
    label: string;
    text: string;
    dirty: boolean;
    value: number | null;
    reason: string | null;
    onText: (text: string) => void;
    // 已存的位子數是 0：格子照畫 0，不被數字框夾成 1。
    parked?: boolean;
  }): ReactNode => (
    <div key={row.zone} className={row.zone === "parallel" ? "settings-zone-parallel" : "settings-zone-helper"} data-workers>
      <div className="settings-row settings-parallel-row">
        <label htmlFor={`settings-${row.zone}-input`} className="settings-row-label">{row.label}</label>
        <span className="settings-parallel-field">
          {row.reason !== null ? <span className="settings-error" role="alert">{row.reason}</span> : null}
          {row.parked === true && !row.dirty ? <span className="settings-parked">不派工</span> : null}
          <NumberInput
            id={`settings-${row.zone}-input`}
            className="settings-parallel"
            classNames={{ input: "settings-parallel-input" }}
            aria-label={row.label}
            aria-invalid={row.reason !== null}
            min={row.parked === true ? 0 : 1}
            max={32}
            w={72}
            value={row.text}
            readOnly={SHOWCASE}
            disabled={SHOWCASE}
            onChange={(v) => {
              if (SHOWCASE) return;
              row.onText(String(v));
              touch(row.zone);
            }}
          />
        </span>
      </div>
      {SHOWCASE
        ? null
        : saveRow(row.zone, row.dirty, settings.saveable && row.dirty && row.value !== null && !anyPending, () => void doSave(row.zone), "settings-save-small", null)}
    </div>
  );

  const autoCount = (p: GateSettings["presets"][number]): number => gates.filter((g) => p.gates[g.id] === "auto").length;
  const presetNote = (n: number): string =>
    gates.length > 0 && n === gates.length ? "全自動" : n === 0 ? "全親自" : `${n} 關自動`;

  return (
    <div className="settings-content">
      {workerRow({
        zone: "parallel",
        label: helpers.length === 0 ? "工人數" : "主機的工人數",
        text: parallelText,
        dirty: parallelDirty,
        value: parallel.value,
        reason: parallelReasonShown,
        onText: setParallelText,
      })}
      {helpers.map((h, i) => {
        const saved = String(h.slots);
        const text = helperTexts[i] ?? saved;
        const dirty = text.trim() !== saved;
        const parsed = parseParallel(text);
        return workerRow({
          zone: `helper-${i}`,
          label: `${h.label}的工人數`,
          text,
          dirty,
          value: parsed.value,
          // 只有改過那一格才檢查：位子 0 打開時不是錯誤。
          reason: dirty ? parsed.reason : null,
          onText: (next) => setHelperTexts((prev) => ({ ...prev, [i]: next })),
          parked: h.slots === 0,
        });
      })}

      <hr className="settings-divider" />

      <div className="settings-zone-gates">
      <div className="settings-row settings-gates-head">
        <h3 className="settings-title">決定模式</h3>
        <HelpButton block="決定模式" />
        {currentPreset === "custom" ? <Badge variant="light" className="settings-custom">自訂</Badge> : null}
      </div>

      <SegmentedControl
        className="settings-presets"
        fullWidth
        disabled={SHOWCASE}
        aria-label="模式"
        value={currentPreset === "custom" || currentPreset === "unreadable" ? "" : currentPreset}
        data={settings.presets.map((p) => {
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
          if (SHOWCASE) return;
          const p = settings.presets.find((x) => x.id === id);
          if (p === undefined) return;
          setCells({ ...p.gates });
          touch("cells");
        }}
      />

      {groups.map((grp, i) => {
        const title = (
          <h4 className="settings-station-title">
            {grp.icon !== null ? <Icon of={grp.icon} size={16} /> : null}
            <span>{grp.station}</span>
          </h4>
        );
        const gateSwitch = (g: { id: string; name: string }, label: string): ReactNode => {
          const v = cells[g.id];
          if (g.id === REQUIREMENTS_GATE && v !== "unreadable") {
            return (
              <span className="settings-three-col">
                <SegmentedControl
                  className="settings-three"
                  size="xs"
                  aria-label={label}
                  disabled={SHOWCASE}
                  value={v ?? ""}
                  data={REQUIREMENTS_OPTIONS}
                  onChange={(next) => {
                    if (SHOWCASE) return;
                    setCells({ ...cells, [g.id]: next as GateCell });
                    touch("cells");
                  }}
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
                  checked={cells[g.id] === "auto"}
                  disabled={SHOWCASE}
                  onChange={(e) => {
                    if (SHOWCASE) return;
                    setCells({ ...cells, [g.id]: e.currentTarget.checked ? "auto" : "stop" });
                    touch("cells");
                  }}
                />
              </span>
            )}
          </span>
          );
        };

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

        // 一站有多格：站列只有圖示與站名，沒有開關；開關在底下各格。
        const stationRow: ReactNode = grp.station !== "" ? <div className="settings-station-row">{title}</div> : null;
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

      {SHOWCASE ? null : saveRow("cells", cellsDirty, canSaveCells, onSaveCells, "settings-save-large", "決定模式有改動，還沒存")}
      </div>

      {!SHOWCASE && confirming ? (
        <LoosenDialog
          released={released}
          alwaysStop={settings.always_stop}
          onConfirm={() => void doSave("cells")}
          onCancel={() => setConfirming(false)}
        />
      ) : null}
    </div>
  );
}
