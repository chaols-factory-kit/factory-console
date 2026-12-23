import { Button, List, Textarea, TextInput } from "@mantine/core";
import { useState, type FormEvent, type ReactNode } from "react";
import { releasedGates } from "../../shared/effective.ts";
import type { EventResult } from "../../shared/model.ts";
import { useSend } from "../actions/common.tsx";
import { ActionButton } from "../feedback/ActionButton.tsx";
import { costOf } from "../settings/costs.ts";
import { useGateSettingsContext } from "../settings/GateSettingsContext.tsx";
import { SHOWCASE } from "../showcase/flag.ts";

// 手機新任務頁：標題、內文、決定模式、開任務。
// 照預設只送 title 與 body；另外設只多帶一個模式標籤，不帶狀態標籤。放掉關卡先在頁內確認。
// 成功只清欄位、不整頁重讀。設定讀不到（null 或 status 不是 ok）就不畫決定模式。
export function MobileNewTask(): ReactNode {
  const settings = useGateSettingsContext();
  const usable = settings !== null && settings.status === "ok" ? settings : null;

  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [mode, setMode] = useState<"default" | "own">("default");
  const [chosen, setChosen] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [done, setDone] = useState<Extract<EventResult, { ok: true }> | null>(null);
  // 新任務還沒有編號，成功不重抓；只清欄位。失敗在右上角的卡裡。
  const { stateOf, send: post } = useSend(
    (r) => {
      setTitle("");
      setBody("");
      setMode("default");
      setChosen(null);
      if (r?.ok === true) setDone(r);
    },
    { task: null, actionKey: "-:new-task", label: "開新任務", doneLabel: "已開新任務", group: "m:new-task:-" },
  );
  const pending = stateOf() !== "idle";

  if (SHOWCASE) return null;

  const preset = usable?.presets.find((p) => p.label === chosen) ?? null;
  const own = mode === "own" && usable !== null;
  const defaultName = usable === null ? null : (usable.presets.find((p) => p.id === usable.preset)?.name ?? "自訂");
  const released = usable !== null && own && preset !== null ? releasedGates(usable.cells, preset.gates) : [];
  const needsChoice = own && chosen === null;

  const send = async (): Promise<void> => {
    setAsking(false);
    setDone(null);
    const payload = own && chosen !== null ? { title, body, labels: [chosen] } : { title, body };
    await post("/api/tasks", payload);
  };

  const submit = (e: FormEvent): void => {
    e.preventDefault();
    if (pending || title.trim() === "" || needsChoice) return;
    if (released.length > 0) setAsking(true);
    else void send();
  };

  const choose = (m: "default" | "own"): void => {
    setMode(m);
    if (m === "default") setChosen(null);
  };

  // 代價相同的格合成一條，順序照第一次出現（與電腦版的提醒一致）。
  const groups: { cost: string; names: string[] }[] = [];
  if (usable !== null) {
    for (const id of released) {
      const name = usable.gates.find((g) => g.id === id)?.name ?? id;
      const cost = costOf(id);
      const hit = groups.find((x) => x.cost === cost);
      if (hit) hit.names.push(name);
      else groups.push({ cost, names: [name] });
    }
  }

  return (
    <form className="m-new-task" aria-label="新任務" onSubmit={submit}>
      <TextInput label="標題" value={title} onChange={(e) => setTitle(e.currentTarget.value)} />
      <Textarea label="內文" rows={5} value={body} onChange={(e) => setBody(e.currentTarget.value)} />
      {usable === null ? null : (
        <div className="m-new-task-mode">
          <div role="group" aria-label="決定模式" className="m-new-task-choices">
            <Button type="button" variant="default" aria-pressed={mode === "default"} onClick={() => choose("default")}>
              照預設
            </Button>
            <Button type="button" variant="default" aria-pressed={mode === "own"} onClick={() => choose("own")}>
              這筆另外設
            </Button>
          </div>
          <p className="m-new-task-default">現在的預設：{defaultName}</p>
          {mode === "own" ? (
            <div role="group" aria-label="這筆的模式" className="m-new-task-presets">
              {usable.presets.map((p) => (
                <Button
                  key={p.id}
                  type="button"
                  variant="default"
                  aria-pressed={chosen === p.label}
                  onClick={() => setChosen(p.label)}
                >
                  {p.name}
                </Button>
              ))}
            </div>
          ) : null}
        </div>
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
      {asking && usable !== null ? (
        <div className="m-new-task-confirm" role="group" aria-label="確認放掉關卡">
          <p>你要把這幾格改成自動決定：</p>
          <List>
            {groups.map((g) => (
              <List.Item key={g.cost}>
                <strong>{g.names.join("、")}</strong>：{g.cost}
              </List.Item>
            ))}
          </List>
          {usable.always_stop.length > 0 ? <p>照樣停的：{usable.always_stop.join("、")}</p> : null}
          <div className="m-new-task-confirm-actions">
            <Button type="button" variant="default" onClick={() => setAsking(false)}>
              取消
            </Button>
            <Button type="button" onClick={() => void send()}>
              我了解
            </Button>
          </div>
        </div>
      ) : null}
      {done === null ? null : (
        <p role="status">
          已開出
          {done.url === undefined ? null : (
            <>
              {" "}
              <a href={done.url} target="_blank" rel="noreferrer">
                在 GitHub 上看
              </a>
            </>
          )}
        </p>
      )}
    </form>
  );
}
