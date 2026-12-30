// 差異頁、確認視窗與升級卡共用的幾句話。
import { screenName } from "../../shared/check-note.ts";
import type { ScaffoldLooser } from "../../shared/scaffold-diff.ts";

// 停下來等確認而派工沒寫原因時。
export const WAIT_CONFIRM = "這一版要你確認才會升級";
export const NOT_NOTED = "這一項沒有白話說明";
export const UNKNOWN_GATES = "沒有說明，分不出關卡會不會變鬆";
const GATES_NOT_WRITTEN = "腳手架沒有寫是哪幾格";

// 放掉的格寫成工廠設定選單上的名稱。腳手架可能寫格的代號、gates.json 的全名或格名。
// 比對前先過 screenName，共用檔案裡的舊名稱才對得上。
const MENU_NAMES: [menu: string, others: string[]][] = [
  ["需求與畫面", ["requirements", "規格：需求與畫面"]],
  ["技術設計", ["design", "規格：技術設計"]],
  ["拆任務", ["tasks", "規格：拆任務"]],
  ["審查", ["review", "看程式檢查結果", "審查：看程式檢查結果"]],
  ["驗證", ["verify", "看證據後合併", "驗證：看證據後合併"]],
];

// 不認得的照原樣寫。
function menuName(gate: string): string {
  const name = screenName(gate);
  return MENU_NAMES.find(([menu, others]) => menu === name || others.includes(name))?.[0] ?? name;
}

export function releasedText({ gates }: Pick<ScaffoldLooser, "gates">): string {
  return gates.length === 0 ? GATES_NOT_WRITTEN : `放掉${gates.map(menuName).join("、")}`;
}
