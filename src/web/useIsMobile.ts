import { useEffect, useState } from "react";

// 寬度小於 640 像素是手機。用 matchMedia，視窗改大小時跟著換。
const QUERY = "(max-width: 639.98px)";
// 「要電腦版」記在這個分頁的 sessionStorage。它不是憑證。
const KEY = "console.want-desktop";
const EVENT = "console:want-desktop";

function wantsDesktop(): boolean {
  try {
    return window.sessionStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

// 整頁截圖會把視窗暫時縮成 0 或 1 像素寬。那不是真的視窗，換成手機版會把畫面上沒送出的狀態拆掉。
const MIN_REAL_WIDTH = 2;

function compute(): boolean {
  // 伺服端渲染（測試用）沒有 window：當成電腦版，掛上去之後 effect 會重算。
  if (typeof window === "undefined") return false;
  return window.innerWidth >= MIN_REAL_WIDTH && window.matchMedia(QUERY).matches && !wantsDesktop();
}

// 「電腦版」連結按下去呼叫。記下來，並讓 useIsMobile 立刻重算。
export function preferDesktop(): void {
  try {
    window.sessionStorage.setItem(KEY, "1");
  } catch {
    // 寫不進去就不記，這一次的切換照樣不會發生。
  }
  window.dispatchEvent(new Event(EVENT));
}

export function useIsMobile(): boolean {
  const [mobile, setMobile] = useState<boolean>(compute);
  useEffect(() => {
    const mq = window.matchMedia(QUERY);
    const update = (): void => setMobile(compute());
    mq.addEventListener("change", update);
    window.addEventListener(EVENT, update);
    update();
    return () => {
      mq.removeEventListener("change", update);
      window.removeEventListener(EVENT, update);
    };
  }, []);
  return mobile;
}
