import { Anchor } from "@mantine/core";
import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import type { ReqJump } from "./reqJump.ts";
import css from "./ReqHits.module.css";

// 需求全文外面那一層：從拆單跳過來時，把列出的每一條整句標黃底，最上面固定一行。
// 條號靠 remarkSpecDisplay 給的 data-req 對。只包最後一輪的需求。
export function ReqHits({ jump, content, onBack, children }: { jump: ReqJump; content: string; onBack(): void; children: ReactNode }): ReactNode {
  const host = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const [missing, setMissing] = useState<string>("");
  const ids = jump.ids.join(",");

  useLayoutEffect(() => {
    const el = host.current;
    if (el === null) return;
    const wanted = ids.split(",");
    const find = (id: string): Element | null => el.querySelector(`li[data-req="${id}"]`);
    const mark = (): void => {
      for (const old of el.querySelectorAll("[data-req-hit]")) old.removeAttribute("data-req-hit");
      for (const id of wanted) find(id)?.setAttribute("data-req-hit", "");
      setMissing(wanted.filter((id) => find(id) === null).join("、"));
    };
    mark();
    // 全文裡的節點會整批換掉（圖的來源晚一步讀到），換了就再標一次。只改屬性，不會自己觸發自己。
    const watch = new MutationObserver(mark);
    watch.observe(el, { childList: true, subtree: true });
    // 下一個畫格才捲：最上面那一行這時已經是最後的高度。
    const frame = requestAnimationFrame(() => {
      el.style.setProperty("--req-bar-h", `${bar.current?.offsetHeight ?? 0}px`);
      const first = wanted.map(find).find((li) => li !== null);
      (first ?? el).scrollIntoView?.({ block: "start" });
    });
    return () => {
      cancelAnimationFrame(frame);
      watch.disconnect();
    };
  }, [content, ids]);

  return (
    <div ref={host} className={css.hits}>
      <div ref={bar} className={css.bar} data-req-bar="">
        <div className={css.row}>
          <span>
            「{jump.from}」對應的 {jump.ids.length} 條
          </span>
          <Anchor component="button" type="button" underline="always" className={css.back} onClick={onBack}>
            回到拆單
          </Anchor>
        </div>
        {missing === "" ? null : <div>找不到：{missing}</div>}
      </div>
      {children}
    </div>
  );
}
