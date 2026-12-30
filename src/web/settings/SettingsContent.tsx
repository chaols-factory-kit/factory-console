import { Button, NumberInput } from "@mantine/core";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useSend } from "../actions/common.tsx";
import { ActionButton } from "../feedback/ActionButton.tsx";
import type { EventResult, GateCell, GateSettings, LoadKey } from "../../shared/model.ts";
import { LoadingScreen } from "../load/LoadingScreen.tsx";
import { usePageLoad } from "../load/usePageLoad.ts";
import { releasedGates } from "../../shared/effective.ts";
import { RESERVED_WORKERS, totalWorkers } from "../../shared/machines.ts";
import { sendAction } from "../api.ts";
import { MachineName } from "../machines/MachineName.tsx";
import { addressText, useAddresses } from "../machines/useAddresses.ts";
import { SHOWCASE } from "../showcase/flag.ts";
import { Skel } from "../skeleton/Skel.tsx";
import { DecideModeFields } from "./DecideModeFields.tsx";
import { LoosenDialog } from "./LoosenDialog.tsx";
import { WorkerTotalTip } from "./WorkerTotalTip.tsx";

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

type Range = { min: number; max: number };
// 輔機的位子數；主機填的是總數，多算固定留下的那一個（specs/worker-total）。
const HELPER_RANGE: Range = { min: 1, max: 32 };
const MAIN_RANGE: Range = { min: HELPER_RANGE.min + RESERVED_WORKERS, max: HELPER_RANGE.max + RESERVED_WORKERS };

export function parseParallel(text: string, { min, max }: Range = HELPER_RANGE): { value: number | null; reason: string | null } {
  const t = text.trim();
  if (t === "") return { value: null, reason: `請填工人數，${min} 到 ${max} 的整數` };
  if (!/^\d+$/.test(t)) return { value: null, reason: `要是 ${min} 到 ${max} 的整數` };
  const n = Number(t);
  if (n < min || n > max) return { value: null, reason: `要在 ${min} 到 ${max} 之間` };
  return { value: n, reason: null };
}

// 主機數字框的字：dispatch.parallel 換成總數。沒有原值就空著。
const totalText = (parallel: number | null): string => String(totalWorkers(parallel) ?? "");

type Save = (body: unknown) => Promise<EventResult>;

// helper-0、helper-1…是登記的第幾台輔機。
type Zone = "parallel" | "cells" | `helper-${number}`;
const helperIndex = (zone: Zone): number | null => (zone.startsWith("helper-") ? Number(zone.slice("helper-".length)) : null);
type ZoneStatus = { pending: boolean; error: string | null; done: boolean };
const IDLE: ZoneStatus = { pending: false, error: null, done: false };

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
  // 有輔機才讀位址（specs/machine-address requirements 1.9）。
  const addresses = useAddresses((settings?.helpers?.length ?? 0) > 0);
  const anyPending = Object.values(status).some((s) => s?.pending === true);

  // zone 指定要把哪一區的草稿換成已存值；其他區的草稿不動。
  const reload = useCallback(
    async (zone: Zone | "all"): Promise<void> => {
      try {
        const s = await load();
        setSettings(s);
        setLoadError(null);
        if (zone === "all" || zone === "cells") setCells({ ...s.cells });
        if (zone === "all" || zone === "parallel") setParallelText(totalText(s.parallel));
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
    setParallelText(totalText(s.parallel));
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
  const parallel = parseParallel(parallelText, MAIN_RANGE);
  const original = totalText(settings.parallel);
  const parallelDirty = parallelText.trim() !== original;
  const cellsDirty = gates.some((g) => cells[g.id] !== settings.cells[g.id]);
  const parallelReasonShown = parallelText.trim() !== "" || settings.parallel !== null ? parallel.reason : null;
  const canSaveCells = settings.saveable && cellsDirty && !anyPending;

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
      // 寫進 factory.json 的是原值，不含固定留下的那一個。
      body = { parallel: parallel.value - RESERVED_WORKERS, sha: settings.factory_sha };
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

  // 一台一格：一列「名稱、數字框」，底下是那一格自己的存檔列。
  const workerRow = (row: {
    zone: Zone;
    // 數字框的無障礙名稱。
    label: string;
    // 左邊寫的名稱與下一行的位址。
    name: string;
    address?: string | undefined;
    // 名稱右邊的圖示。有它時 <label> 只包名稱：圖示放在裡面，點它會把焦點帶到數字框。
    tip?: ReactNode;
    range: Range;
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
        {row.tip === undefined ? (
          <label htmlFor={`settings-${row.zone}-input`} className="settings-row-label">
            <MachineName label={row.name} address={row.address} />
          </label>
        ) : (
          <span className="settings-row-label">
            <MachineName label={<label htmlFor={`settings-${row.zone}-input`}>{row.name}</label>} address={row.address} after={row.tip} />
          </span>
        )}
        <span className="settings-parallel-field">
          {row.reason !== null ? <span className="settings-error" role="alert">{row.reason}</span> : null}
          {row.parked === true && !row.dirty ? <span className="settings-parked">不派工</span> : null}
          <NumberInput
            id={`settings-${row.zone}-input`}
            className="settings-parallel"
            classNames={{ input: "settings-parallel-input" }}
            aria-label={row.label}
            aria-invalid={row.reason !== null}
            min={row.parked === true ? 0 : row.range.min}
            max={row.range.max}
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

  return (
    <div className="settings-content">
      {helpers.length === 0 ? null : (
        <div className="settings-row settings-gates-head">
          <h3 className="settings-title">工人數</h3>
        </div>
      )}
      {workerRow({
        zone: "parallel",
        label: helpers.length === 0 ? "工人數" : "主機的工人數",
        name: helpers.length === 0 ? "工人數" : "主機",
        address: helpers.length === 0 ? undefined : addressText(addresses, "main"),
        tip: <WorkerTotalTip total={parallel.value ?? totalWorkers(settings.parallel)} />,
        range: MAIN_RANGE,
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
          name: h.label,
          address: addressText(addresses, `h${i}`),
          range: HELPER_RANGE,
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
        <DecideModeFields
          gates={gates}
          presets={settings.presets}
          value={cells}
          disabled={SHOWCASE}
          onChange={(next) => {
            setCells(next);
            touch("cells");
          }}
        />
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
