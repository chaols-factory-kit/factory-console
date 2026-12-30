// 決定那幾個字，電腦右欄與手機決定區共用。
export { ACTION, actionOf, STATION, WHO } from "../../shared/decision-text.ts";

// 規格那一筆是哪一道。
export const GATE_TEXT = { requirements: "需求與畫面", design: "設計", tasks: "拆單" } as const;
