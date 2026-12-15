import { Button, Code, Group, Stack, Table, Text, Title } from "@mantine/core";
import { useCallback, useEffect, useState } from "react";
import type { SpecFeature } from "../../shared/model.ts";
import { HelpButton } from "../help/HelpButton.tsx";
import { Done } from "../icons/index.ts";
import { useReadyWhen } from "../ready/ReadyRegistry.tsx";
import { Icon } from "../icons/Icon.tsx";
import { Text as MarkdownText } from "../Text.tsx";
import { AnnotateEntry } from "./annotate/AnnotatePage.tsx";
import { ApprovalBar, GATES, GATE_LABEL, gateStates } from "./ApprovalBar.tsx";
import { SpecEditor, type EditableFile } from "./SpecEditor.tsx";

const DOCS: EditableFile[] = ["requirements.md", "design.md", "tasks.md"];

// 一份文件：預設顯示排版，「編輯」切到原始文字的編輯框。切換只是前端狀態。
function SpecDoc({ feature, file, reload }: { feature: SpecFeature; file: EditableFile; reload: () => void }) {
  const [editing, setEditing] = useState(false);
  const opened = feature.files[file];
  return (
    <>
      <Group justify="space-between" gap="xs">
        <Group gap="xs" wrap="nowrap">
          <Title order={3}>{file}</Title>
          <HelpButton block="三份文件" />
        </Group>
        {opened && (
          <Button type="button" variant="default" size="xs" onClick={() => setEditing((e) => !e)}>
            {editing ? "回到排版" : "編輯"}
          </Button>
        )}
      </Group>
      {editing || !opened ? (
        <SpecEditor feature={feature} file={file} onSaved={reload} />
      ) : (
        <Text component="div" data-doc={file}>
          <MarkdownText>{opened.content}</MarkdownText>
        </Text>
      )}
    </>
  );
}

// 一個功能的三份文件與 spec.json。spec.json 只有 pre，沒有編輯框。
export function SpecView({ feature, reload }: { feature: SpecFeature; reload: () => void }) {
  const states = gateStates(feature);
  return (
    <Stack component="article" gap="md">
      <Group gap="xs" wrap="nowrap">
        <Title order={2}>{feature.name}</Title>
        <HelpButton block="規格功能頁" />
      </Group>
      {feature.issue === null ? <Text role="alert">找不到來源任務</Text> : <Text>來源任務 #{feature.issue}</Text>}

      <Table>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>步驟</Table.Th>
            <Table.Th>已產出</Table.Th>
            <Table.Th>已核准</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {GATES.map((g) => (
            <Table.Tr key={g}>
              <Table.Td>{GATE_LABEL[g]}</Table.Td>
              <Table.Td>{states ? (states[g].generated ? <Icon of={Done} label="已產出" /> : "—") : "讀不懂"}</Table.Td>
              <Table.Td>{states ? (states[g].approved ? <Icon of={Done} label="已核准" /> : "—") : "讀不懂"}</Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>

      <ApprovalBar feature={feature} onDone={reload} />
      <AnnotateEntry feature={feature} onDone={reload} />

      {DOCS.map((f) => (
        <Stack component="section" key={f} gap="xs">
          <SpecDoc feature={feature} file={f} reload={reload} />
        </Stack>
      ))}

      <Stack component="section" gap="xs">
        <Group gap="xs" wrap="nowrap">
          <Title order={3}>spec.json（唯讀）</Title>
          <HelpButton block="spec.json" />
        </Group>
        <Code block>{feature.spec_json.content}</Code>
      </Stack>
    </Stack>
  );
}

// 讀一個功能再畫出來。重讀就是再打一次 GET。
export function SpecPage({ name }: { name: string }) {
  const [feature, setFeature] = useState<SpecFeature | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/specs/${encodeURIComponent(name)}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setFeature((await res.json()) as SpecFeature);
      setError(null);
    } catch (e) {
      setError(`讀不到：${e instanceof Error ? e.message : String(e)}`);
    }
  }, [name]);

  useEffect(() => {
    void load();
  }, [load]);

  // 讀到或讀失敗（含 404 找不到）都算完成。
  useReadyWhen("spec", feature !== null || error !== null);
  if (error !== null) return <Text role="alert">{error}</Text>;
  if (!feature) return <Text>讀取中</Text>;
  return <SpecView feature={feature} reload={() => void load()} />;
}
