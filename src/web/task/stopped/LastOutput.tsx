import { Button, Text as MText } from "@mantine/core";
import { useState, type ReactNode } from "react";
import css from "../decide/decide.module.css";

// 最後的輸出：派工留言裡的原文，收合，點開才看全文。以文字顯示，不當 markdown 解析。
// 沒有輸出（null）整格不畫。
export function LastOutput({ output }: { output: string | null }): ReactNode {
  const [open, setOpen] = useState(false);
  if (output === null) return null;
  return (
    <section className={css.said} data-part="stopped-output" aria-label="最後的輸出">
      <Button type="button" variant="subtle" size="compact-sm" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {open ? "收起最後的輸出" : "最後的輸出（點開看全文）"}
      </Button>
      {open ? (
        <MText component="pre" className={css.output} data-part="stopped-output-text">
          {output}
        </MText>
      ) : null}
    </section>
  );
}
