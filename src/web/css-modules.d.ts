// `*.module.css` 的型別：匯入得到 class 名稱對照表。不引整份 vite/client 型別。
declare module "*.module.css" {
  const classes: Readonly<Record<string, string>>;
  export default classes;
}
