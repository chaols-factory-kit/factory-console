import { useEffect, useRef } from "react";

// 手機版蓋滿畫面的視窗開著時，多記一筆瀏覽紀錄：回上一頁就是關掉視窗。
// 記號 overlay 寫在 history.state（正整數，第幾層）。不改網址、不寫 localStorage。
const KEY = "overlay";

interface Item {
  depth: number;
  close: () => void;
}

// 還開著的視窗，由下而上。
const stack: Item[] = [];
// 自己呼叫了 history.back()、還沒收到的 popstate 數。
let expectedBack = 0;
let listening = false;
// 收掉時上面還蓋著別人那一筆的層數。同一次畫面更新裡外層的收尾先跑，裡層收尾時一起退。
const covered = new Set<number>();

function markOf(state: unknown): number {
  if (typeof state !== "object" || state === null) return 0;
  const v = (state as Record<string, unknown>)[KEY];
  return typeof v === "number" && Number.isInteger(v) && v > 0 ? v : 0;
}

function onPop(): void {
  if (expectedBack > 0) {
    expectedBack -= 1;
    return;
  }
  // 一次只關最上面一個。
  if (markOf(window.history.state) < stack.length) {
    const top = stack.pop();
    top?.close();
  }
}

function ensureListener(): void {
  if (listening) return;
  window.addEventListener("popstate", onPop);
  listening = true;
}

export function useBackCloses(open: boolean, onClose: () => void, enabled: boolean): void {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!open || !enabled) return;
    if (typeof window === "undefined" || typeof window.history === "undefined") return;
    ensureListener();
    const item: Item = { depth: 0, close: () => closeRef.current() };
    const state: unknown = window.history.state;
    const mark = markOf(state);
    if (mark > stack.length) {
      // 這一筆的記號沒有人認領（重新整理，或上一頁回到抽屜那一筆）：當成自己的，不再 push。
      item.depth = mark;
    } else {
      item.depth = stack.length + 1;
      const rest = typeof state === "object" && state !== null ? (state as Record<string, unknown>) : {};
      window.history.pushState({ ...rest, [KEY]: item.depth }, "");
    }
    stack.push(item);
    return () => {
      const i = stack.indexOf(item);
      // 已經被 popstate 取走：瀏覽器已經退過了。
      if (i === -1) return;
      stack.splice(i, 1);
      // 關在外面（叉叉、遮罩、Esc、卸載、變電腦版）：自己那一筆還在最上面才退。
      // 已經換到別的紀錄（例如點進任務頁）就不動，免得把導覽退掉。
      const top = markOf(window.history.state);
      if (top > item.depth) {
        covered.add(item.depth);
        // 只算這一次畫面更新的：收尾都跑完就忘掉。
        queueMicrotask(() => covered.delete(item.depth));
      }
      if (top !== item.depth) return;
      let steps = 1;
      while (covered.delete(item.depth - steps)) steps += 1;
      expectedBack += 1;
      if (steps === 1) window.history.back();
      else window.history.go(-steps);
    };
  }, [open, enabled]);
}
