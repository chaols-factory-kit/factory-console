import { Button, Code, Group, Stack, Text, Textarea } from "@mantine/core";
import { useState } from "react";
import type { SpecFeature } from "../../shared/model.ts";
import { sendAction } from "../api.ts";
import { SHOWCASE } from "../showcase/flag.ts";

// 只有這三個檔可以改。spec.json 不在裡面。
export type EditableFile = "requirements.md" | "design.md" | "tasks.md";

export interface DiffLine {
  kind: "same" | "del" | "add";
  text: string;
}

// 逐行差異。del 是「最新版有、廠主的沒有」，add 是「廠主有、最新版沒有」。
export function lineDiff(theirs: string, mine: string): DiffLine[] {
  const a = theirs.split("\n");
  const b = mine.split("\n");
  // 最長共同子序列
  const lcs: number[][] = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      lcs[i]![j] = a[i] === b[j] ? lcs[i + 1]![j + 1]! + 1 : Math.max(lcs[i + 1]![j]!, lcs[i]![j + 1]!);
    }
  }
  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) out.push({ kind: "same", text: a[i++]! }), j++;
    else if (lcs[i + 1]![j]! >= lcs[i]![j + 1]!) out.push({ kind: "del", text: a[i++]! });
    else out.push({ kind: "add", text: b[j++]! });
  }
  while (i < a.length) out.push({ kind: "del", text: a[i++]! });
  while (j < b.length) out.push({ kind: "add", text: b[j++]! });
  return out;
}

const MARK = { same: "  ", del: "- ", add: "+ " } as const;

export function SpecEditor({ feature, file, onSaved }: { feature: SpecFeature; file: EditableFile; onSaved: () => void }) {
  const opened = feature.files[file];
  const [draft, setDraft] = useState(opened?.content ?? "");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [latest, setLatest] = useState<string | null>(null);

  if (SHOWCASE) return null;
  if (!opened) return <Text role="alert">{file} 讀不到，不能改</Text>;

  const save = async () => {
    setError(null);
    setLatest(null);
    const r = await sendAction(
      `/api/specs/${encodeURIComponent(feature.name)}/files/${file}`,
      { content: draft, sha: opened.sha },
      { onPending: setPending },
    );
    if (r.ok) {
      onSaved();
      return;
    }
    setError(r.error);
    // sha 對不上時 server 會附最新內容。廠主的修改留在編輯框，不送出。
    const l = (r as { latest?: { content?: unknown } }).latest;
    if (typeof l?.content === "string") setLatest(l.content);
  };

  return (
    <Stack data-file={file} gap="xs">
      <Textarea aria-label={file} autosize minRows={4} value={draft} onChange={(e) => setDraft(e.target.value)} />
      <Group gap="xs">
        <Button type="button" disabled={pending || draft === opened.content} onClick={() => void save()}>
          送出修改
        </Button>
      </Group>
      {pending && <Text>送出中</Text>}
      {error !== null && <Text role="alert">{error}</Text>}
      {latest !== null && (
        <Stack gap="xs">
          <Text>你打開之後這個檔案被改過。下面是最新版（-）與你的修改（+）的差異，你的修改還在編輯框裡，沒有送出。</Text>
          <Code block>
            {lineDiff(latest, draft)
              .map((l) => `${MARK[l.kind]}${l.text}`)
              .join("\n")}
          </Code>
        </Stack>
      )}
    </Stack>
  );
}
