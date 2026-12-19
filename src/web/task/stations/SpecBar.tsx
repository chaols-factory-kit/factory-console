import { Button, Group, Text, Textarea } from "@mantine/core";
import { useState, type ReactNode } from "react";
import type { SpecFeature } from "../../../shared/model.ts";
import { sendAction } from "../../api.ts";
import { SHOWCASE } from "../../showcase/flag.ts";
import { GATE_LABEL, approvableGate, gateRequest, isDocStale, type Gate } from "../../specs/ApprovalBar.tsx";

// 規格站固定在底部的核准與退回。規格站只有這一組。
// 按「退回」才顯示原因欄；原因空白時送出鈕不可按。
export function SpecBar({
  feature,
  viewing,
  onView,
  onDone,
}: {
  feature: SpecFeature;
  // 文件區現在開的是哪一道（畫面分頁是 null）。
  viewing: Gate | "screen" | null;
  onView: (g: Gate) => void;
  onDone: () => void;
}): ReactNode {
  const [returning, setReturning] = useState(false);
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (SHOWCASE) return null;
  const gate = approvableGate(feature);
  if (!gate) return null;

  const send = async (action: "approve" | "return") => {
    setError(null);
    const body = gateRequest(feature, gate, action, reason);
    const r = await sendAction(`/api/specs/${encodeURIComponent(feature.name)}/${action}`, body, { onPending: setPending });
    if (r.ok) {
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
        {viewing !== gate && (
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
            <Button type="button" disabled={pending} onClick={() => void send("approve")}>
              核准
            </Button>
            {feature.issue !== null &&
              (returning ? (
                <Button type="button" disabled={pending || reason.trim() === ""} onClick={() => void send("return")}>
                  送出退回
                </Button>
              ) : (
                <Button type="button" variant="default" disabled={pending} onClick={() => setReturning(true)}>
                  退回
                </Button>
              ))}
          </Group>
        </>
      )}
      {pending && <Text>送出中</Text>}
      {error !== null && <Text role="alert">{error}</Text>}
    </div>
  );
}
