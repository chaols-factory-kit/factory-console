// 分頁圖示：名稱進、SVG 文字出。底色、形狀、字色跟頭像同一份 productStyle，不畫外圈與花紋。
// 沒有 DOM、沒有時間。
import { tabIconSvg } from "../icons/tabIconSvg.ts";
import { repoInitials } from "../nav/repoInitials.ts";
import { productStyle } from "./productStyle.ts";

// 呼叫端保證不傳空字串。
export function tabIcon(name: string): string {
  return tabIconSvg(productStyle(name), repoInitials(name));
}
