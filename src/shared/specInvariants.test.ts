import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const spec = readFileSync(new URL("../../SPEC.md", import.meta.url), "utf8");

function invariantRows(): Map<number, string> {
  const rows = new Map<number, string>();
  const start = spec.indexOf("\n## 不變量");
  const rest = spec.slice(start + 1);
  const next = rest.indexOf("\n## ", 1);
  const section = next === -1 ? rest : rest.slice(0, next);
  for (const line of section.split("\n")) {
    const m = /^\| (\d+) \| (.*) \|$/.exec(line);
    if (m) rows.set(Number(m[1]), m[2]);
  }
  return rows;
}

const ROWS_1_TO_12: string[] = [
  "控制台預設只在 `127.0.0.1` 上接受連線。廠主啟動時明確開啟區網模式，才另在筆電的私有網段位址上接受連線。",
  "瀏覽器裡讀不到廠主的 GitHub 憑證。",
  "控制台每一個會改 GitHub 狀態的按鈕，都落成一個 GitHub 事件。例外是「跑派工」，以及只影響畫面本身、不改 GitHub 狀態的控制項。「改 GitHub 狀態」指任務的標籤、`spec.json`、PR、repo 的檔案。",
  "控制台關掉再打開，顯示的工廠狀態跟 GitHub 與 repo 上的一樣。",
  "沒有任何一個按鈕一次作用在兩筆以上的任務、兩道以上的核准、兩個以上的檔案、或兩個以上的 PR。",
  "PR 上沒有證據時，畫面上沒有那個 PR 的合併按鈕。",
  "PR 的證據文章一打開就是展開的。",
  "規格的核准與退回按鈕旁一定顯示那一道文件的全文。",
  "GitHub 事件送出失敗時，畫面不顯示成功。",
  "實作、上線、監控三站沒有「退回上一個標籤」以外的按鈕。",
  "控制台只接受 Host 與 Origin 都是本機的請求；區網模式開著時，也接受 Host 與 Origin 是控制台自己的區網位址的請求。廠主筆電上的其他網頁打不進來。關掉配對不放寬 Host 與 Origin 的檢查。",
  "控制台寫的本機日誌只含時間、路徑樣板、狀態碼、錯誤種類、花幾毫秒。",
];

describe("SPEC.md 不變量", () => {
  it("第 1 到 12 條的字與編號不變", () => {
    const rows = invariantRows();
    ROWS_1_TO_12.forEach((text, i) => {
      expect(rows.get(i + 1)).toBe(text);
    });
  });

  it("第 13 條是手機版蓋滿畫面視窗的回上一頁斷言", () => {
    const row = invariantRows().get(13);
    expect(row).toBeDefined();
    expect(row).toContain("手機版");
    expect(row).toContain("蓋滿畫面的視窗");
    expect(row).toContain("回上一頁");
    expect(row).toContain("關掉該視窗");
    expect(row).toContain("不離開這一頁");
    expect(row).toContain("叉叉");
    expect(row).toContain("遮罩");
    expect(row).toContain("不留下多出來的瀏覽紀錄");
    expect(row).toContain("沒蓋滿畫面的視窗不適用");
  });

  it("第 13 條不列舉視窗名稱", () => {
    const row = invariantRows().get(13) ?? "";
    for (const name of ["光箱", "說明視窗", "抽屜"]) {
      expect(row).not.toContain(name);
    }
  });

  it("編號 1 到 13 連續、沒有第 14 條", () => {
    expect([...invariantRows().keys()]).toEqual(
      Array.from({ length: 13 }, (_, i) => i + 1),
    );
  });
});
