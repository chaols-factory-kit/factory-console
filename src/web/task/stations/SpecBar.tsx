import { Button, Group, Text, Textarea } from "@mantine/core";
import { useRef, useState, type ReactNode } from "react";
import type { SpecFeature } from "../../../shared/model.ts";
import { useSend } from "../../actions/common.tsx";
import { sendAction } from "../../api.ts";
import { ActionButton } from "../../feedback/ActionButton.tsx";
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
  flat = false,
}: {
  feature: SpecFeature;
  // 不在步驟裡：沒有步驟縮排可以抵銷，左外距只抵銷框的內距。
  flat?: boolean;
  // 只有手機版還傳這兩個：它的核准列不在內容底下，要有地方跳到全文。桌面版按鈕就在那一份底下，不傳。
  viewing?: Gate | "screen" | null;
  onView?: (g: Gate) => void;
  onDone: () => void;
}): ReactNode {
  const [returning, setReturning] = useState(false);
  const [reason, setReason] = useState("");
  const gate = approvableGate(feature);
  // 只算這一道的標註。沒有來源任務就沒有標註。
  const ann = useAnnotationSubmit(specScope(feature), gate === null || feature.issue === null ? [] : [specDoc(feature, gate)]);
  const acting = useRef<"approve" | "return">("approve");
  const n = feature.issue;
  const { stateOf, send: post } = useSend(
    () => {
      // 送出成功才清這一道的草稿；失敗草稿留著
      if (acting.current === "return") ann.clear();
      return onDone();
    },
    { task: n, actionKey: `${n ?? "-"}:spec-approve`, label: "核准規格", group: `spec:${n ?? feature.name}` },
    async (path, body) => {
      const r = await sendAction(path, body);
      // 規格檔過期：動作沒成功，但畫面要重讀才跟得上
      if (!r.ok && isDocStale(r)) void onDone();
      return r;
    },
  );

  if (SHOWCASE) return null;
  if (!gate) return null;

  // 沒有標註時 sent 就是原本的原因，一個字不動
  const sent = ann.build(reason);
  const st = ann.state(sent);
  const blocked = approveBlock(ann.count, "核准");
  const gateName = gate === "requirements" ? "需求與畫面" : GATE_LABEL[gate];

  const send = async (action: "approve" | "return") => {
    acting.current = action;
    const body = gateRequest(feature, gate, action, sent);
    const verb = action === "approve" ? "核准" : "退回";
    await post(`/api/specs/${encodeURIComponent(feature.name)}/${action}`, body, {
      actionKey: `${n ?? "-"}:spec-${action}`,
      label: `${verb} ${gate}`,
      doneLabel: `已${verb} ${gateName}`,
    });
  };

  const hasDoc = feature.files[`${gate}.md`] !== undefined;
  return (
    <div className="spec-bar" data-block="spec-bar" {...(flat ? { "data-flat": "true" } : {})} role="region" aria-label="核准列">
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
          <Group gap={8}>
            <ActionButton
              decide
              primary
              label="核准"
              doneLabel={`已核准 ${gateName}`}
              actionKey={`${n ?? "-"}:spec-approve`}
              state={stateOf(`${n ?? "-"}:spec-approve`)}
              disabled={blocked !== null}
              onClick={() => void send("approve")}
            />
            {feature.issue !== null &&
              (returning ? (
                <ActionButton
                  decide
                  primary
                  label="送出退回"
                  doneLabel={`已退回 ${gateName}`}
                  actionKey={`${n ?? "-"}:spec-return`}
                  state={stateOf(`${n ?? "-"}:spec-return`)}
                  disabled={reason.trim() === "" || st.disabled}
                  onClick={() => void send("return")}
                />
              ) : (
                <ActionButton
                  decide
                  label="退回"
                  state={stateOf("returning")} onClick={() => setReturning(true)} />
              ))}
          </Group>
          {blocked !== null && <Text role="status">{blocked}</Text>}
          {st.hint !== null && <Text role="alert">{st.hint}</Text>}
        </>
      )}
    </div>
  );
}
