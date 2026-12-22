import { describe, expect, it } from "vitest";
import { theme } from "./theme.ts";

describe("主題", () => {
  it("按鈕滑上去是手指游標（不能按的 Mantine 自己維持禁止符號）", () => {
    expect(theme.cursorType).toBe("pointer");
  });
});
