import { Button, Text, Textarea } from "@mantine/core";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { EventResult } from "../../shared/model.ts";
import { ActionButton, type ActionButtonState } from "../feedback/ActionButton.tsx";
import type { DraftScope } from "../article-annotate/store.ts";
import { type AnnotationSnapshot, useAnnotationSubmit } from "../article-annotate/useAnnotationSubmit.ts";
import css from "./ReturnBar.module.css";

// 三站共用的決定按鈕列：貼底、上面 1px 的線。
// 平常兩顆；按了「退回」或加了標註才展開原因欄。見 specs/return-bar/design.md 第 6 節 B2。
// 它不知道合併、看過了、核准是什麼：主要按鈕與送出的動作都由呼叫端傳進來。
export function ReturnBar({
  primary,
  scope,
  docs,
  hint,
  onSubmit,
  returnLabel,
  locked = false,
  blocked = false,
  note = null,
  returnState,
  version,
}: {
  /** 呼叫端記得的「退回」鈕樣子。給了而且不是 idle 就照它畫，元件重掛也對 */
  returnState?: ActionButtonState;
  /** 要退回的是哪一版。值換了而上一版送成功過，退回鈕回到可以按，原因欄清空 */
  version?: string;
  /** 同一排別的按鈕（主要按鈕）在送出中：「退回」先鎖住，不能同時按 */
  locked?: boolean;
  /** 現在整個不能退回：第一顆「退回」與表單的送出都鎖 */
  blocked?: boolean;
  /** 按鈕列上方的一行，跟按鈕一起貼底 */
  note?: ReactNode;
  /** 主要按鈕。null：平常只有「退回」一顆 */
  primary: ReactNode | null;
  scope: DraftScope;
  docs: string[];
  /** 說明那一行，例如「送出後回到實作站，工人照這段話改。」 */
  hint: string;
  /** 送出。傳進來的是原因接上標註之後的字。失敗回 ok: false，元件不收 */
  onSubmit: (body: string, reason: string) => Promise<EventResult>;
  /** 送出成功之後按鈕上的字，例如「已退回」 */
  returnLabel: string;
}): ReactNode {
  const ann = useAnnotationSubmit(scope, docs);
  const [returning, setReturning] = useState(false);
  const [autoed, setAutoed] = useState(false);
  const [grown, setGrown] = useState(false);
  const [reason, setReason] = useState("");
  const [cleared, setCleared] = useState<{ n: number; snapshot: AnnotationSnapshot } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [phase, setPhase] = useState<"idle" | "sent" | "ok">("idle");
  const field = useRef<HTMLTextAreaElement>(null);
  const prev = useRef(ann.count);
  const clearing = useRef(false);
  // 送出的是哪一版。上一版送成功了、版本換了（結果回來之前就換了也算）：回到沒送過的樣子。
  const [sentFor, setSentFor] = useState(version);
  if (phase === "ok" && sentFor !== version) {
    setPhase("idle");
    setReason("");
    setError(null);
  }
  // 呼叫端把成功的鎖放開了（超過上限還沒有新資料）：元件自己記的成功也一起放開。
  const [wasGiven, setWasGiven] = useState(returnState);
  if (wasGiven !== returnState) {
    setWasGiven(returnState);
    if (wasGiven === "ok" && returnState === "idle" && phase === "ok") {
      setPhase("idle");
      setReason("");
    }
  }
  const given = returnState !== undefined && returnState !== "idle" ? returnState : null;

  // 標註數變化：0 → 多自動切過來（只是準備好，不送出）；多 → 0 看原因欄有沒有字
  useEffect(() => {
    const before = prev.current;
    prev.current = ann.count;
    if (before === 0 && ann.count > 0) {
      setCleared(null);
      if (!returning) {
        setReturning(true);
        setAutoed(true);
      }
    } else if (before > 0 && ann.count === 0) {
      if (clearing.current) {
        clearing.current = false;
      } else if (reason.trim() === "") {
        setReturning(false);
        setAutoed(false);
        setGrown(false);
        setError(null);
      }
    }
  }, [ann.count]); // eslint-disable-line react-hooks/exhaustive-deps

  // 按「退回」才把游標放進原因欄；自動切過來的不跳
  useEffect(() => {
    if (returning && !autoed) field.current?.focus();
  }, [returning, autoed]);

  const collapse = (): void => {
    setReturning(false);
    setAutoed(false);
    setGrown(false);
    setError(null);
  };

  const openReturn = (): void => {
    setCleared(null);
    setAutoed(false);
    setReturning(true);
  };

  const cancel = (): void => {
    setCleared(null);
    collapse();
  };

  const clearMarks = (): void => {
    const n = ann.count;
    clearing.current = true;
    const snapshot = ann.clearAll();
    setCleared({ n, snapshot });
    collapse();
  };

  const undo = (): void => {
    if (cleared === null) return;
    const { snapshot } = cleared;
    setCleared(null);
    setReturning(true);
    setAutoed(true);
    ann.restore(snapshot);
  };

  const submit = async (): Promise<void> => {
    setCleared(null);
    setError(null);
    setSentFor(version);
    setPhase("sent");
    let r: EventResult;
    try {
      r = await onSubmit(ann.build(reason), reason);
    } catch (e) {
      r = { ok: false, error: e instanceof Error ? e.message : String(e) } as EventResult;
    }
    if (!r.ok) {
      // 失敗什麼都不收：字與標註都在，可以再按
      setPhase("idle");
      setError(r.error);
      return;
    }
    ann.clear();
    setPhase("ok");
    collapse();
  };

  const n = ann.count;
  const st = ann.state(ann.build(reason));
  const canSubmit = (reason.trim() !== "" || n > 0) && !st.disabled && !blocked;

  return (
    <div className={css.bar} data-block="return-bar" data-sticky="bottom" data-rule="1px" role="region" aria-label="決定列">
      {note}
      {returning ? (
        <div className={css.form}>
          <Textarea
            ref={field}
            label="退回原因"
            aria-label="退回原因"
            autosize
            minRows={grown ? 3 : 1}
            value={reason}
            placeholder={n > 0 ? "可以不填，標註就是理由" : "哪裡不對、要改成怎樣"}
            onChange={(e) => setReason(e.currentTarget.value)}
            onFocus={() => setGrown(true)}
          />
          {(n === 0 || grown) && <Text className={css.hint}>{hint}</Text>}
          <div className={css.row}>
            <ActionButton
              decide
              primary
              label={n > 0 ? `送出退回（帶 ${n} 個標註）` : "送出退回"}
              doneLabel={returnLabel}
              state={phase !== "idle" ? phase : (given ?? "idle")}
              disabled={!canSubmit}
              onClick={() => void submit()}
            />
            {n > 0 ? (
              <Button type="button" variant="subtle" className={css.text} onClick={clearMarks}>
                清空標註
              </Button>
            ) : (
              <Button type="button" variant="subtle" className={css.text} onClick={cancel}>
                取消
              </Button>
            )}
          </div>
          {error !== null && (
            <div className={css.error} role="alert">
              沒有送出：{error}
            </div>
          )}
        </div>
      ) : (
        <>
          <div className={css.row}>
            {primary}
            <ActionButton
              decide
              label="退回"
              state={given ?? (phase === "ok" ? "ok" : locked || blocked ? "locked" : "idle")}
              doneLabel={returnLabel}
              onClick={openReturn}
            />
          </div>
          {cleared !== null && (
            <div className={css.note} role="status">
              <span>已清空 {cleared.n} 個標註</span>
              <Button type="button" variant="subtle" className={css.text} onClick={undo}>
                復原
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
