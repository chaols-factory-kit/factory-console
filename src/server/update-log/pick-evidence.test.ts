import { describe, expect, it } from "vitest";
import type { EvidenceFile } from "../source/types.ts";
import { toEvidenceIndex } from "../routes/read.ts";
import { pickEvidence } from "./pick-evidence.ts";

const f = (name: string, mtime?: number): EvidenceFile => ({ name, size: 1, ...(mtime !== undefined ? { mtime } : {}) });
const paths = (refs: { path: string }[]): string[] => refs.map((r) => r.path);
const HEAD = "abc1234def5678";

describe("pickEvidence", () => {
  it("沒有證據：[]", () => {
    expect(pickEvidence(5, HEAD, [])).toEqual([]);
  });

  it("只取最後那一版：其他 commit 資料夾整個丟掉（退回舊版）", () => {
    const out = pickEvidence(5, HEAD, [f("1111111/shots/old.png"), f("abc1234/shots/new.png")]);
    expect(paths(out)).toEqual(["abc1234/shots/new.png"]);
    expect(out[0]).toEqual({ pull: 5, path: "abc1234/shots/new.png", kind: "image", name: "new.png" });
  });

  it("head 對不上任何資料夾：取檔案時間最新的那一個", () => {
    const out = pickEvidence(5, HEAD, [f("1111111/shots/a.png", 100), f("2222222/shots/b.png", 200), f("3333333/shots/c.png", 50)]);
    expect(paths(out)).toEqual(["2222222/shots/b.png"]);
  });

  it("不含兩次比對：run2 丟掉，run1 與 shots 留", () => {
    const out = pickEvidence(5, HEAD, [f("abc1234/run1/a.png"), f("abc1234/run2/a.png"), f("abc1234/shots/b.png")]);
    expect(paths(out)).toEqual(["abc1234/run1/a.png", "abc1234/shots/b.png"]);
  });

  it("不含差異圖：檔名含 diff、expected、actual", () => {
    const out = pickEvidence(5, HEAD, [
      f("abc1234/shots/a-diff.png"),
      f("abc1234/shots/a-expected.png"),
      f("abc1234/shots/a-actual.png"),
      f("abc1234/shots/a.png"),
    ]);
    expect(paths(out)).toEqual(["abc1234/shots/a.png"]);
  });

  it("不含畫面方案：路徑含 ui、plan、mockup；但字裡剛好有 plan 的不算", () => {
    const out = pickEvidence(5, HEAD, [
      f("abc1234/shots/ui/x.png"),
      f("abc1234/shots/plan-a.png"),
      f("abc1234/shots/mockup.png"),
      f("abc1234/shots/explanation.png"),
    ]);
    expect(paths(out)).toEqual(["abc1234/shots/explanation.png"]);
  });

  it("不含同一件事第二次錄：-2、-retry、-again 同名只留第一個", () => {
    const out = pickEvidence(5, HEAD, [
      f("abc1234/run1/flow.webm"),
      f("abc1234/run1/flow-2.webm"),
      f("abc1234/run1/other-retry.png"),
      f("abc1234/run1/other-again.png"),
    ]);
    expect(paths(out)).toEqual(["abc1234/run1/other-again.png", "abc1234/run1/flow.webm"]);
  });

  it("不含首頁還打得開：home、smoke、landing、health 開頭", () => {
    const out = pickEvidence(5, HEAD, [
      f("abc1234/shots/home.png"),
      f("abc1234/shots/smoke-1.png"),
      f("abc1234/shots/landing.png"),
      f("abc1234/shots/health.png"),
      f("abc1234/shots/list.png"),
    ]);
    expect(paths(out)).toEqual(["abc1234/shots/list.png"]);
  });

  it("不含 script 與 snapshots", () => {
    const out = pickEvidence(5, HEAD, [
      f("abc1234/script/a.png"),
      f("abc1234/script/run.cjs"),
      f("abc1234/snapshots/base.png"),
      f("abc1234/shots/a.png"),
    ]);
    expect(paths(out)).toEqual(["abc1234/shots/a.png"]);
  });

  it("只收圖與影片：其他副檔名丟掉；圖在前、影片在後", () => {
    const out = pickEvidence(5, HEAD, [
      f("abc1234/run1/z.webm"),
      f("abc1234/run1/notes.md"),
      f("abc1234/run1/a.mp4"),
      f("abc1234/run1/b.txt"),
      f("abc1234/shots/y.gif"),
      f("abc1234/shots/x.webp"),
      f("abc1234/shots/w.JPG"),
    ]);
    expect(out.map((r) => [r.name, r.kind])).toEqual([
      ["w.JPG", "image"],
      ["x.webp", "image"],
      ["y.gif", "image"],
      ["a.mp4", "video"],
      ["z.webm", "video"],
    ]);
  });

  it("老形狀（shots、run1 直接在 PR 底下）照舊能列", () => {
    const out = pickEvidence(5, HEAD, [f("shots/a.png"), f("run1/v.webm"), f("shots/a-diff.png")]);
    expect(paths(out)).toEqual(["shots/a.png", "run1/v.webm"]);
  });

  it("子資料夾裡的錄影列在一則裡；run2、script 底下的不列", () => {
    const out = pickEvidence(5, HEAD, [
      f("abc1234/shots/a.png"),
      f("abc1234/run1/plan-check/video.webm"),
      f("abc1234/run2/x/video.webm"),
      f("abc1234/script/x/video.webm"),
    ]);
    expect(paths(out)).toEqual(["abc1234/shots/a.png", "abc1234/run1/plan-check/video.webm"]);
    expect(out[1]?.kind).toBe("video");
  });

  it("錄影帶同資料夾的截圖當 poster，沒有就不寫這個欄位；圖片不帶", () => {
    const out = pickEvidence(5, HEAD, [
      f("abc1234/run1/with/v.webm"),
      f("abc1234/run1/with/b.png"),
      f("abc1234/run1/with/a.png"),
      f("abc1234/run1/without/v.webm"),
      f("abc1234/shots/s.png"),
    ]);
    const by = (p: string) => out.find((r) => r.path === p);
    expect(by("abc1234/run1/with/v.webm")).toEqual({
      pull: 5,
      path: "abc1234/run1/with/v.webm",
      kind: "video",
      name: "v.webm",
      poster: "abc1234/run1/with/a.png",
    });
    expect(by("abc1234/run1/without/v.webm")).toEqual({
      pull: 5,
      path: "abc1234/run1/without/v.webm",
      kind: "video",
      name: "v.webm",
    });
    expect(by("abc1234/shots/s.png")).not.toHaveProperty("poster");
  });

  it("同一份清單餵給更新日誌與證據清單，同一段錄影的 poster 相同", () => {
    const files = [f("abc1234/run1/with/v.webm"), f("abc1234/run1/with/a.png"), f("abc1234/run1/with/b.png")];
    const log = pickEvidence(5, HEAD, files).find((r) => r.kind === "video");
    const idx = toEvidenceIndex(files).files.find((r) => r.kind === "video");
    expect(log?.poster).toBe("abc1234/run1/with/a.png");
    expect(idx?.poster).toBe(log?.poster);
  });

  it("檔名照顯示，不改寫", () => {
    const out = pickEvidence(5, HEAD, [f("abc1234/shots/列表-展開.png")]);
    expect(out[0]?.name).toBe("列表-展開.png");
  });
});
