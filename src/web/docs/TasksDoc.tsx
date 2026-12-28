import { type MouseEvent, type ReactNode, useContext, useEffect, useRef } from "react";
import type { SpecFeature, Task } from "../../shared/model.ts";
import { AnnotatableText } from "../article-annotate/AnnotatableText.tsx";
import { specDoc, specScope } from "../article-annotate/specDoc.ts";
import type { RelationsState } from "../relations/useRelations.ts";
import { stepHref } from "../task/stepHref.ts";
import { tasksGraph } from "../task/waves/tasksWaves.ts";
import { WaveGraph } from "../task/waves/WaveGraph.tsx";
import { Text } from "../Text.tsx";
import { parseTasks } from "./parseTasks.ts";
import { ReqJumpContext } from "./reqJump.ts";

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
// linked：現在這一版才傳 true，「對應需求」做成連結。舊的輪次對不上現在的需求，不傳。
export function TasksDoc({
  feature,
  annotate,
  mobile,
  graph,
  linked = false,
}: {
  feature: SpecFeature;
  annotate: boolean;
  mobile: boolean;
  graph?: { tasks: Task[]; relations: RelationsState };
  linked?: boolean;
}): ReactNode {
  const jump = useContext(ReqJumpContext);
  const box = useRef<HTMLDivElement>(null);
  const pressed = useRef({ x: 0, y: 0 });
  const restore = linked ? (jump?.restore ?? null) : null;
  const restored = jump?.restored;

  // 回來之後把點過的那一個連結放回原本的高度。
  // 等兩個畫格：任務頁右上的目錄按鈕第一個畫格之後才長出來，內容變窄、行數變多，太早量會差一行。
  useEffect(() => {
    if (restore === null) return;
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        const link = box.current?.querySelector(`a[data-req-line="${restore.line}"]`);
        if (link) scrollBack(link, restore.top);
        restored?.();
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [restore, restored]);

  const file = feature.files["tasks.md"];
  if (!file) return <p role="alert">讀不到：沒有這份文件（tasks.md）</p>;
  const reqHref =
    !linked || feature.issue === null
      ? undefined
      : mobile
        ? `#/m/spec/${encodeURIComponent(feature.name)}`
        : stepHref(feature.issue, "spec-requirements");

  const onMouseDown = (e: MouseEvent<HTMLDivElement>): void => {
    pressed.current = { x: e.clientX, y: e.clientY };
  };

  const onClick = (e: MouseEvent<HTMLDivElement>): void => {
    const link = (e.target as Element).closest<HTMLAnchorElement>("a[data-req-ids]");
    // 別人已經擋掉的不理（手機選句中）；有修飾鍵的放行，照網址開。
    if (link === null || jump === null || e.defaultPrevented) return;
    if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    // 在這一行上拖著想選字，放開也算點擊。游標移動過就不跳；鍵盤按的（detail 0）沒有位置可比。
    if (e.detail > 0 && Math.hypot(e.clientX - pressed.current.x, e.clientY - pressed.current.y) > 4) return;
    jump.open({
      from: link.dataset.reqFrom ?? "",
      ids: (link.dataset.reqIds ?? "").split(","),
      line: Number(link.dataset.reqLine),
      top: link.getBoundingClientRect().top,
    });
  };

  return (
    <>
      {graph === undefined ? null : <OrderGraph feature={feature} source={file.content} {...graph} />}
      <div ref={box} onMouseDown={onMouseDown} onClick={onClick}>
        {!annotate || feature.issue === null ? (
          <Text spec tasksDoc {...(reqHref === undefined ? {} : { reqHref })}>
            {file.content}
          </Text>
        ) : (
          <AnnotatableText
            doc={specDoc(feature, "tasks")}
            markdown={file.content}
            scope={specScope(feature)}
            textProps={{ spec: true, tasksDoc: true, ...(reqHref === undefined ? {} : { reqHref }) }}
            mobile={mobile}
          />
        )}
      </div>
    </>
  );
}

// 捲包住它、真的會捲的那一層，沒有就是整頁。
function scrollBack(link: Element, top: number): void {
  const delta = link.getBoundingClientRect().top - top;
  for (let p = link.parentElement; p !== null && p !== document.body; p = p.parentElement) {
    if (p.scrollHeight > p.clientHeight && /auto|scroll/.test(getComputedStyle(p).overflowY)) {
      p.scrollTop += delta;
      return;
    }
  }
  window.scrollBy(0, delta);
}
