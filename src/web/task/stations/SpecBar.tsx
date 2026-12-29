import { Button, Group, Text } from "@mantine/core";
import { useRef, type ReactNode } from "react";
import type { EventResult, SpecFeature, Task } from "../../../shared/model.ts";
import { useSend } from "../../actions/common.tsx";
import { beginSpecDecision, settleSpecDecision, useSpecDecision, type SpecDecision } from "../../actions/decidedSpec.ts";
import { signatureOf } from "../../actions/sentDecision.ts";
import { sendAction } from "../../api.ts";
import { ActionButton, type ActionButtonState } from "../../feedback/ActionButton.tsx";
import { useRowLock } from "../../feedback/useRowLock.ts";
import { specDoc, specScope } from "../../article-annotate/specDoc.ts";
import { approveBlock } from "../../article-annotate/submit.ts";
import { useAnnotationSubmit } from "../../article-annotate/useAnnotationSubmit.ts";
import { SHOWCASE } from "../../showcase/flag.ts";
import { GATE_LABEL, approvableGate, gateRequest, isDocStale, type Gate } from "../../specs/ApprovalBar.tsx";
import { useSeenAt } from "../DecisionQueueContext.tsx";
import { NextBar } from "../NextBar.tsx";
import { ReturnBar } from "../ReturnBar.tsx";

// 規格站固定在底部的核准與退回。規格站只有這一組。
// 按「退回」才顯示原因欄；原因空白時送出鈕不可按。
export function SpecBar({
  feature,
  task,
  viewing = null,
  onView,
  onDone,
  onStale,
  flat = false,
}: {
  feature: SpecFeature;
  // 手上有整筆任務就傳進來。側邊抽屜在待決定清單的 provider 外面，只靠編號找不到那一筆。
  task?: Task;
  // 不在步驟裡：沒有步驟縮排可以抵銷，左外距只抵銷框的內距。
  flat?: boolean;
  // 只有手機版還傳這兩個：它的核准列不在內容底下，要有地方跳到全文。桌面版按鈕就在那一份底下，不傳。
  viewing?: Gate | "screen" | null;
  onView?: (g: Gate) => void;
  onDone: () => void;
  // 文件被改過（動作沒成功）時叫它。沒給就叫 onDone。
  onStale?: () => void;
}): ReactNode {
  const gate = approvableGate(feature);
  // 只算這一道的標註。沒有來源任務就沒有標註。
  const ann = useAnnotationSubmit(specScope(feature), gate === null || feature.issue === null ? [] : [specDoc(feature, gate)]);
  const acting = useRef<"approve" | "return">("approve");
  const last = useRef<EventResult | null>(null);
  const n = feature.issue;
  // 按下那一刻的框要對得上，列表的卡才會變灰。
  const queued = useSeenAt(n);
  const seenAt = task !== undefined && task.number === n ? signatureOf(task) : queued;
  const group = `spec:${n ?? feature.name}`;
  const decision = useSpecDecision(feature);
  const { locked: rowBusy } = useRowLock(group);
  const { send: post } = useSend(
    () => {
      // 送出成功才清這一道的草稿；失敗草稿留著
      if (acting.current === "return") ann.clear();
      return onDone();
    },
    { task: n, actionKey: `${n ?? "-"}:spec-approve`, label: "核准規格", group, decision: true, seenAt },
    async (path, body) => {
      const r = await sendAction(path, body);
      last.current = r;
      settleSpecDecision(feature, r.ok);
      // 規格檔過期：動作沒成功，但畫面要重讀才跟得上
      if (!r.ok && isDocStale(r)) void (onStale ?? onDone)();
      return r;
    },
  );

  if (SHOWCASE) return null;
  // 送出之後重讀，這一道不再是待核准：條要留著，不跟著按鈕列一起消失。
  if (!gate) return n === null ? null : <NextBar task={{ number: n }}>{null}</NextBar>;

  const blocked = approveBlock(ann.count, "核准");
  const gateName = gate === "requirements" ? "需求與畫面" : GATE_LABEL[gate];

  const doSend = async (action: "approve" | "return", text: string): Promise<EventResult> => {
    acting.current = action;
    last.current = null;
    const body = gateRequest(feature, gate, action, text);
    const verb = action === "approve" ? "核准" : "退回";
    beginSpecDecision(feature, action);
    await post(`/api/specs/${encodeURIComponent(feature.name)}/${action}`, body, {
      actionKey: `${n ?? "-"}:spec-${action}`,
      label: `${verb} ${gate}`,
      doneLabel: `已${verb} ${gateName}`,
    });
    return last.current ?? { ok: false, error: "沒有送出" };
  };
  const send = (action: "approve"): Promise<EventResult> => doSend(action, "");
  // 退回：ReturnBar 傳進來的是原因接上標註之後的字
  const sendReturn = (body: string): Promise<EventResult> => doSend("return", body);

  const hasDoc = feature.files[`${gate}.md`] !== undefined;
  // 樣子從決定紀錄來，不看結果字停幾秒：決定過的那一版一直不能按。
  const lookOf = (action: SpecDecision["action"]): ActionButtonState => {
    if (decision === null) return rowBusy ? "locked" : "idle";
    return decision.action === action ? decision.phase : "locked";
  };
  const approve = (
    <ActionButton
      decide
      primary
      label="核准"
      doneLabel={`已核准 ${gateName}`}
      actionKey={`${n ?? "-"}:spec-approve`}
      state={lookOf("approve")}
      disabled={blocked !== null}
      onClick={() => void send("approve")}
    />
  );
  const bar = (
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
          {blocked !== null && <Text role="status">{blocked}</Text>}
          {feature.issue === null ? (
            // 沒有來源任務就沒有地方可以退回
            <Group gap={8}>{approve}</Group>
          ) : (
            <ReturnBar
              primary={approve}
              scope={specScope(feature)}
              docs={[specDoc(feature, gate)]}
              hint="送出後回到規格站，工人照這段話改。"
              returnLabel={`已退回 ${gateName}`}
              returnState={lookOf("return")}
              version={feature.spec_json.sha}
              onSubmit={sendReturn}
            />
          )}
        </>
      )}
    </div>
  );
  return n === null ? bar : <NextBar task={{ number: n }}>{bar}</NextBar>;
}
