import { describe, expect, it } from "vitest";
import { taskNumberOfHref } from "./taskLink.ts";

const REPO = "acme/factory";

describe("taskNumberOfHref", () => {
  it("認得 #/task/N、#/task/N/…、#/m/task/N", () => {
    expect(taskNumberOfHref("#/task/123", REPO)).toBe(123);
    expect(taskNumberOfHref("#/task/123/review", REPO)).toBe(123);
    expect(taskNumberOfHref("#/m/task/45", REPO)).toBe(45);
  });

  it("認得同 repo 的完整網址，repo 不分大小寫，可以帶 / ? # 結尾", () => {
    expect(taskNumberOfHref("https://github.com/acme/factory/issues/7", REPO)).toBe(7);
    expect(taskNumberOfHref("https://github.com/ACME/Factory/issues/7", REPO)).toBe(7);
    expect(taskNumberOfHref("https://github.com/acme/factory/issues/7/", REPO)).toBe(7);
    expect(taskNumberOfHref("https://github.com/acme/factory/issues/7?x=1", REPO)).toBe(7);
    expect(taskNumberOfHref("https://github.com/acme/factory/issues/7#issuecomment-1", REPO)).toBe(7);
  });

  it("不認得別的 repo、/pull/、前綴相同的別個 repo", () => {
    expect(taskNumberOfHref("https://github.com/other/factory/issues/7", REPO)).toBeNull();
    expect(taskNumberOfHref("https://github.com/acme/factory/pull/7", REPO)).toBeNull();
    expect(taskNumberOfHref("https://github.com/acme/factory-two/issues/7", REPO)).toBeNull();
  });

  it("編號 0、007、十位數、非數字都不認得", () => {
    expect(taskNumberOfHref("#/task/0", REPO)).toBeNull();
    expect(taskNumberOfHref("#/task/007", REPO)).toBeNull();
    expect(taskNumberOfHref("#/task/1234567890", REPO)).toBeNull();
    expect(taskNumberOfHref("#/task/abc", REPO)).toBeNull();
    expect(taskNumberOfHref("https://github.com/acme/factory/issues/0", REPO)).toBeNull();
    expect(taskNumberOfHref("https://github.com/acme/factory/issues/007", REPO)).toBeNull();
    expect(taskNumberOfHref("https://github.com/acme/factory/issues/1234567890", REPO)).toBeNull();
  });

  it("九位數認得", () => {
    expect(taskNumberOfHref("#/task/123456789", REPO)).toBe(123456789);
  });

  it("repo 是空字串：只認 #/…，完整網址不認", () => {
    expect(taskNumberOfHref("#/task/5", "")).toBe(5);
    expect(taskNumberOfHref("#/m/task/5", "")).toBe(5);
    expect(taskNumberOfHref("https://github.com/acme/factory/issues/5", "")).toBeNull();
    expect(taskNumberOfHref("https://github.com//issues/5", "")).toBeNull();
  });

  it("其他連結回 null", () => {
    expect(taskNumberOfHref("#/done", REPO)).toBeNull();
    expect(taskNumberOfHref("#/tasks/5", REPO)).toBeNull();
    expect(taskNumberOfHref("https://example.com", REPO)).toBeNull();
    expect(taskNumberOfHref("", REPO)).toBeNull();
  });

  it("repo 裡的特殊字元不當正規式", () => {
    expect(taskNumberOfHref("https://github.com/acme/factory/issues/7", "acme/fa.tory")).toBeNull();
  });
});
