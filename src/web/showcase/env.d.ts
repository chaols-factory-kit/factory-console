// 只宣告展示版用到的建置變數，不引整份 vite/client 型別。
interface ImportMetaEnv {
  readonly VITE_SHOWCASE?: string;
  readonly BASE_URL: string;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}
