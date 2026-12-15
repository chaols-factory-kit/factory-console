import { useCallback, useEffect, useRef, type RefObject } from "react";
import { parseMessage, type AnnotateMessage } from "../../../shared/annotate.ts";

// 收發方案 iframe 的 postMessage。
// 收：只認 event.source 是這個 iframe 的 contentWindow，而且 parseMessage 通過。其他一律丟掉。
//   方案在 sandbox（沒有 allow-same-origin）裡，origin 是 opaque，所以不能比 event.origin，靠 source。
// 發：iframe 的 origin 是 opaque，targetOrigin 只能是 "*"。送出去的只有模式與釘的位置，
//   而且 contentWindow 就是這個 iframe，不會送給別的視窗。
export function useFrameMessages(
  frame: RefObject<HTMLIFrameElement | null>,
  onMessage: (msg: AnnotateMessage) => void,
): (msg: AnnotateMessage) => void {
  const handler = useRef(onMessage);
  handler.current = onMessage;

  useEffect(() => {
    const listener = (e: MessageEvent) => {
      const win = frame.current?.contentWindow;
      if (!win || e.source !== win) return;
      const msg = parseMessage(e.data);
      if (msg) handler.current(msg);
    };
    window.addEventListener("message", listener);
    return () => window.removeEventListener("message", listener);
  }, [frame]);

  return useCallback(
    (msg: AnnotateMessage) => {
      frame.current?.contentWindow?.postMessage(msg, "*");
    },
    [frame],
  );
}
