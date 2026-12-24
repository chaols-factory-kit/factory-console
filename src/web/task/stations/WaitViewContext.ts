import { createContext } from "react";
import type { BlockView } from "../../../shared/waiting-on.ts";

// 這一筆任務在等誰。任務頁與手機版算一次放進來，各站「待派工」那一步讀（specs/task-queued-step/design.md 6 的 B4）。
// 沒有包的地方是 null，畫面等於改動前：「待派工」加短句。
export const WaitViewContext = createContext<BlockView | null>(null);
