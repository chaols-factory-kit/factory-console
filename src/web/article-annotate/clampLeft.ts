// 標註卡片與「加標註」鈕的左緣夾在欄內：寬表格右邊選字，不跑出欄外。欄比卡片窄回 0。
export function clampLeft(left: number, width: number, hostWidth: number): number {
  return Math.max(0, Math.min(left, hostWidth - width));
}
