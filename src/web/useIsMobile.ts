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

// 版面鎖：光箱開著時不換外殼。見 specs/lightbox-phone-landscape/design.md 6.1。
// held 是打開那一刻的值；holders 是開著的光箱數。
let held: boolean | null = null;
let holders = 0;

function read(): boolean {
  const now = compute();
  if (held === null) return now;
  // 全部關掉之後，現在的值跟鎖住的一樣才解鎖。整頁截圖的寬度不算。
  if (holders === 0 && now === held && window.innerWidth >= MIN_REAL_WIDTH) held = null;
  return held ?? now;
}

/** 鎖住 useIsMobile 的值，回傳放開的函式。只在觸控裝置有作用。 */
export function holdLayout(): () => void {
  if (typeof window.matchMedia !== "function" || !window.matchMedia("(pointer: coarse)").matches) return () => {};
  held = read();
  holders += 1;
  let done = false;
  return () => {
    if (done) return;
    done = true;
    holders -= 1;
    read();
  };
}

// 「電腦版」連結按下去呼叫。記下來，解開版面鎖，並讓 useIsMobile 立刻重算。
export function preferDesktop(): void {
  try {
    window.sessionStorage.setItem(KEY, "1");
  } catch {
    // 寫不進去就不記，這一次的切換照樣不會發生。
  }
  held = null;
  window.dispatchEvent(new Event(EVENT));
}

export function useIsMobile(): boolean {
  const [mobile, setMobile] = useState<boolean>(read);
  useEffect(() => {
    const mq = window.matchMedia(QUERY);
    const update = (): void => setMobile(read());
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
