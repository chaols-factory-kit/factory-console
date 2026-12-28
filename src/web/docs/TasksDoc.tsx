import type { ReactNode } from "react";
import type { SpecFeature, Task } from "../../shared/model.ts";
import { AnnotatableText } from "../article-annotate/AnnotatableText.tsx";
import { specDoc, specScope } from "../article-annotate/specDoc.ts";
import type { RelationsState } from "../relations/useRelations.ts";
import { tasksGraph } from "../task/waves/tasksWaves.ts";
import { WaveGraph } from "../task/waves/WaveGraph.tsx";
import { Text } from "../Text.tsx";
import { parseTasks } from "./parseTasks.ts";

// spec.json 的 phase。解析不了是 null。
function phaseOf(feature: SpecFeature): string | null {
  try {
    const phase = (JSON.parse(feature.spec_json.content) as { phase?: unknown }).phase;
    return typeof phase === "string" ? phase : null;
  } catch {
    return null;
  }
}

// 全文上面的分批圖。放在標註的範圍外面。包一層 .text：標題與寬度跟全文一樣。
function OrderGraph({ feature, source, tasks, relations }: { feature: SpecFeature; source: string; tasks: Task[]; relations: RelationsState }): ReactNode {
  const graph = tasksGraph({ rows: parseTasks(source), source, phase: phaseOf(feature), issue: feature.issue, tasks, relations });
  if (graph.kind === "none") return null;
  return (
    <div className="text">
      {graph.kind === "waves" ? <WaveGraph waves={graph.waves} /> : <p data-part="order-note">{graph.text}</p>}
    </div>
  );
}

// 拆單：最上面是分批圖，下面是 tasks.md 全文，沒有要點開的段落，沒有勾選方塊。放在 SpecDocs 的 tasksView。
// annotate：要核准的那一版才傳 true，選字可以加標註。沒有來源任務的規格不標。
// graph：畫分批圖要的任務與關係。舊的輪次、任務還沒讀到時不傳。
export function TasksDoc({
  feature,
  annotate,
  mobile,
  graph,
}: {
  feature: SpecFeature;
  annotate: boolean;
  mobile: boolean;
  graph?: { tasks: Task[]; relations: RelationsState };
}): ReactNode {
  const file = feature.files["tasks.md"];
  if (!file) return <p role="alert">讀不到：沒有這份文件（tasks.md）</p>;
  return (
    <>
      {graph === undefined ? null : <OrderGraph feature={feature} source={file.content} {...graph} />}
      {!annotate || feature.issue === null ? (
        <Text spec tasksDoc>
          {file.content}
        </Text>
      ) : (
        <AnnotatableText
          doc={specDoc(feature, "tasks")}
          markdown={file.content}
          scope={specScope(feature)}
          textProps={{ spec: true, tasksDoc: true }}
          mobile={mobile}
        />
      )}
    </>
  );
}
