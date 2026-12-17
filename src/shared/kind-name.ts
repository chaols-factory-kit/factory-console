// 類型標籤對中文。畫面寫中文，不寫標籤代號。名字與標籤改只改這一張表。
export const KIND_NAME: Record<string, string> = {
  "fac-kind-bug": "錯誤修正",
  "fac-kind-feature": "新功能",
  "fac-kind-copy": "文字",
  "fac-kind-chore": "雜務",
};

// 一筆任務的類型標籤轉成中文。表外的標籤不猜，略過；一個都認不得回 null（畫面寫「還沒分類」）。
export function kindName(labels: readonly string[]): string | null {
  const names = labels.flatMap((l) => KIND_NAME[l] ?? []);
  return names.length === 0 ? null : names.join("、");
}
