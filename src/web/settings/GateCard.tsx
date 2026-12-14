import { Button, List } from "@mantine/core";
import { useState, type ReactNode } from "react";
import { effective, releasedGates } from "../../shared/effective.ts";
import type { EventResult, GateCell, GateSettings, Task } from "../../shared/model.ts";
import { reloadPage } from "../actions/common.tsx";
import { sendAction } from "../api.ts";
import { SHOWCASE } from "../showcase/flag.ts";
import { LoosenDialog } from "./LoosenDialog.tsx";

export type SendFn = (path: string, body: unknown) => Promise<EventResult>;
const defaultSend: SendFn = (path, body) => sendAction(path, body);

const CELL_TEXT: Record<GateCell, string> = {
  stop: "人決定",
  "stop-if-ui": "有畫面才停",
  auto: "自動決定",
  unreadable: "讀不懂",
};

const SOURCE_TEXT = { own: "這一筆另外設的", default: "整座工廠的預設" } as const;

// 任務頁的模式卡。顯示這一筆實際生效的五格與來源，下面四顆模式加「照預設」。
// 子任務沿用主任務時、已關掉的任務、設定讀不到時都不給改。每按一次只作用在這一筆。
export function GateCard(props: {
  task: Task;
  parent?: Task | null;
  settings: GateSettings | null;
  send?: SendFn;
  onDone?: () => void;
}): ReactNode {
  const { task, settings } = props;
  const send = props.send ?? defaultSend;
  const onDone = props.onDone ?? reloadPage;
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [asking, setAsking] = useState<{ add: string | null; name: string; to: Record<string, GateCell> } | null>(null);

  if (SHOWCASE) return null;
  if (settings === null) return null;
  if (settings.status !== "ok") return null;

  const eff = effective(task, settings, props.parent ?? null);
  const seen = task.gate_labels ?? [];
  const sourceText =
    eff.source === "parent" && props.parent ? `沿用主任務（#${props.parent.number}）` : SOURCE_TEXT[eff.source === "parent" ? "default" : eff.source];
  const editable = task.state === "open" && eff.source !== "parent";

  const submit = async (add: string | null, name: string): Promise<void> => {
    setAsking(null);
    setError(null);
    setDone(null);
    setPending(true);
    const r = await send(`/api/tasks/${task.number}/gate`, { seen, add });
    setPending(false);
    if (r.ok) {
      setDone(`已換成「${name}」`);
      onDone();
    } else {
      setError(r.error);
    }
  };

  const choose = (add: string | null, name: string, to: Record<string, GateCell>): void => {
    // 以這一筆現在實際生效的五格為準判斷是不是改鬆。
    if (releasedGates(eff.cells, to).length > 0) setAsking({ add, name, to });
    else void submit(add, name);
  };

  const released = asking === null ? [] : releasedGates(eff.cells, asking.to);

  return (
    <section data-block="gate-card" aria-label="關卡模式" className="gate-card">
      <h3>關卡模式</h3>
      <p className="gate-source">{sourceText}</p>
      {eff.multiple ? <p role="note" className="gate-multiple">帶了兩個模式標籤，照順序取第一個</p> : null}
      <List className="gate-cells" listStyleType="none">
        {settings.gates.map((g) => (
          <List.Item key={g.id} data-gate={g.id}>
            {g.name}：{CELL_TEXT[eff.cells[g.id] ?? "unreadable"]}
          </List.Item>
        ))}
      </List>
      {editable ? (
        <div className="gate-choices" role="group" aria-label="換模式">
          {settings.presets.map((p) => (
            <Button key={p.id} variant="default" disabled={pending} onClick={() => choose(p.label, p.name, p.gates)}>
              {p.name}
            </Button>
          ))}
          <Button variant="default" disabled={pending} onClick={() => choose(null, "照預設", settings.cells)}>
            照預設
          </Button>
        </div>
      ) : (
        <p className="gate-locked">
          {task.state !== "open" ? "任務已經關掉，不能改模式" : "子任務沿用主任務，要改請到主任務"}
        </p>
      )}
      {pending ? <span role="status">送出中</span> : null}
      {error !== null ? <p role="alert" className="send-error">送出失敗：{error}</p> : null}
      {done !== null && error === null ? <p role="status">{done}</p> : null}
      {asking !== null ? (
        <LoosenDialog
          released={released.map((id) => ({ id, name: settings.gates.find((g) => g.id === id)?.name ?? id }))}
          alwaysStop={settings.always_stop}
          onConfirm={() => void submit(asking.add, asking.name)}
          onCancel={() => setAsking(null)}
        />
      ) : null}
    </section>
  );
}
