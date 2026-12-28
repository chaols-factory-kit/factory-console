import type { ReactNode } from "react";
import type { SpecFeature } from "../../shared/model.ts";
import { AnnotatableText } from "../article-annotate/AnnotatableText.tsx";
import { specDoc, specScope } from "../article-annotate/specDoc.ts";
import { Text } from "../Text.tsx";

// 拆單：tasks.md 全文，沒有要點開的段落，沒有勾選方塊。放在 SpecDocs 的 tasksView。
// annotate：要核准的那一版才傳 true，選字可以加標註。沒有來源任務的規格不標。
export function TasksDoc({ feature, annotate, mobile }: { feature: SpecFeature; annotate: boolean; mobile: boolean }): ReactNode {
  const file = feature.files["tasks.md"];
  if (!file) return <p role="alert">讀不到：沒有這份文件（tasks.md）</p>;
  if (!annotate || feature.issue === null) {
    return (
      <Text spec tasksDoc>
        {file.content}
      </Text>
    );
  }
  return (
    <AnnotatableText
      doc={specDoc(feature, "tasks")}
      markdown={file.content}
      scope={specScope(feature)}
      textProps={{ spec: true, tasksDoc: true }}
      mobile={mobile}
    />
  );
}
