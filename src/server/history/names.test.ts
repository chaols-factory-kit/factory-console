import { describe, expect, it } from "vitest";
import { labelName, replaceCodes } from "./names.ts";

// specs/task-history-readable/requirements.md「中文名稱」那一張表，一列一條。
describe("labelName", () => {
  it.each([
    ["fac-triage", "待分辨"],
    ["fac-ready", "待實作"],
    ["fac-needs-spec", "待寫規格"],
    ["fac-needs-info", "待補充"],
    ["fac-needs-decision", "待裁決"],
    ["fac-wont-do", "不處理"],
    ["fac-in-pr", "PR 開了"],
    ["fac-review-clean", "審查沒有要特別看的地方"],
    ["fac-review-flagged", "審查標出了要看的地方"],
    ["fac-evidence", "等看證據"],
    ["fac-kind-bug", "類型：錯誤修正"],
    ["fac-kind-feature", "類型：功能"],
    ["fac-kind-copy", "類型：文字"],
    ["fac-kind-chore", "類型：雜務"],
    ["fac-sev-normal", "等級：一般"],
    ["fac-sev-notice", "等級：留意"],
    ["fac-sev-important", "等級：重要"],
    ["fac-sev-major", "等級：重大"],
    ["fac-gate-engineer", "決定模式：工程師"],
    ["fac-gate-pm", "決定模式：PM"],
    ["fac-gate-general", "決定模式：一般人"],
    ["fac-gate-autopilot", "決定模式：autopilot"],
    ["fac-gate-requirements-stop-if-ui", "決定模式：需求與畫面，有畫面才停"],
    ["fac-gate-design-auto", "決定模式：技術設計，自動"],
    ["fac-gate-tasks-stop", "決定模式：拆任務，停"],
    ["fac-gate-review-auto", "決定模式：看程式檢查結果，自動"],
    ["fac-gate-verify-stop", "決定模式：看證據後合併，停"],
    ["fac-gate-reviewed", "看過程式檢查結果"],
    ["fac-gate-rerun", "重新派工"],
    ["fac-outer", "外迴圈"],
    ["fac-outer-approve-1-0123abcd", "外迴圈"],
    ["fac-upgrade", "升級腳手架"],
    ["fac-upgrade-confirm", "升級腳手架"],
    ["fac-something-new", "工廠標籤"],
    ["fac-gate-verify-maybe", "工廠標籤"],
    ["bug", "bug"],
  ])("%s → %s", (label, name) => {
    expect(labelName(label)).toBe(name);
  });
});

describe("replaceCodes", () => {
  it.each([
    ["`fac-spec` 的工人", "規格站的工人"],
    ["`fac-implement` 的工人做完了", "實作站的工人做完了"],
    ["fac-review 寫好了", "審查站寫好了"],
    ["派 `fac-verify`", "派驗證站"],
    ["`fac-ship` 與 `fac-monitor`", "上線站與監控站"],
    ["`fac-intake`", "開任務"],
    ["`fac-outer-apply` 與 `fac-improve-spec`", "外迴圈與外迴圈"],
    ["`fac-triage` 的工人", "分辨站的工人"],
    ["換回 `fac-triage`", "換回待分辨"],
    ["換成`fac-triage`", "換成待分辨"],
    ["貼上了 `fac-triage`", "貼上了待分辨"],
    ["撕掉 fac-triage", "撕掉待分辨"],
    ["貼 `fac-triage`", "貼待分辨"],
    ["`fac-implement` 站停了", "實作站停了"],
    ["fac-triage站", "分辨站"],
    ["撕掉 `fac-evidence`", "撕掉等看證據"],
    ["任務帶 `fac-ready`、`fac-kind-bug`", "任務帶待實作、類型：錯誤修正"],
    // 換上去的字開頭是英文的，前面的空白留著。
    ["撕掉 `fac-in-pr`", "撕掉 PR 開了"],
    ["（`fac-review-flagged`）", "（審查標出了要看的地方）"],
    ["沒有代號的一句 照原樣", "沒有代號的一句 照原樣"],
  ])("「%s」→「%s」", (from, to) => {
    expect(replaceCodes(from)).toBe(to);
  });

  it.each([".claude/skills/fac-spec/SKILL.md", "docs/fac-ready.md", "prefac-ready", "改 `.claude/skills/fac-triage/SKILL.md`"])("路徑與英數字後面的不換：%s", (text) => {
    expect(replaceCodes(text)).toBe(text);
  });
});
