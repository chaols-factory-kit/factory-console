import { createContext } from "react";
import type { Part } from "./text.ts";

// 任務頁與手機任務頁放進來，各站「待派工」那一步讀（specs/dispatch-paused design 6 的 B3）。
// 不適用是 null，那一步照改動前寫。
export const TaskHaltContext = createContext<{ body: Part[]; mobile: boolean } | null>(null);
