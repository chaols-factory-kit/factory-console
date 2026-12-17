import { Card, Text, UnstyledButton } from "@mantine/core";
import type { ReactNode } from "react";
import { Skel } from "../../skeleton/Skel.tsx";

// body：undefined 是還在讀，null 是這一份讀不到，字串是全文。全文只放進 <pre> 的文字節點。
export function ReportContentCard({
  dates,
  selected,
  body,
  onSelect,
}: {
  dates: string[];
  selected: string | null;
  body: string | null | undefined;
  onSelect: (date: string) => void;
}): ReactNode {
  let content: ReactNode;
  if (selected === null) content = <Text fz="sm">還沒有報告</Text>;
  else if (body === undefined)
    content = (
      <div role="status" aria-label="讀取中">
        <Skel w="100%" h={160} />
      </div>
    );
  else if (body === null)
    content = (
      <Text fz="sm" c="red.6" fw={600}>
        這一份報告讀取失敗
      </Text>
    );
  else
    content = (
      <pre className="reports-pre" tabIndex={0} aria-label={`報告全文：${selected}`}>
        {body}
      </pre>
    );
  return (
    <Card withBorder padding="md" aria-label="報告內容" className="reports-card">
      <div className="reports-head">
        <Text fz="xs" fw={500} c="dimmed" component="h3" m={0}>
          報告內容
        </Text>
        {dates.length > 0 ? (
          <div className="reports-seg" role="group" aria-label="看哪一份報告">
            {dates.map((d) => (
              <UnstyledButton key={d} type="button" aria-pressed={d === selected} onClick={() => onSelect(d)}>
                {d}
              </UnstyledButton>
            ))}
          </div>
        ) : null}
      </div>
      {content}
    </Card>
  );
}
