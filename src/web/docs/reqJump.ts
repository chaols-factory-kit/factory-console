import { createContext, useCallback, useRef, useState } from "react";
import { useBackCloses } from "../overlayHistory.ts";

// 從拆單的「對應需求」跳到需求，再回來。只活在記憶體，重新整理就回到拆單。
// 跳過去的時候多記一筆瀏覽紀錄，網址不變：上一頁就是「回到拆單」。

// top：點的那一刻連結離視窗上緣多遠。
export interface ReqJump {
  from: string;
  ids: string[];
  line: number;
  top: number;
}

export interface ReqJumpState {
  // 正在看需求
  active: ReqJump | null;
  // 剛回來，拆單要捲回去
  restore: ReqJump | null;
  open(j: ReqJump): void;
  back(): void;
  // 換到別的地方：兩個都清掉
  drop(): void;
  restored(): void;
}

interface Held {
  active: ReqJump | null;
  restore: ReqJump | null;
}

const NONE: Held = { active: null, restore: null };

export function useReqJumpState(): ReqJumpState {
  const [held, setHeld] = useState<Held>(NONE);
  // 「回到拆單」按過了、還沒跳下一次
  const leaving = useRef(false);
  const open = useCallback((j: ReqJump) => {
    leaving.current = false;
    setHeld({ active: j, restore: null });
  }, []);
  const show = useCallback(() => setHeld((h) => (h.active === null ? h : { active: null, restore: h.active })), []);
  const drop = useCallback(() => setHeld((h) => (h === NONE ? h : NONE)), []);
  const restored = useCallback(() => setHeld((h) => (h.restore === null ? h : { ...h, restore: null })), []);
  useBackCloses(held.active !== null, show, true);
  // 「回到拆單」走跟上一頁同一條路。瀏覽器退回那一筆時會放回它記的捲動位置（不一定是點之前的位置），
  // 自己先換畫面再退的話，它比拆單晚捲，蓋掉原位置。
  // 瀏覽器退完之前按鈕還在，連點的第二下再退一筆就離開拆單了。
  const back = useCallback(() => {
    if (leaving.current) return;
    leaving.current = true;
    window.history.back();
  }, []);
  return { ...held, open, back, drop, restored };
}

export const ReqJumpContext = createContext<ReqJumpState | null>(null);
