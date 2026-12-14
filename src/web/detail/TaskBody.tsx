import { Button, Text as MText } from "@mantine/core";
import { useId, useState, type ReactNode } from "react";
import { Heading } from "../heading/Heading.tsx";
import { Text } from "../Text.tsx";
import { bodyLineCount } from "./summary.ts";

const COLLAPSE_OVER = 8;

// 主欄 PR 與容器之間的任務內文。純文字經 Text 畫。
// 收合只是 CSS 限高，字串不截斷，所以展開前後 DOM 的文字一樣。
export function TaskBody({ body }: { body: string }): ReactNode {
  const [open, setOpen] = useState(false);
  const id = useId();
  const long = bodyLineCount(body) > COLLAPSE_OVER;
  const collapsed = long && !open;
  return (
    <section data-block="body" aria-label="描述">
      <Heading title="描述" sub="來自 GitHub issue" help="描述" />
      {body === "" ? (
        <MText>沒有描述</MText>
      ) : (
        <>
          <div id={id} className="task-body" data-collapsed={collapsed ? "true" : undefined}>
            <Text>{body}</Text>
          </div>
          {long ? (
            <Button data-body-toggle variant="subtle" size="xs" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
              {open ? "收起" : "展開"}
            </Button>
          ) : null}
        </>
      )}
    </section>
  );
}
