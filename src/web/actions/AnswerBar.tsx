import { Textarea, UnstyledButton } from "@mantine/core";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ActionButton, type ActionButtonState } from "../feedback/ActionButton.tsx";

// 回答畫面的底部列：補充說明（預設收起）、送出鈕、提示。
// 固定在畫面底部靠樣式（sticky 或 fixed），這裡沒有捲動程式。
export function AnswerBar({
  hasOptions,
  note,
  onNote,
  submit,
  hints,
  actions,
}: {
  hasOptions: boolean;
  note: string;
  onNote: (v: string) => void;
  submit: {
    label: string;
    disabled: boolean;
    onClick: () => void;
    state?: ActionButtonState;
    doneLabel?: string;
    actionKey?: string;
  };
  hints: ReactNode;
  // 給了就用它取代送出鈕：分辨站的三顆按鈕並排在回答框下面（triage-middle-states R7.4）。
  actions?: ReactNode;
}): ReactNode {
  const [open, setOpen] = useState(note !== "");
  const focusNext = useRef(false);
  const input = useRef<HTMLTextAreaElement>(null);
  // 只往展開走，不往回收
  if (note !== "" && !open) setOpen(true);
  useEffect(() => {
    if (open && focusNext.current) {
      focusNext.current = false;
      input.current?.focus();
    }
  }, [open]);

  const label = hasOptions ? "補充說明" : "回答";
  const showInput = !hasOptions || open;
  return (
    <div className="answer-bar">
      {showInput ? (
        <Textarea
          ref={input}
          aria-label={label}
          placeholder={label}
          autosize
          minRows={2}
          maxRows={6}
          value={note}
          onChange={(e) => onNote(e.currentTarget.value)}
        />
      ) : null}
      {hints}
      <div className="answer-bar-row">
        {hasOptions && !open ? (
          <UnstyledButton
            type="button"
            className="answer-bar-link"
            onClick={() => {
              focusNext.current = true;
              setOpen(true);
            }}
          >
            補充說明
          </UnstyledButton>
        ) : null}
        {actions === undefined ? (
          <ActionButton
            primary
            label={submit.label}
            state={submit.state ?? "idle"}
            disabled={submit.disabled}
            onClick={submit.onClick}
            {...(submit.doneLabel === undefined ? {} : { doneLabel: submit.doneLabel })}
            {...(submit.actionKey === undefined ? {} : { actionKey: submit.actionKey })}
          />
        ) : null}
      </div>
      {actions}
    </div>
  );
}
