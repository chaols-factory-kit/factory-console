// jsdom 沒有型別宣告。只有注入 script 的測試直接用它，宣告只寫用到的那一點。
declare module "jsdom" {
  export class JSDOM {
    constructor(html?: string, options?: { url?: string; runScripts?: "dangerously" | "outside-only" });
    readonly window: Window & typeof globalThis;
  }
}
