// 手機選句時固定在畫面最下面的「加標註」。見 specs/article-annotate/design.md 6.6。
// position: fixed，不被文章捲走；位置跟著 visualViewport 的高度往上（鍵盤出來時不被蓋住）。

import { type CSSProperties, type ReactNode, useEffect, useState } from "react";
import { Button } from "@mantine/core";

/** 鍵盤把畫面往上頂了多少。沒有 visualViewport 就是 0。 */
export function useKeyboardInset(): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const read = (): void => setInset(Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)));
    read();
    vv.addEventListener("resize", read);
    vv.addEventListener("scroll", read);
    return () => {
      vv.removeEventListener("resize", read);
      vv.removeEventListener("scroll", read);
    };
  }, []);
  return inset;
}

export function AnnotateBar({ onAdd, onCancel }: { onAdd: () => void; onCancel: () => void }): ReactNode {
  const inset = useKeyboardInset();
  const style: CSSProperties = { bottom: inset };
  return (
    <div className="annotate-bar" style={style} data-annotate-bar="">
      <Button className="annotate-bar-add" onClick={onAdd}>
        加標註
      </Button>
      <Button variant="default" onClick={onCancel}>
        取消選取
      </Button>
    </div>
  );
}
