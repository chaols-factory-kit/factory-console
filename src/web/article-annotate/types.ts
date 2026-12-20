// 標註的型別。只活在前端，不進 server。見 specs/article-annotate/design.md 6.1。

export interface TextAnnotation {
  kind: "text";
  id: string; // 草稿內唯一，只用來找這一則
  doc: string; // 哪一份文章：triage、spec:<feature>:<gate>、review:<pr>、verify:<pr>
  quote: string; // 原文：Markdown 原文行，不含 ">" 前綴
  selected: string | null; // 只選半句才有
  lines: [number, number]; // 抓下來那一版的原文行範圍，1 起算，含頭含尾
  place: string; // 位置，例如「設計 › 錯誤處理」。不含「第 K 處」
  nth: number; // 同一份文章裡同一段原文第幾處，1 起算
  note: string; // 廠主寫的字，原樣
  stale: boolean; // 換版後找不到原文時由 relocate 算出，不存
}

/** 證據（截圖、錄影）上的標註。見 specs/media-annotate/design.md 6.1。沒有原文，所以沒有 stale。 */
export interface MediaAnnotation {
  kind: "media";
  id: string; // 草稿內唯一
  doc: string; // media:<PR 編號>
  place: string; // 檔名，例如 video.webm
  file: string; // 證據清單裡的 name，用來找回那一個檔
  rect: { x: number; y: number; w: number; h: number }; // 原圖像素
  size: { w: number; h: number }; // 原圖尺寸
  t: { start: number; end: number } | null; // 秒。圖片是 null；一個時刻 start 等於 end
  note: string;
}

export type Annotation = TextAnnotation | MediaAnnotation;

/** 選取轉成原文行之後的結果。lines 是 1 起算、含頭含尾。 */
export interface Picked {
  lines: [number, number];
  selected: string | null;
}

export interface DraftDoc {
  v: 1;
  list: (Omit<TextAnnotation, "stale"> | MediaAnnotation)[];
}
