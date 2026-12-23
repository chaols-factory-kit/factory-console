import { Button, Group, Text, Textarea } from "@mantine/core";
import { useState, type ReactNode } from "react";
import type { SpecFeature } from "../../../shared/model.ts";
import { sendAction } from "../../api.ts";
import { specDoc, specScope } from "../../article-annotate/specDoc.ts";
import { approveBlock } from "../../article-annotate/submit.ts";
import { useAnnotationSubmit } from "../../article-annotate/useAnnotationSubmit.ts";
import { SHOWCASE } from "../../showcase/flag.ts";
import { GATE_LABEL, approvableGate, gateRequest, isDocStale, type Gate } from "../../specs/ApprovalBar.tsx";

// 規格站固定在底部的核准與退回。規格站只有這一組。
// 按「退回」才顯示原因欄；原因空白時送出鈕不可按。
export function SpecBar({
  feature,
  viewing = null,
  onView,
  onDone,
}: {
  feature: SpecFeature;
  // 只有手機版還傳這兩個：它的核准列不在內容底下，要有地方跳到全文。桌面版按鈕就在那一份底下，不傳。
  viewing?: Gate | "screen" | null;
  onView?: (g: Gate) => void;
  onDone: () => void;
}): ReactNode {
  const [returning, setReturning] = useState(false);
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const gate = approvableGate(feature);
  // 只算這一道的標註。沒有來源任務就沒有標註。
  const ann = useAnnotationSubmit(specScope(feature), gate === null || feature.issue === null ? [] : [specDoc(feature, gate)]);

  if (SHOWCASE) return null;
  if (!gate) return null;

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
    if (isDocStale(r)) onDone();
  };

  const hasDoc = feature.files[`${gate}.md`] !== undefined;
  return (
    <div className="spec-bar" data-block="spec-bar" role="region" aria-label="核准列">
      <Group gap="xs">
        <Text fw={600}>{gate === "requirements" ? "需求與畫面" : GATE_LABEL[gate]}：待核准</Text>
        {onView !== undefined && viewing !== gate && (
          <Button type="button" variant="subtle" size="compact-sm" className="spec-bar-full" onClick={() => onView(gate)}>
            看這一道的全文
          </Button>
        )}
      </Group>
      {!hasDoc ? (
        <Text role="alert">全文載入失敗，所以不顯示核准與退回</Text>
      ) : (
        <>
          {returning && feature.issue !== null && (
            <Textarea aria-label="退回原因" label="退回原因" value={reason} onChange={(e) => setReason(e.target.value)} />
          )}
          <Group gap="xs">
            <Button type="button" disabled={pending || blocked !== null} onClick={() => void send("approve")}>
              核准
            </Button>
            {feature.issue !== null &&
              (returning ? (
                <Button type="button" disabled={pending || reason.trim() === "" || st.disabled} onClick={() => void send("return")}>
                  送出退回
                </Button>
              ) : (
                <Button type="button" variant="default" disabled={pending} onClick={() => setReturning(true)}>
                  退回
                </Button>
              ))}
          </Group>
          {blocked !== null && <Text role="status">{blocked}</Text>}
          {st.hint !== null && <Text role="alert">{st.hint}</Text>}
        </>
      )}
      {pending && <Text>送出中</Text>}
      {error !== null && <Text role="alert">{error}</Text>}
    </div>
  );
}
