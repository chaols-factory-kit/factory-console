// GET /api/factory-log 的回應。整理規則見 specs/outer-loop-log/design.md 6.1。
// null 表示帳本沒有記；「當時沒有記」這幾個字由前端寫。

// 舊版的升級程式在一列裡最多列幾項。現在的版本每一項都列。
export const LEDGER_ITEMS_MAX = 5;

export interface LedgerLink {
  text: string;
  href: string | null; // 認不得的寫法是 null，只畫字
}

export type LedgerEntry =
  | {
      kind: "change";
      id: string;
      date: string; // YYYY-MM-DD
      title: string | null;
      stations: string | null;
      why: string | null;
      what: string | null;
      quote: string | null;
      files: string | null;
      links: LedgerLink[];
    }
  // count 是那一次帶進幾項。舊寫法只列 LEDGER_ITEMS_MAX 項，切不開時整格是一項，所以 items 可能比 count 少。
  | { kind: "upgrade"; id: string; date: string; stations: string | null; items: (string | null)[]; count: number }
  // 壞列：照原文。date 借旁邊那一列的，沒有鄰居是 null。
  | { kind: "raw"; id: string; date: string | null; text: string };

// entries 已經排好，前端照順序畫。
export type FactoryLogResponse = { ok: true; entries: LedgerEntry[] } | { ok: false; reason: string };
