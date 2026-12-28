import { type MouseEvent, type ReactNode, useContext, useEffect, useRef } from "react";
import type { SpecFeature } from "../../shared/model.ts";
import { AnnotatableText } from "../article-annotate/AnnotatableText.tsx";
import { specDoc, specScope } from "../article-annotate/specDoc.ts";
import { stepHref } from "../task/stepHref.ts";
import { Text } from "../Text.tsx";
import { ReqJumpContext } from "./reqJump.ts";

// 拆單：tasks.md 全文，沒有要點開的段落，沒有勾選方塊。放在 SpecDocs 的 tasksView。
// annotate：要核准的那一版才傳 true，選字可以加標註。沒有來源任務的規格不標。
// linked：現在這一版才傳 true，「對應需求」做成連結。舊的輪次對不上現在的需求，不傳。
export function TasksDoc({
  feature,
  annotate,
  mobile,
  linked = false,
}: {
  feature: SpecFeature;
  annotate: boolean;
  mobile: boolean;
  linked?: boolean;
}): ReactNode {
  const jump = useContext(ReqJumpContext);
  const box = useRef<HTMLDivElement>(null);
  const pressed = useRef({ x: 0, y: 0 });
  const restore = linked ? (jump?.restore ?? null) : null;
  const restored = jump?.restored;

  // 回來之後把點過的那一個連結放回原本的高度。排在下一個畫格，蓋過瀏覽器自己的還原。
  useEffect(() => {
    if (restore === null) return;
    const frame = requestAnimationFrame(() => {
      const link = box.current?.querySelector(`a[data-req-line="${restore.line}"]`);
      if (link) scrollBack(link, restore.top);
      restored?.();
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
