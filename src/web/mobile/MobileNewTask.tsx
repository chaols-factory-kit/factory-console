import { Button, Textarea, TextInput } from "@mantine/core";
import { useState, type FormEvent, type ReactNode } from "react";
import type { EventResult } from "../../shared/model.ts";
import { sendAction } from "../api.ts";
import { SendStatus } from "../actions/common.tsx";
import { SHOWCASE } from "../showcase/flag.ts";

// 手機新任務頁：標題、內文、開任務。只送 title 與 body，不帶標籤。
// 成功只清欄位、不整頁重讀。
export function MobileNewTask(): ReactNode {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Extract<EventResult, { ok: true }> | null>(null);

  if (SHOWCASE) return null;

  const submit = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    if (pending || title.trim() === "") return;
    setError(null);
    setDone(null);
    const r = await sendAction("/api/tasks", { title, body }, { onPending: setPending });
    if (r.ok) {
      setTitle("");
      setBody("");
      setDone(r);
    } else {
      setError(r.error);
    }
  };

  return (
    <form className="m-new-task" aria-label="新任務" onSubmit={(e) => void submit(e)}>
      <TextInput label="標題" value={title} onChange={(e) => setTitle(e.currentTarget.value)} />
      <Textarea label="內文" rows={5} value={body} onChange={(e) => setBody(e.currentTarget.value)} />
      <Button type="submit" disabled={pending || title.trim() === ""}>
        開任務
      </Button>
      <SendStatus pending={pending} error={error} />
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
