// 展示版主導覽沒有「外迴圈」那一格。specs/outer-loop-nav 需求 1.5。
import { MantineProvider } from "@mantine/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { MainNav } from "./NavBar.tsx";

vi.mock("../showcase/flag.ts", () => ({ SHOWCASE: true }));

describe("展示版主導覽", () => {
  it("只有四格：產線、已完成、更新日誌、用量", () => {
    const m = renderToStaticMarkup(
      <MantineProvider>
        <MainNav current="home" />
      </MantineProvider>,
    );
    expect([...m.matchAll(/<span class="nav-label">([^<]*)<\/span>/g)].map((x) => x[1])).toEqual(["產線", "已完成", "更新日誌", "用量"]);
    expect(m).not.toContain("#/outer-loop");
  });
});
