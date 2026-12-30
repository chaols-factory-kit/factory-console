import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Icon } from "./Icon.tsx";
import {
  ActionOuterStart,
  BoxIcon,
  CardBoxIcon,
  Done,
  Family,
  Help,
  type IconComponent,
  Info,
  OuterStationIcon,
  Refresh,
  Rerun,
  SeverityUnrated,
  TabSpecs,
} from "./index.ts";

// 圖案的名字：tabler 在 svg 上掛的 class。
const shapeOf = (of: IconComponent) => renderToStaticMarkup(<Icon of={of} />).match(/tabler-icon-[a-z0-9-]+/)?.[0];

describe("Icon", () => {
  it("沒有 label：裝飾用，aria-hidden，16 × 16", () => {
    const html = renderToStaticMarkup(<Icon of={Done} />);
    expect(html).toContain("<svg");
    expect(html).toContain("tabler-icon");
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('width="16"');
    expect(html).toContain('height="16"');
    expect(html).not.toContain("role=");
  });
  it("有 label：role=img 加 aria-label，沒有 aria-hidden", () => {
    const html = renderToStaticMarkup(<Icon of={Done} label="成功" />);
    expect(html).toContain('role="img"');
    expect(html).toContain('aria-label="成功"');
    expect(html).not.toContain("aria-hidden");
  });
  it("size 改變 width 與 height", () => {
    expect(renderToStaticMarkup(<Icon of={Done} size={20} />)).toContain('width="20"');
  });
  it("十五個框都有圖示", () => {
    expect(Object.keys(BoxIcon)).toHaveLength(15);
  });
  it("CardBoxIcon：每個框都有值，三個關卡用規格、審查、驗證的圖示，BoxIcon 仍是旗子", () => {
    expect(Object.keys(CardBoxIcon).sort()).toEqual(Object.keys(BoxIcon).sort());
    for (const k of Object.keys(BoxIcon) as (keyof typeof BoxIcon)[]) expect(CardBoxIcon[k]).toBeDefined();
    expect(CardBoxIcon.規格關卡).toBe(BoxIcon.規格);
    expect(CardBoxIcon.審查關卡).toBe(BoxIcon.審查);
    expect(CardBoxIcon.驗證關卡).toBe(BoxIcon.驗證);
    expect(CardBoxIcon.實作).toBe(BoxIcon.實作);
    const flag = renderToStaticMarkup(<Icon of={BoxIcon.規格關卡} />);
    expect(flag).toContain("tabler-icon-flag");
    expect(renderToStaticMarkup(<Icon of={BoxIcon.審查關卡} />)).toContain("tabler-icon-flag");
    expect(renderToStaticMarkup(<Icon of={BoxIcon.驗證關卡} />)).toContain("tabler-icon-flag");
  });
  // docs/design/icon-duplicates/README.md「換成什麼」。
  it.each([
    ["產線圖卡片右上角的家族", Family, "sitemap"],
    ["外迴圈那一框", BoxIcon.外迴圈, "infinity"],
    ["選單的啟動外迴圈", ActionOuterStart, "infinity"],
    ["外迴圈的找問題", OuterStationIcon.找問題, "binoculars"],
    ["待補充", BoxIcon.待補充, "message-question"],
    ["手機的更新日誌", TabSpecs, "news"],
    ["還沒分級", SeverityUnrated, "tag-off"],
  ])("換掉重複的：%s", (_name, of, shape) => {
    expect(shapeOf(of)).toBe(`tabler-icon-${shape}`);
  });
  // 同一份 README 的「不換」。
  it.each([
    ["分辨站", BoxIcon.分辨, "git-fork"],
    ["審查站", BoxIcon.審查, "search"],
    ["規格站", BoxIcon.規格, "file-text"],
    ["自動", Refresh, "refresh"],
    ["重新派工", Rerun, "refresh"],
    ["欄位說明", Info, "info-circle"],
    ["說明按鈕", Help, "help-circle"],
  ])("不換：%s", (_name, of, shape) => {
    expect(shapeOf(of)).toBe(`tabler-icon-${shape}`);
  });
});
