import { Button, Code, Group, Stack, Text, Textarea, Title } from "@mantine/core";
import { useState } from "react";
import { DOC_STALE, type EventResult, type SpecFeature } from "../../shared/model.ts";
import { sendAction } from "../api.ts";
import { specDoc, specScope } from "../article-annotate/specDoc.ts";
import { approveBlock } from "../article-annotate/submit.ts";
import { useAnnotationSubmit } from "../article-annotate/useAnnotationSubmit.ts";
import { HelpButton } from "../help/HelpButton.tsx";
import { SHOWCASE } from "../showcase/flag.ts";

export const GATES = ["requirements", "design", "tasks"] as const;
export type Gate = (typeof GATES)[number];
// 畫面上的名字。GATES 的值是請求與 spec.json 用的，不動。
export const GATE_LABEL: Record<Gate, string> = { requirements: "需求", design: "設計", tasks: "拆單" };
export type GateState = { generated: boolean; approved: boolean };

// 讀 spec.json 的三道。讀不懂就是 null。
export function gateStates(feature: Pick<SpecFeature, "spec_json">): Record<Gate, GateState> | null {
  try {
    const a = (JSON.parse(feature.spec_json.content) as { approvals?: Record<string, Partial<GateState>> }).approvals;
    if (!a) return null;
    const out = {} as Record<Gate, GateState>;
    for (const g of GATES) {
      const s = a[g];
      if (!s) return null;
      out[g] = { generated: s.generated === true, approved: s.approved === true };
    }
    return out;
  } catch {
    return null;
  }
}

// 該顯示按鈕的那一道：generated 為 true、approved 為 false，而且前一道 approved 為 true。
export function approvableGate(feature: SpecFeature): Gate | null {
  const s = gateStates(feature);
  if (!s) return null;
  for (const [i, g] of GATES.entries()) {
    const prev = GATES[i - 1];
    if (s[g].generated && !s[g].approved && (!prev || s[prev].approved)) return g;
  }
  return null;
}

// 核准與退回的請求：spec.json 的 sha，加上畫面上顯示的那一道文件的 sha。
export function gateRequest(feature: SpecFeature, gate: Gate, action: "approve" | "return", reason: string) {
  const base = { gate, sha: feature.spec_json.sha, doc_sha: feature.files[`${gate}.md`]?.sha ?? "" };
  return action === "approve" ? base : { ...base, reason };
}

export const isDocStale = (r: EventResult): boolean => !r.ok && r.error === DOC_STALE;

// showDoc 預設 true（規格功能頁）。任務頁的底部列傳 false：全文已經在「問你什麼」底下，不畫第二份。
export function ApprovalBar({ feature, onDone, showDoc = true }: { feature: SpecFeature; onDone: () => void; showDoc?: boolean }) {
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const gate = approvableGate(feature);
  // 只算這一道的標註。沒有來源任務就沒有標註。
  const ann = useAnnotationSubmit(specScope(feature), gate === null || feature.issue === null ? [] : [specDoc(feature, gate)]);

  if (SHOWCASE) return null;
  if (!gate) return null;

  // 全文就在 feature 裡。沒有就是載入失敗，不給按鈕。
  const doc = feature.files[`${gate}.md`];
  if (!doc) {
    return (
      <Stack component="section" gap="xs">
        <Group gap="xs" wrap="nowrap">
          <Title order={3}>{GATE_LABEL[gate]}</Title>
          <HelpButton block="核准列" />
        </Group>
        <Text role="alert">全文載入失敗，所以不顯示核准與退回</Text>
      </Stack>
    );
  }

  // 沒有標註時 sent 就是原本的原因，一個字不動
  const sent = ann.build(reason);
  const st = ann.state(sent);
  const blocked = approveBlock(ann.count, "核准");

  const send = async (action: "approve" | "return") => {
    setError(null);
    const body = gateRequest(feature, gate, action, sent);
    const r = await sendAction(`/api/specs/${encodeURIComponent(feature.name)}/${action}`, body, { onPending: setPending });
    if (r.ok) {
      // 送出成功才清這一道的草稿；失敗草稿留著
      if (action === "return") ann.clear();
      onDone();
      return;
    }
    setError(r.error);
    // 文件在畫面打開之後被改過：重新載入那一道文件，讓廠主重新看。
    if (isDocStale(r)) onDone();
  };

  return (
    <Stack component="section" gap="xs">
      <Group gap="xs" wrap="nowrap">
        <Title order={3}>{GATE_LABEL[gate]}：待核准</Title>
        <HelpButton block="核准列" />
      </Group>
      {/* 純文字。不開 HTML。 */}
      {showDoc ? <Code block>{doc.content}</Code> : null}
      {feature.issue !== null && <Textarea label="退回原因" value={reason} onChange={(e) => setReason(e.target.value)} />}
      <Group gap="xs">
        <Button type="button" disabled={pending || blocked !== null} onClick={() => void send("approve")}>
          核准
        </Button>
        {feature.issue !== null && (
          <Button type="button" disabled={pending || reason.trim() === "" || st.disabled} onClick={() => void send("return")}>
            退回
          </Button>
        )}
      </Group>
      {blocked !== null && <Text role="status">{blocked}</Text>}
      {st.hint !== null && <Text role="alert">{st.hint}</Text>}
      {pending && <Text>送出中</Text>}
      {error !== null && <Text role="alert">{error}</Text>}
    </Stack>
  );
}
