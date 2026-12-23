import { useEffect, useState } from "react";

// 失敗列的「回到 #N 再按一次」：路由到任務頁，捲到按鈕，閃兩下。
// 網址的 ?focus=<actionKey> 用完就拿掉，重新整理不會再閃。

export const FLASH_MS = 1400;

export function focusHref(task: number, actionKey: string, mobile: boolean): string {
  return `${mobile ? "#/m/task" : "#/task"}/${task}?focus=${encodeURIComponent(actionKey)}`;
}

function paramsOf(hash: string): URLSearchParams {
  const i = hash.indexOf("?");
  return new URLSearchParams(i < 0 ? "" : hash.slice(i + 1));
}

export function readFocus(hash: string): string | null {
  return paramsOf(hash).get("focus");
}

export function stripFocus(hash: string): string {
  const i = hash.indexOf("?");
  if (i < 0) return hash;
  const p = paramsOf(hash);
  p.delete("focus");
  const rest = p.toString();
  return rest === "" ? hash.slice(0, i) : `${hash.slice(0, i)}?${rest}`;
}

// 找得到：捲到中間、加 data-flash，約 1.4 秒後拿掉。找不到：停在最上面，不顯示錯誤。
export function focusAction(actionKey: string): boolean {
  const el = Array.from(document.querySelectorAll<HTMLElement>("[data-action-key]")).find(
    (e) => e.getAttribute("data-action-key") === actionKey,
  );
  if (el === undefined) {
    window.scrollTo(0, 0);
    return false;
  }
  el.scrollIntoView({ block: "center" });
  el.setAttribute("data-flash", "");
  setTimeout(() => el.removeAttribute("data-flash"), FLASH_MS);
  return true;
}

// 放在登記處裡面。頁面 ready 之後處理網址的 focus。
export function useFocusAction(ready: boolean): void {
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    const on = (): void => setHash(window.location.hash);
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  useEffect(() => {
    if (!ready) return;
    const key = readFocus(hash);
    if (key === null) return;
    focusAction(key);
    window.history.replaceState(null, "", stripFocus(window.location.hash));
    setHash(window.location.hash);
  }, [ready, hash]);
}
