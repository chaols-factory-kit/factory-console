import { describe, expect, it } from "vitest";
import { commentSentence, leadLine } from "./sentence.ts";

// specs/task-history-readable/design.md 第 6 節 B1 的記號表與七條判法。
const note = (station: string, body: string): string => `<!-- fac-station: ${station} -->\n${body}`;
const dispatch = (body: string): string => note("dispatch", body);

describe("leadLine", () => {
  it.each([
    ["站名註記與 HTML 註解行", `${note("fac-triage", "<!-- fac-outer -->\n\n第一行")}`, "第一行"],
    ["圍籬行跳過，裡面照原字", "```sh\n## 照原字 **不動**\n```", "## 照原字 **不動**"],
    ["表格分隔行與分隔線", "---\n|---|:--:|\n* * *\n內容", "內容"],
    ["標題", "## 分辨結果", "分辨結果"],
    ["引用、清單、勾選框", "> - [ ] 要做的事", "要做的事"],
    ["有序清單", "1. 第一步", "第一步"],
    ["#123 後面沒有空白的不動", "#123 的後續", "#123 的後續"],
    ["粗體、刪除線、單一星號、反引號", "**廠主**說 ~~舊的~~ *重點* `npm test`", "廠主說 舊的 重點 npm test"],
    ["沒收尾的 **", "**很長的一句", "很長的一句"],
    ["路徑的星號與底線、乘號不動", "改 `src/**/*.ts` 與 src/**/*.ts 的 seed_data，2 ** 8，*.ts 與 *.js", "改 src/**/*.ts 與 src/**/*.ts 的 seed_data，2 ** 8，*.ts 與 *.js"],
    ["反引號裡的記號照原字", "輸入 `**a**` 就好", "輸入 **a** 就好"],
    ["連結與圖片只留字", "看 [這一份](https://example.com/a_(b)) 與 ![截圖](x.png)", "看 這一份 與 截圖"],
    ["表格列拿掉直線", "| 項目 | 值 |", "項目 值"],
    ["拿掉之後是空的看下一行", "> \n**  **\n![](x.png)\n有字", "有字"],
    ["全部都沒有", "<!-- a -->\n\n---", "留言"],
  ])("%s", (_, body, line) => {
    expect(leadLine(body)).toBe(line);
  });
});

describe("commentSentence", () => {
  it.each([
    ["路線說明（沒有站名註記）", "類型：fac-kind-feature。等級：好撤銷 × 大範圍\n路線：複雜", "分辨好了：功能，好撤銷 × 大範圍"],
    ["路線說明（分辨站、粗體、括號、格）", note("fac-triage", "**類型**：新功能（畫面）。**格**：難撤銷 × 小範圍"), "分辨好了：功能，難撤銷 × 小範圍"],
    ["路線說明的其他類型", "類型：`fac-kind-bug`。等級：好撤銷 × 小範圍", "分辨好了：錯誤修正，好撤銷 × 小範圍"],
    ["審查標出", dispatch("派工：審查站寫好風險說明了（`fac-review-flagged`，`abc1234`），等你看。\n\n- 可以往下走"), "審查寫好了，有標出要看的地方"],
    ["審查沒有", dispatch("派工：審查站寫好風險說明了（`fac-review-clean`，`abc1234`），等你看。"), "審查寫好了，沒有要特別看的地方"],
    ["審查的新寫法", dispatch("派工：審查站寫好程式檢查結果了（`fac-review-clean`，`abc1234`），等你看。"), "審查寫好了，沒有要特別看的地方"],
    ["兩次比對不一致",dispatch("派工：驗證站對 `abc1234` 兩次比對不一致。先重派一次驗證站，完整重跑（腳手架 #279）。"), "兩次畫面比對不一樣，驗證重跑一次"],
    ["派工退回衝突", dispatch("## 派工退回實作：PR #12 跟 `main` 衝突\n\n解掉"), "跟別的改動衝突，退回實作"],
    ["autopilot 退回衝突，沒有站名註記", "## autopilot 退回實作：PR #12 跟 `main` 衝突", "跟別的改動衝突，退回實作"],
    ["派工的其他句子只換代號", dispatch("派工：`fac-implement` 的工人做完了，過程中被擋了 3 次。"), "派工：實作站的工人做完了，過程中被擋了 3 次。"],
    ["代設核准換代號", note("approve-spec", "**代設核准：`fac-gate-design-auto`**"), "代設核准：決定模式：技術設計，自動"],
    ["沒有站名註記的派工句子", "派工：`fac-verify` 停了", "派工：驗證站停了"],
  ])("%s", (_, body, sentence) => {
    expect(commentSentence(body)).toBe(sentence);
  });

  it.each([
    ["廠主", "把 `fac-ready` 換回去，**先不要**合併", "把 fac-ready 換回去，先不要合併"],
    ["工人", note("fac-implement", "## 改了 `fac-spec` 那一段"), "改了 fac-spec 那一段"],
    ["工人抄了派工的句子", note("fac-review", "派工：審查站寫好風險說明了（`fac-review-flagged`，`a`）"), "派工：審查站寫好風險說明了（fac-review-flagged，a）"],
    ["別站寫的類型行不轉", note("fac-implement", "類型：功能。等級：好撤銷 × 大範圍"), "類型：功能。等級：好撤銷 × 大範圍"],
    ["認不得的類型不轉", "類型：重構。等級：好撤銷 × 大範圍", "類型：重構。等級：好撤銷 × 大範圍"],
  ])("別人寫的不轉換：%s", (_, body, sentence) => {
    expect(commentSentence(body)).toBe(sentence);
  });

  it("超過 80 字截斷；沒有字寫「留言」", () => {
    expect(commentSentence(`${"長".repeat(100)}\n第二行`)).toBe(`${"長".repeat(80)}…`);
    expect(commentSentence("")).toBe("留言");
  });
});
