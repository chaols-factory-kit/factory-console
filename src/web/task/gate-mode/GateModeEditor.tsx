// 能改的「決定模式」：開關、儲存列、提示、改鬆提醒（specs/task-decide-mode/design.md 第 6 節「任務頁改」）。
// 能不能存、要不要提醒一律照 judge，這裡只畫。原稿：docs/design/task-decide-mode/mock.html。
import { Button, List } from "@mantine/core";
import { useCallback, useEffect, useState, type MutableRefObject, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { effective, REVIEW_GATE, VERIFY_GATE } from "../../../shared/effective.ts";
import { CLOSED_TIP, judge } from "../../../shared/gate-change.ts";
import { gateSettingLabels, targetLabels } from "../../../shared/gate-labels.ts";
import { gateStates } from "../../../shared/gate-states.ts";
import type { GateCell, GateJudgement, GateState, GateStateResponse } from "../../../shared/model.ts";
import { useSend } from "../../actions/common.tsx";
import { sendAction } from "../../api.ts";
import { ActionButton } from "../../feedback/ActionButton.tsx";
import { useBackCloses } from "../../overlayHistory.ts";
import { LoosenDialog } from "../../settings/LoosenDialog.tsx";
import { SHOWCASE } from "../../showcase/flag.ts";
import css from "./gateMode.module.css";
import { GateModeFields, VALUE_WORD } from "./GateModeFields.tsx";
import { gateUrl } from "./useGateState.ts";

const SAVED_TIP = "已儲存，下一次派工起生效。";
const CHILDREN_TIP = "審查與驗證只套用在沒有另外設的子任務。";
// server 回這兩種：任務上的標籤已經不是打開時看到的，手上的改動不能再用。
const LABELS_MOVED = ["別人先改了", "只改了一半"];

// 過了的關卡寫原因，不給開關。
const STATE_WORD: Partial<Record<GateState, string>> = {
  passed: "已經過了",
  preapproved: "已經先核准，不會停",
  "round-passed": "這一輪過了",
  queued: "已排進合併，不會停",
  "no-spec": "不寫規格，不會停",
};

// null 是照預設。
type Draft = Record<string, GateCell> | null;
type Confirm = NonNullable<GateJudgement["confirm"]>;
type Loaded = Extract<GateStateResponse, { ok: true }>;

const sameSet = (a: string[], b: string[]): boolean => a.length === b.length && a.every((x) => b.includes(x));

const word = (state: string, text: string): ReactNode => <span data-gate-state={state}>{text}</span>;

// 提醒裡「照樣停的」下面那一段：派工可能馬上做什麼、跟著變鬆的子任務。
function ConfirmExtra({ confirm }: { confirm: Confirm }): ReactNode {
  const who = confirm.children.some((c) => c.waiting) ? "有任務" : "這一筆";
  return (
    <>
      {confirm.merge ? (
        <p className={css.tip} data-warn>{`${who}正在等你看證據。按「我了解」之後，派工可能在一分鐘內直接合併。`}</p>
      ) : null}
      {confirm.proceed ? (
        <p className={css.tip} data-warn>{`${who}正在等你。按「我了解」之後，派工可能在一分鐘內直接往下走。`}</p>
      ) : null}
      {confirm.children.length === 0 ? null : (
        <div data-part="gate-children">
          <p className={css.childrenTitle}>會跟著變鬆的子任務</p>
          <List className="loosen-list">
            {confirm.children.map((c) => (
              <List.Item key={c.number} className={css.child}>
                <span>
                  #{c.number} {c.title}
                </span>
                {c.running ? <span className={`chip ${css.mark}`}>工人正在跑</span> : null}
                {c.waiting ? <span className={`chip ${css.mark}`}>正在等你</span> : null}
              </List.Item>
            ))}
          </List>
        </div>
      )}
    </>
  );
}

export function GateModeEditor({
  response,
  mobile,
  escLayer,
  onReload,
}: {
  response: Loaded;
  mobile: boolean;
  // 提醒開著時放「關掉提醒」：外層收到 Esc 先叫它，不關決定模式。
  escLayer: MutableRefObject<(() => void) | null>;
  onReload: () => void;
}): ReactNode {
  const { settings, children } = response;
  const parent = response.parent === "unreadable" ? null : response.parent;
  const number = response.task.number;
  // 廠主動過的草稿，與動手那一刻任務帶的標籤。儲存時送它：之後被別人改過，server 會擋。
  const [edit, setEdit] = useState<{ draft: Draft; seen: string[] } | null>(null);
  // 剛存好的：重讀回來的標籤還是舊的時候照存的畫。預覽的模擬送出一個標籤都不寫。
  const [saved, setSaved] = useState<{ before: string[]; after: string[] } | null>(null);
  const [result, setResult] = useState<{ ok: true; after: string[] } | { ok: false; error: string } | null>(null);
  // 提醒開著時的內容。開的那一刻定住：看的時候狀況變了，ack 對不上，server 會請他再看一次。
  const [asking, setAsking] = useState<Confirm | null>(null);

  const marks = (list: string[]): string[] => gateSettingLabels(list, settings);
  const read = response.task.gate_labels;
  const labels =
    edit?.seen ??
    (saved !== null && sameSet(marks(read), saved.before) ? [...read.filter((l) => !saved.before.includes(l)), ...saved.after] : read);
  const task = { ...response.task, gate_labels: labels };
  // 讀到的標籤一動過，存過的那一份就丟掉：之後又變回舊的（派工會撕回去），要照讀到的畫。
  const moved = saved !== null && !sameSet(marks(read), saved.before);
  useEffect(() => {
    if (moved) setSaved(null);
  }, [moved]);

  const gates = effective(task, settings, parent);
  const states = gateStates(task, gates, parent !== null);
  const closed = task.state === "closed";
  const stored: Draft = marks(labels).length === 0 ? null : gates.cells;
  const draft = edit === null ? stored : edit.draft;
  const unset = effective({ gate_labels: labels.filter((l) => !marks(labels).includes(l)) }, settings, parent).cells;
  const judged = judge({ ...response, task }, draft);
  const dirty = edit !== null && judged.dirty;

  const actionKey = `${number}:gate`;
  const { send, pending, stateOf } = useSend(
    undefined,
    { task: number, actionKey, label: "儲存決定模式", doneLabel: "已儲存" },
    async (path, body) => {
      const r = await sendAction(path, body);
      const sent = body as { seen: string[]; cells: Draft };
      if (r.ok) {
        const after = targetLabels(sent.cells, settings) ?? [];
        setSaved({ before: marks(sent.seen), after });
        setEdit(null);
        setResult({ ok: true, after });
      } else {
        setResult({ ok: false, error: r.error });
        if (LABELS_MOVED.some((m) => r.error.includes(m))) {
          setEdit(null);
          setSaved(null);
        }
      }
      onReload();
      return r;
    },
  );

  const change = (next: Draft): void => {
    setResult(null);
    setEdit({ draft: next, seen: labels });
  };
  const undo = (): void => {
    setResult(null);
    setEdit(null);
  };
  const save = (ack: string | null): void => {
    // 展示版畫不到這個元件（外層分掉了）；照共同的規矩，送出點自己也擋。
    if (SHOWCASE) return;
    setAsking(null);
    setResult(null);
    void send(gateUrl(number, "gate", window.location.search), { seen: labels, cells: draft, ack });
  };
  const onSave = (): void => {
    if (judged.confirm === null) save(null);
    else setAsking(judged.confirm);
  };

  const cancel = useCallback((): void => setAsking(null), []);
  useBackCloses(asking !== null, cancel, mobile);
  useEffect(() => {
    escLayer.current = asking === null ? null : cancel;
    return () => {
      escLayer.current = null;
    };
  }, [asking, cancel, escLayer]);

  // PR 排進合併或合併了：五關都改不到。
  const gone = task.pull === "merged" || task.queue === "queued";
  // 主任務的審查與驗證還會套到子任務身上，自己過了也照給開關。
  const forChildren = children !== "unreadable" && children.length > 0;

  const row = (id: string): { control: boolean; note?: ReactNode } | undefined => {
    // 原稿「已關掉」：合併過的那一輪，審查寫「這一輪過了」。
    const state = closed && id === REVIEW_GATE && states[id] === "passed" ? "round-passed" : states[id]!;
    const done = STATE_WORD[state];
    const shared = forChildren && (id === REVIEW_GATE || id === VERIFY_GATE);
    if (closed || (gone && !shared)) {
      if (done !== undefined) return { control: false, note: word(state, done) };
      return { control: false, note: closed ? VALUE_WORD[gates.cells[id]!] : word("passed", "已經過了") };
    }
    if (done !== undefined && !shared) return { control: false, note: word(state, done) };
    return { control: true, note: state === "waiting" ? <span className={css.waiting}>正在等你</span> : undefined };
  };

  const tip = (text: string, warn = false): ReactNode => (
    <p className={css.tip} data-warn={warn || undefined} role="status">
      {text}
    </p>
  );

  return (
    <>
      <GateModeFields
        settings={settings}
        value={draft ?? unset}
        source={draft === null ? "base" : "own"}
        hasParent={parent !== null}
        disabled={closed || pending}
        row={row}
        onSource={(next) => change(next === "base" ? null : (stored ?? unset))}
        onChange={change}
      />
      {gates.unread === null ? null : tip(`關卡標籤讀不懂，五關都停。${gates.unread}`, true)}
      {forChildren && !closed ? <p className={css.tip}>{CHILDREN_TIP}</p> : null}
      {closed ? tip(CLOSED_TIP) : null}
      {result !== null && !result.ok ? tip(`送出失敗：${result.error}`, true) : null}
      {result?.ok === true && edit === null && sameSet(marks(labels), result.after) ? tip(SAVED_TIP) : null}
      {!closed && dirty && judged.tip !== null ? tip(judged.tip, judged.warn) : null}
      {closed ? null : (
        <div className={css.save} data-part="gate-save">
          <span className={css.dirty}>{dirty ? "有改動，還沒存" : ""}</span>
          <Button type="button" variant="default" disabled={!dirty || pending} onClick={undo}>
            還原
          </Button>
          <ActionButton
            primary
            label="儲存"
            doneLabel="已儲存"
            actionKey={actionKey}
            state={stateOf(actionKey)}
            disabled={!(dirty && judged.canSave)}
            onClick={onSave}
          />
        </div>
      )}
      {asking === null
        ? null
        : createPortal(
            <LoosenDialog
              className={mobile ? `${css.ask} ${css.askTouch}` : css.ask}
              title="你要把這幾格改成更自動："
              released={asking.released.map((id) => ({ id, name: settings.gates.find((g) => g.id === id)?.name ?? id }))}
              alwaysStop={settings.always_stop}
              extra={<ConfirmExtra confirm={asking} />}
              onConfirm={() => save(asking.ack)}
              onCancel={cancel}
            />,
            document.body,
          )}
    </>
  );
}
