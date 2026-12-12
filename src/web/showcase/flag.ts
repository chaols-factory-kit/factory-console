// 展示版旗標。VITE_SHOWCASE=1 建置時，Vite 在建置時把它內聯成常數，
// 旗標之外的動作程式碼會被樹搖掉。不帶旗標時是 false，行為與以前一致。
export const SHOWCASE: boolean = import.meta.env.VITE_SHOWCASE === "1";
