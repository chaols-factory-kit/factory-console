import { createContext, useContext } from "react";
import type { DispatchHaltView } from "./useDispatchHalt.ts";

// App 讀一次，首頁、產線頁與任務頁共用。沒有 Provider 時當沒有暫停。
export const DispatchHaltContext = createContext<DispatchHaltView>({ data: null, settled: true });

export const useDispatchHaltView = (): DispatchHaltView => useContext(DispatchHaltContext);
