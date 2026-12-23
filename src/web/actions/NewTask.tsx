import { Button, Radio, Stack, Text, Textarea, TextInput } from "@mantine/core";
import { useEffect, useState, type ReactNode } from "react";
import { releasedGates } from "../../shared/effective.ts";
import type { EventResult, GateSettings } from "../../shared/model.ts";
import { sendAction } from "../api.ts";
import { SHOWCASE } from "../showcase/flag.ts";
import { LoosenDialog } from "../settings/LoosenDialog.tsx";
import { useGateSettingsContext } from "../settings/GateSettingsContext.tsx";
import { ActionButton } from "../feedback/ActionButton.tsx";
import { useSend } from "./common.tsx";

type SendFn = (path: string, body: unknown) => Promise<EventResult>;

// 新任務：標題、內文，與「照預設，還是這筆另外設」。
// 照預設不帶任何標籤；另外設只帶一個模式標籤，不帶狀態標籤（狀態標籤由工人整理）。
// settings 沒給就用 App 讀的那一份（GateSettingsContext）；沒有或 null 是讀不到，只能照預設。
// onDirtyChange：標題或內文有字就通知 true，都空就 false（視窗用它決定點外面關不關）。
export function NewTask({
  onDone,
  onDirtyChange,
  settings: given,
  send: transport = (path, body) => sendAction(path, body),
}: {
  onDone?: () => void;
  onDirtyChange?: (dirty: boolean) => void;
  settings?: GateSettings | null;
  send?: SendFn;
}): ReactNode {
  const fromContext = useGateSettingsContext();
  const settings = given === undefined ? fromContext : given;
  const usable = settings !== null && settings.status === "ok" ? settings : null;

  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [mode, setMode] = useState<"default" | "own">("default");
  const [chosen, setChosen] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  // 新任務還沒有編號，沒有哪一筆可以重抓；開在別的地方的視窗由 onDone 自己關。
  const { stateOf, send } = useSend(
    onDone,
    { task: null, actionKey: "-:new-task", label: "開新任務", doneLabel: "已開新任務", group: "new-task" },
    transport,
  );
  const dirty = title !== "" || body !== "";
  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  const preset = usable?.presets.find((p) => p.label === chosen) ?? null;
  const own = mode === "own" && usable !== null;
  const defaultName = usable === null ? null : (usable.presets.find((p) => p.id === usable.preset)?.name ?? "自訂");
  const released = usable !== null && own && preset !== null ? releasedGates(usable.cells, preset.gates) : [];

  const doSend = async (): Promise<void> => {
    setAsking(false);
    const payload = own && chosen !== null ? { title, body, labels: [chosen] } : { title, body };
    await send("/api/tasks", payload);
  };

  const needsChoice = own && chosen === null;
  if (SHOWCASE) return null;
  return (
    <section className="new-task" aria-label="新任務">
      <h2>新任務</h2>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (released.length > 0) setAsking(true);
          else void doSend();
        }}
      >
        <Stack gap="xs">
          <TextInput label="標題" value={title} onChange={(e) => setTitle(e.currentTarget.value)} required />
          <Textarea label="內文" value={body} onChange={(e) => setBody(e.currentTarget.value)} />
          <Text size="sm" className="new-task-note">會原樣送出，之後由工人整理</Text>
          {usable === null ? null : (
            <>
              <Radio.Group
                label="關卡模式"
                value={mode}
                onChange={(v) => {
                  setMode(v === "own" ? "own" : "default");
                  if (v !== "own") setChosen(null);
                }}
              >
                <Stack gap={4} mt={4}>
                  <Radio value="default" label="照預設" />
                  <Radio value="own" label="這筆另外設" />
                </Stack>
              </Radio.Group>
              <Text size="sm" className="new-task-default">現在的預設：{defaultName}</Text>
              {mode === "own" ? (
                <div role="group" aria-label="這筆的模式" className="new-task-presets">
                  {usable.presets.map((p) => (
                    <Button key={p.id} variant="default" aria-pressed={chosen === p.label} onClick={() => setChosen(p.label)}>
                      {p.name}
                    </Button>
                  ))}
                </div>
              ) : null}
            </>
          )}
          <ActionButton
            type="submit"
            primary
            label="開任務"
            doneLabel="已開任務"
            actionKey="-:new-task"
            state={stateOf()}
            disabled={title.trim() === "" || needsChoice}
          />
        </Stack>
      </form>
      {asking && usable !== null ? (
        <LoosenDialog
          released={released.map((id) => ({ id, name: usable.gates.find((g) => g.id === id)?.name ?? id }))}
          alwaysStop={usable.always_stop}
          onConfirm={() => void doSend()}
          onCancel={() => setAsking(false)}
        />
      ) : null}
    </section>
  );
}
