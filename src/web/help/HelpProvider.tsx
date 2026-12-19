import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import { useBackCloses } from "../overlayHistory.ts";
import { useIsMobile } from "../useIsMobile.ts";
import { HelpDialog } from "./HelpDialog.tsx";

// 關閉說明送回焦點的那一次呼叫裡，暫設在問號上的記號。
export const HELP_RETURN_ATTR = "data-help-return";

export interface HelpApi {
  // 開某一區的說明。trigger 是按下的那顆按鈕，關閉時焦點回到它。
  open: (block: string, trigger: HTMLElement | null) => void;
}

// 沒有 Provider 時（單獨測某個元件）按了不會有事。
const HelpContext = createContext<HelpApi>({ open: () => {} });

export function useHelp(): HelpApi {
  return useContext(HelpContext);
}

// 視窗開著才掛，所以 useIsMobile 讀 window 不會碰到伺服端渲染。
function BackCloses({ onClose }: { onClose: () => void }): ReactNode {
  useBackCloses(true, onClose, useIsMobile());
  return null;
}

// 全控制台只有一個視窗。這裡只持有「現在開的是哪個區塊」，所以同時最多一個。
export function HelpProvider({ children }: { children: ReactNode }): ReactNode {
  const [block, setBlock] = useState<string | null>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const open = useCallback((b: string, t: HTMLElement | null) => {
    trigger.current = t;
    setBlock(b);
  }, []);
  const api = useMemo<HelpApi>(() => ({ open }), [open]);
  const close = useCallback(() => {
    setBlock(null);
    const t = trigger.current;
    // Modal 關閉的轉場結束後才還焦點；這裡直接還，不依賴計時器。
    if (t?.isConnected) {
      // 送回焦點是程式做的，不是使用者把焦點移進去。留個記號讓狀態卡略過這一次。
      t.setAttribute(HELP_RETURN_ATTR, "");
      try {
        t.focus();
      } finally {
        t.removeAttribute(HELP_RETURN_ATTR);
      }
    }
  }, []);
  return (
    <HelpContext.Provider value={api}>
      {children}
      {/* 沒開的時候不掛：不碰 window，伺服端渲染的測試與預先渲染照常跑。 */}
      {block === null ? null : (
        <>
          <BackCloses onClose={close} />
          <HelpDialog block={block} onClose={close} />
        </>
      )}
    </HelpContext.Provider>
  );
}
