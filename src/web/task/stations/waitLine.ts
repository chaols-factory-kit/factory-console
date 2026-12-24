import type { Task } from "../../../shared/model.ts";
import { BLOCKERS_SHOWN, type BlockView } from "../../../shared/waiting-on.ts";
import { waitReason } from "./triageScene.ts";

export interface WaitLine {
  title: "等待中" | "待派工";
  numbers: number[];
  more: number;
  text: string | null;
}

// 「待派工」那一步叫什麼、寫什麼。只有被別的任務擋住（waiting）才叫「等待中」。
export function waitLine(task: Task, view: BlockView | null): WaitLine {
  if (view?.kind === "waiting") {
    return {
      title: "等待中",
      numbers: view.blockers.slice(0, BLOCKERS_SHOWN).map((b) => b.number),
      more: Math.max(0, view.blockers.length - BLOCKERS_SHOWN),
      text: null,
    };
  }
  if (view?.kind === "children") {
    return { title: "待派工", numbers: view.open.map((c) => c.number), more: view.more, text: null };
  }
  return { title: "待派工", numbers: [], more: 0, text: waitReason(task) };
}
