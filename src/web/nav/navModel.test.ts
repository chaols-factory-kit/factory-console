import { describe, expect, it } from "vitest";
import type { Box, Task } from "../../shared/model.ts";
import type { Route } from "../route.ts";
import { navModel } from "./navModel.ts";

function task(number: number, box: Box | null, closed = false): Task {
  return {
    number,
    title: `任務 ${number}`,
    state: closed ? "closed" : "open",
    place: closed || box === null ? null : { box, state: "waiting", since: null },
  } as unknown as Task;
}

const HOME = { label: "產線", href: "#/" };

describe("navModel：current 四格", () => {
  const cases: [Route, string | null][] = [
    [{ page: "home" }, "home"],
    // 正在看的任務在等你決定：「待決定」亮起。task() 做的是在等的任務。
    [{ page: "task", number: 12, raw: "12", station: null }, "decide"],
    [{ page: "task", number: 12, raw: "12", station: "review" }, "decide"],
    [{ page: "task", number: 99, raw: "99", station: null }, null],
    [{ page: "done" }, "done"],
    [{ page: "update-log" }, "specs"],
    [{ page: "update-log-item", number: 5, raw: "5" }, "specs"],
    [{ page: "spec", name: "alpha" }, "specs"],
    [{ page: "learn", lesson: null }, "learn"],
    [{ page: "learn", lesson: "工廠" }, "learn"],
    [{ page: "m-learn", lesson: null }, "learn"],
    [{ page: "m-line" }, "home"],
    [{ page: "m-done" }, "done"],
    [{ page: "m-specs" }, "specs"],
    [{ page: "m-spec-view", name: "x" }, "specs"],
    [{ page: "m-more" }, null],
    [{ page: "m-new-task" }, null],
    [{ page: "m-dispatch" }, null],
    [{ page: "m-task", number: 5, raw: "5" }, "home"],
    [{ page: "m-review", number: 5, raw: "5" }, "home"],
    [{ page: "m-verify", number: 5, raw: "5" }, "home"],
  ];
  for (const [route, current] of cases) {
    it(`${route.page} → ${current ?? "無"}`, () => {
      expect(navModel(route, [task(12, "審查關卡")]).current).toBe(current);
    });
  }
});

describe("navModel：麵包屑", () => {
  it("home、done、更新日誌 沒有麵包屑", () => {
    expect(navModel({ page: "home" }).crumbs).toEqual([]);
    expect(navModel({ page: "done" }).crumbs).toEqual([]);
    expect(navModel({ page: "update-log" }).crumbs).toEqual([]);
  });

  it("spec：產線 / 更新日誌 / 名稱，只有最後一段沒有網址", () => {
    expect(navModel({ page: "spec", name: "alpha" }).crumbs).toEqual([
      HOME,
      { label: "更新日誌", href: "#/update-log" },
      { label: "alpha", href: null },
    ]);
  });

  it("update-log-item：產線 / 更新日誌 / #編號", () => {
    expect(navModel({ page: "update-log-item", number: 5, raw: "5" }).crumbs).toEqual([
      HOME,
      { label: "更新日誌", href: "#/update-log" },
      { label: "#5", href: null },
    ]);
  });

  it("task：產線 / 框 / #編號", () => {
    expect(navModel({ page: "task", number: 12, raw: "12", station: null }, [task(12, "審查關卡")]).crumbs).toEqual([
      HOME,
      { label: "審查關卡", href: "#/" },
      { label: "#12", href: null },
    ]);
  });

  it("任務已關掉：只有「產線 / #編號」", () => {
    expect(navModel({ page: "task", number: 12, raw: "12", station: null }, [task(12, "審查關卡", true)]).crumbs).toEqual([
      HOME,
      { label: "#12", href: null },
    ]);
  });

  it("找不到任務：只有「產線 / #編號」，編號不合法時寫原字", () => {
    expect(navModel({ page: "task", number: 99, raw: "99", station: null }, []).crumbs).toEqual([HOME, { label: "#99", href: null }]);
    expect(navModel({ page: "task", number: null, raw: "abc", station: null }).crumbs).toEqual([HOME, { label: "#abc", href: null }]);
  });

  it("沒有 place：省略框那一段", () => {
    expect(navModel({ page: "task", number: 12, raw: "12", station: null }, [task(12, null)]).crumbs).toEqual([HOME, { label: "#12", href: null }]);
  });

  it("名稱很長時原字不被截斷", () => {
    const name = "很長的規格名稱-".repeat(40);
    expect(navModel({ page: "spec", name }).crumbs[2]?.label).toBe(name);
  });
});
