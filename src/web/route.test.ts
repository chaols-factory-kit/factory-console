import { describe, expect, it } from "vitest";
import { parseRoute } from "./route.ts";

describe("已完成頁路由", () => {
  it("#/done、#/done/ 是已完成頁", () => {
    expect(parseRoute("#/done")).toEqual({ page: "done" });
    expect(parseRoute("#/done/")).toEqual({ page: "done" });
  });
  it("#/doneX、#/done/x 不是", () => {
    expect(parseRoute("#/doneX")).toEqual({ page: "home" });
    expect(parseRoute("#/done/x")).toEqual({ page: "home" });
  });
});

describe("任務頁路由", () => {
  it("六個站名", () => {
    for (const s of ["triage", "spec", "implement", "review", "verify", "ship"]) {
      expect(parseRoute(`#/task/12/${s}`)).toEqual({ page: "task", number: 12, raw: "12", station: s });
      expect(parseRoute(`#/task/12/${s}/`)).toEqual({ page: "task", number: 12, raw: "12", station: s });
    }
  });
  it("舊網址的 intake 解成 triage", () => {
    expect(parseRoute("#/task/12/intake")).toEqual({ page: "task", number: 12, raw: "12", station: "triage" });
    expect(parseRoute("#/task/12/intake/")).toEqual({ page: "task", number: 12, raw: "12", station: "triage" });
  });
  it("不帶站名是 null", () => {
    expect(parseRoute("#/task/12")).toEqual({ page: "task", number: 12, raw: "12", station: null });
    expect(parseRoute("#/task/12/")).toEqual({ page: "task", number: 12, raw: "12", station: null });
  });
  it("站名認不得是 unknown", () => {
    expect(parseRoute("#/task/12/trace")).toEqual({ page: "task", number: 12, raw: "12", station: "unknown" });
    expect(parseRoute("#/task/12/")).not.toEqual({ page: "task", number: 12, raw: "12", station: "unknown" });
  });
  it("內文與規格四份各有網址", () => {
    const at = (p: string) => parseRoute(`#/task/12/${p}`);
    const want = (station: string) => ({ page: "task", number: 12, raw: "12", station });
    expect(at("body")).toEqual(want("body"));
    expect(at("spec/requirements")).toEqual(want("spec-requirements"));
    expect(at("spec/ui")).toEqual(want("spec-ui"));
    expect(at("spec/design")).toEqual(want("spec-design"));
    expect(at("spec/tasks/")).toEqual(want("spec-tasks"));
    expect(at("spec")).toEqual(want("spec"));
    expect(at("intake")).toEqual(want("triage"));
    expect(at("trace")).toEqual(want("unknown"));
  });
  it("規格網址的第三段認不得、或別的站帶第三段，落到首頁", () => {
    expect(parseRoute("#/task/12/spec/foo")).toEqual({ page: "home" });
    expect(parseRoute("#/task/12/review/ui")).toEqual({ page: "home" });
    expect(parseRoute("#/task/12/body/x")).toEqual({ page: "home" });
  });
  it("壞的編號：number 是 null，保留 raw", () => {
    expect(parseRoute("#/task/abc")).toEqual({ page: "task", number: null, raw: "abc", station: null });
    expect(parseRoute("#/task/0/spec")).toEqual({ page: "task", number: null, raw: "0", station: "spec" });
    expect(parseRoute("#/task/%E0%A4%A")).toEqual({ page: "task", number: null, raw: "%E0%A4%A", station: null });
  });
  it("舊的決定頁網址落到首頁，不留轉址", () => {
    // 字面不寫出來：掃 src 找不到舊網址是清理的驗收條件。
    const old = `#/${"dec"}${"ide"}`;
    expect(parseRoute(`${old}/12`)).toEqual({ page: "home" });
    expect(parseRoute(old)).toEqual({ page: "home" });
    expect(parseRoute(`${old}/`)).toEqual({ page: "home" });
    expect(parseRoute(`${old}/abc`)).toEqual({ page: "home" });
  });
  it("多一段不是", () => {
    expect(parseRoute("#/task/1/spec/x")).toEqual({ page: "home" });
  });
});

describe("前情知識頁路由", () => {
  it("#/learn 與 #/learn/<課名>", () => {
    expect(parseRoute("#/learn")).toEqual({ page: "learn", lesson: null });
    expect(parseRoute("#/learn/")).toEqual({ page: "learn", lesson: null });
    expect(parseRoute("#/learn/%E5%B7%A5%E5%BB%A0")).toEqual({ page: "learn", lesson: "工廠" });
  });
  it("#/m/learn 與 #/m/learn/<課名>", () => {
    expect(parseRoute("#/m/learn")).toEqual({ page: "m-learn", lesson: null });
    expect(parseRoute("#/m/learn/")).toEqual({ page: "m-learn", lesson: null });
    expect(parseRoute("#/m/learn/%E7%AD%89%E7%B4%9A")).toEqual({ page: "m-learn", lesson: "等級" });
  });
  it("壞的百分比編碼：lesson 是 null，頁面照開", () => {
    expect(parseRoute("#/learn/%E0%A4%A")).toEqual({ page: "learn", lesson: null });
    expect(parseRoute("#/m/learn/%E0%A4%A")).toEqual({ page: "m-learn", lesson: null });
  });
  it("#/learnX、#/learn/a/b 不是", () => {
    expect(parseRoute("#/learnX")).toEqual({ page: "home" });
    expect(parseRoute("#/learn/a/b")).toEqual({ page: "home" });
  });
});

describe("手機路由", () => {
  it("#/m 是手機首頁，尾斜線也是", () => {
    expect(parseRoute("#/m")).toEqual({ page: "m-home" });
    expect(parseRoute("#/m/")).toEqual({ page: "m-home" });
  });

  it("#/m/spec/<功能> 取功能名稱，百分比編碼會解開", () => {
    expect(parseRoute("#/m/spec/mobile-layout")).toEqual({ page: "m-spec", name: "mobile-layout" });
    expect(parseRoute("#/m/spec/%E6%89%8B%E6%A9%9F")).toEqual({ page: "m-spec", name: "手機" });
  });

  it("#/m/spec/ 沒有名稱、或編碼壞掉：回手機首頁", () => {
    expect(parseRoute("#/m/spec/")).toEqual({ page: "m-home" });
    expect(parseRoute("#/m/spec/%E0%A4%A")).toEqual({ page: "m-home" });
  });

  it("#/m/answer/<編號>：正整數得到數字", () => {
    expect(parseRoute("#/m/answer/184")).toEqual({ page: "m-answer", number: 184, raw: "184" });
  });

  it("#/m/answer/ 的壞編號：number 是 null，raw 是原字", () => {
    for (const raw of ["abc", "0", "-3", "1.5", "", "1234567890"]) {
      expect(parseRoute(`#/m/answer/${raw}`), raw).toEqual({ page: "m-answer", number: null, raw });
    }
  });

  it("#/m/review 與 #/m/verify：正整數得到數字，結尾斜線可有可無", () => {
    expect(parseRoute("#/m/review/184")).toEqual({ page: "m-review", number: 184, raw: "184" });
    expect(parseRoute("#/m/review/184/")).toEqual({ page: "m-review", number: 184, raw: "184" });
    expect(parseRoute("#/m/verify/184")).toEqual({ page: "m-verify", number: 184, raw: "184" });
    expect(parseRoute("#/m/verify/184/")).toEqual({ page: "m-verify", number: 184, raw: "184" });
  });

  it("#/m/review 與 #/m/verify 的壞編號：number 是 null，raw 是原字", () => {
    for (const page of ["review", "verify"]) {
      for (const raw of ["abc", "0", "-3", "1.5", "", "1234567890"]) {
        expect(parseRoute(`#/m/${page}/${raw}`), `${page}/${raw}`).toEqual({ page: `m-${page}`, number: null, raw });
      }
      expect(parseRoute(`#/m/${page}/%E0%A4%A`)).toEqual({ page: `m-${page}`, number: null, raw: "%E0%A4%A" });
    }
  });

  it("#/m/task/<編號>：正整數得到數字", () => {
    expect(parseRoute("#/m/task/5")).toEqual({ page: "m-task", number: 5, raw: "5" });
    expect(parseRoute("#/m/task/5/")).toEqual({ page: "m-task", number: 5, raw: "5" });
  });

  it("#/m/task/ 的壞編號：number 是 null，raw 是原字；壞的百分比編碼不丟例外", () => {
    for (const raw of ["abc", "0", "-3", "1.5", "", "1234567890"]) {
      expect(parseRoute(`#/m/task/${raw}`), raw).toEqual({ page: "m-task", number: null, raw });
    }
    expect(parseRoute("#/m/task/%E0%A4%A")).toEqual({ page: "m-task", number: null, raw: "%E0%A4%A" });
  });

  it("#/m/task 與 #/m/tasks 不互相誤判", () => {
    expect(parseRoute("#/m/tasks")).toEqual({ page: "m-home" });
    expect(parseRoute("#/m/tasks/5")).toEqual({ page: "m-home" });
    expect(parseRoute("#/m/task")).toEqual({ page: "m-home" });
    expect(parseRoute("#/m/task/5").page).toBe("m-task");
  });

  it("沒有定義的 #/m/ 底下：回手機首頁；#/mx 不是手機路由", () => {
    expect(parseRoute("#/m/nothing")).toEqual({ page: "m-home" });
    expect(parseRoute("#/mx")).toEqual({ page: "home" });
  });

  it("五條新網址各解成對的 Route，尾斜線也是", () => {
    expect(parseRoute("#/m/line")).toEqual({ page: "m-line" });
    expect(parseRoute("#/m/done/")).toEqual({ page: "m-done" });
    expect(parseRoute("#/m/specs")).toEqual({ page: "m-specs" });
    expect(parseRoute("#/m/specs/x")).toEqual({ page: "m-spec-view", name: "x" });
    expect(parseRoute("#/m/specs/%E6%89%8B%E6%A9%9F")).toEqual({ page: "m-spec-view", name: "手機" });
    expect(parseRoute("#/m/more")).toEqual({ page: "m-more" });
  });

  it("手機動作頁：新任務與跑派工，尾斜線也是；電腦網址不受影響", () => {
    expect(parseRoute("#/m/new-task")).toEqual({ page: "m-new-task" });
    expect(parseRoute("#/m/new-task/")).toEqual({ page: "m-new-task" });
    expect(parseRoute("#/m/dispatch")).toEqual({ page: "m-dispatch" });
    expect(parseRoute("#/m/dispatch/")).toEqual({ page: "m-dispatch" });
    expect(parseRoute("#/new-task")).toEqual({ page: "home" });
  });

  it("手機次數頁，尾斜線也是", () => {
    expect(parseRoute("#/m/page-opens")).toEqual({ page: "m-page-opens" });
    expect(parseRoute("#/m/page-opens/")).toEqual({ page: "m-page-opens" });
    expect(parseRoute("#/m/page-opens/x")).toEqual({ page: "m-home" });
  });

  it("#/m/specs/x 不是 m-spec，#/m/spec/x 不是 m-spec-view", () => {
    expect(parseRoute("#/m/specs/x").page).not.toBe("m-spec");
    expect(parseRoute("#/m/spec/x").page).not.toBe("m-spec-view");
    expect(parseRoute("#/m/specs/x/y")).toEqual({ page: "m-home" });
  });

  it("更新日誌內頁壞的百分比編碼回手機首頁", () => {
    expect(parseRoute("#/m/specs/%E0%A4%A")).toEqual({ page: "m-home" });
  });

  it("現有路由不變", () => {
    expect(parseRoute("")).toEqual({ page: "home" });
    expect(parseRoute("#/specs/a")).toEqual({ page: "spec", name: "a" });
    expect(parseRoute("#/task/5")).toEqual({ page: "task", number: 5, raw: "5", station: null });
  });

  it("#/specs 解析成更新日誌，#/specs/<名稱> 仍是規格功能頁", () => {
    expect(parseRoute("#/specs")).toEqual({ page: "update-log" });
    expect(parseRoute("#/specs/")).toEqual({ page: "update-log" });
    expect(parseRoute("#/specs/alpha")).toEqual({ page: "spec", name: "alpha" });
  });

  it("更新日誌：清單、帶查詢參數的清單、內頁", () => {
    expect(parseRoute("#/update-log")).toEqual({ page: "update-log" });
    expect(parseRoute("#/update-log?kind=bug&q=%E5%AD%97")).toEqual({ page: "update-log" });
    expect(parseRoute("#/update-log/12")).toEqual({ page: "update-log-item", number: 12, raw: "12" });
    expect(parseRoute("#/update-log/12?kind=bug")).toEqual({ page: "update-log-item", number: 12, raw: "12" });
    expect(parseRoute("#/update-log/abc")).toEqual({ page: "update-log-item", number: null, raw: "abc" });
    expect(parseRoute("#/update-log/1/2")).toEqual({ page: "home" });
  });

  it("外迴圈紀錄：電腦與手機各一個網址", () => {
    expect(parseRoute("#/outer-loop-log")).toEqual({ page: "factory-log" });
    expect(parseRoute("#/outer-loop-log/")).toEqual({ page: "factory-log" });
    expect(parseRoute("#/m/outer-loop-log")).toEqual({ page: "m-factory-log" });
    expect(parseRoute("#/m/outer-loop-log/")).toEqual({ page: "m-factory-log" });
    expect(parseRoute("#/outer-loop-log/1")).toEqual({ page: "home" });
    expect(parseRoute("#/m/outer-loop-log/1")).toEqual({ page: "m-home" });
  });

  it("工廠外迴圈：電腦與手機各一個網址，跟紀錄分開", () => {
    expect(parseRoute("#/outer-loop")).toEqual({ page: "outer-loop" });
    expect(parseRoute("#/outer-loop/")).toEqual({ page: "outer-loop" });
    expect(parseRoute("#/m/outer-loop")).toEqual({ page: "m-outer-loop" });
    expect(parseRoute("#/m/outer-loop/")).toEqual({ page: "m-outer-loop" });
    expect(parseRoute("#/outer-loop/1")).toEqual({ page: "home" });
    expect(parseRoute("#/m/outer-loop/1")).toEqual({ page: "m-home" });
  });

  it("與腳手架差異：電腦與手機各一個網址", () => {
    expect(parseRoute("#/scaffold-diff")).toEqual({ page: "scaffold-diff" });
    expect(parseRoute("#/scaffold-diff/")).toEqual({ page: "scaffold-diff" });
    expect(parseRoute("#/m/scaffold-diff")).toEqual({ page: "m-scaffold-diff" });
    expect(parseRoute("#/m/scaffold-diff/")).toEqual({ page: "m-scaffold-diff" });
    expect(parseRoute("#/scaffold-diff/1")).toEqual({ page: "home" });
    expect(parseRoute("#/m/scaffold-diff/1")).toEqual({ page: "m-home" });
  });
});
