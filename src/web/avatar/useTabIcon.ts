// 分頁圖示換成產品的樣式。還沒讀到名稱就不動，用瀏覽器預設的。
// 用 blob 網址：CSP 的 img-src 不允許 data:。
import { useEffect } from "react";
import { productName } from "./ProductAvatar.tsx";
import { tabIcon } from "./tabIcon.ts";

export function useTabIcon(repo: string): void {
  const name = productName(repo);
  useEffect(() => {
    if (name === "") return;
    const url = URL.createObjectURL(new Blob([tabIcon(name)], { type: "image/svg+xml" }));
    const found = document.head.querySelector<HTMLLinkElement>('link[rel="icon"]');
    const link = found ?? document.createElement("link");
    link.rel = "icon";
    link.type = "image/svg+xml";
    link.href = url;
    if (found === null) document.head.append(link);
    return () => {
      // 自己加的整個拿掉；本來就在的只拿掉收回的網址。
      if (found === null) link.remove();
      else link.removeAttribute("href");
      URL.revokeObjectURL(url);
    };
  }, [name]);
}
