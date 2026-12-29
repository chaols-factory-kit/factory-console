import { createContext, useContext, type ReactNode } from "react";
import type { MachinesResponse } from "../../shared/machines.ts";

const Ctx = createContext<MachinesResponse | null>(null);

// App.tsx 讀一份，整個前端共用。null 與空的 machines 都當成單台。
export function MachinesProvider({ value, children }: { value: MachinesResponse | null; children: ReactNode }): ReactNode {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useMachinesContext(): MachinesResponse | null {
  return useContext(Ctx);
}
