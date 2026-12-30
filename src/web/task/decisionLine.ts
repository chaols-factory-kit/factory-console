// 決定那幾個字，電腦右欄與手機決定區共用。
export { ACTION, actionOf, STATION, WHO } from "../../shared/decision-text.ts";

// 決定列的「哪一關」：規格那一筆寫是哪一道。
export const GATE_TEXT = { requirements: "需求", design: "設計", tasks: "拆單" } as const;
