// 標籤與站代號的中文名稱（specs/task-history-readable/requirements.md「中文名稱」）。純函式。
import { isValue } from "../../shared/gate-labels.ts";
import { SEVERITY, SEVERITY_LEVELS } from "../../shared/severity.ts";

const LABELS: Record<string, string> = {
  "fac-triage": "待分辨",
  "fac-ready": "待實作",
  "fac-needs-spec": "待寫規格",
  "fac-needs-info": "待補充",
  "fac-needs-decision": "待裁決",
  "fac-wont-do": "不處理",
  "fac-in-pr": "PR 開了",
  "fac-review-clean": "審查沒有要特別看的地方",
  "fac-review-flagged": "審查標出了要看的地方",
  "fac-evidence": "等看證據",
  "fac-kind-bug": "類型：錯誤修正",
  "fac-kind-feature": "類型：功能",
  "fac-kind-copy": "類型：文字",
  "fac-kind-chore": "類型：雜務",
  ...Object.fromEntries(SEVERITY_LEVELS.map((l) => [SEVERITY[l].label, `等級：${SEVERITY[l].name}`])),
  "fac-gate-engineer": "決定模式：工程師",
  "fac-gate-pm": "決定模式：PM",
  "fac-gate-general": "決定模式：一般人",
  "fac-gate-autopilot": "決定模式：autopilot",
  // 對照表寫舊名稱。控制台自己寫的字照 specs/check-result-rename 用「程式檢查結果」。
  "fac-gate-reviewed": "看過程式檢查結果",
  "fac-gate-rerun": "重新派工",
};

const GATE_CELLS: Record<string, string> = {
  requirements: "需求與畫面",
  design: "技術設計",
  tasks: "拆任務",
  review: "看程式檢查結果",
  verify: "看證據後合併",
};
const GATE_VALUES: Record<string, string> = { stop: "停", auto: "自動", "stop-if-ui": "有畫面才停" };

export function labelName(label: string): string {
  if (!label.startsWith("fac-")) return label;
  const fixed = LABELS[label];
  if (fixed !== undefined) return fixed;
  const [, cell = "", value = ""] = /^fac-gate-([a-z]+)-(.+)$/.exec(label) ?? [];
  if (GATE_CELLS[cell] !== undefined && isValue(cell, value)) return `決定模式：${GATE_CELLS[cell]}，${GATE_VALUES[value]}`;
  if (label.startsWith("fac-outer")) return "外迴圈";
  if (label.startsWith("fac-upgrade")) return "升級腳手架";
  return "工廠標籤";
}

const SKILLS: Record<string, string> = {
  "fac-spec": "規格站",
  "fac-implement": "實作站",
  "fac-review": "審查站",
  "fac-verify": "驗證站",
  "fac-ship": "上線站",
  "fac-monitor": "監控站",
  "fac-intake": "開任務",
};

// 代號連同包著它的反引號，再加後面本來就接的「站」。前面緊接 / 或英數字的是檔案路徑，不認。
const CODE = /`?(?<![A-Za-z0-9/])(fac-[a-z0-9]+(?:-[a-z0-9]+)*)`?(\s*站)?/g;
// fac-triage 前面是這幾個動詞時，講的是標籤，不是分辨站。
const LABEL_VERB = /(?:換成|換回|貼上|貼|撕掉)了?\s*$/;

// 換上去的中文跟前後的中文之間不留空白。\u0001 夾住換上去的那一段。
const SPACE_BEFORE = /(?<=[\p{sc=Han}\u3000-\u303f\uff00-\uff65])[ \t]+(?=\u0001\p{sc=Han})/gu;
const SPACE_AFTER = /(?<=\p{sc=Han}\u0001)[ \t]+(?=[\p{sc=Han}\u3000-\u303f\uff00-\uff65])/gu;

export function replaceCodes(sentence: string): string {
  return sentence
    .replace(CODE, (_, code: string, station: string | undefined, offset: number) => {
      const name =
        code === "fac-triage"
          ? LABEL_VERB.test(sentence.slice(0, offset))
            ? "待分辨"
            : "分辨站"
          : code.startsWith("fac-improve-")
            ? "外迴圈"
            : (SKILLS[code] ?? labelName(code));
      return `\u0001${name}\u0001${name.endsWith("站") ? "" : (station ?? "")}`;
    })
    .replace(SPACE_BEFORE, "")
    .replace(SPACE_AFTER, "")
    .replaceAll("\u0001", "");
}
