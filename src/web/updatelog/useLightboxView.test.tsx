// @vitest-environment jsdom
// 版面判定。見 specs/lightbox-phone-landscape/design.md 6.1。
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { fakeViewport } from "../testViewport.ts";
import { type LightboxView, useLightboxView } from "./useLightboxView.ts";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => {
  cleanupTestRoots();
  document.body.innerHTML = "";
});

function probe(): () => LightboxView {
  let seen: LightboxView = "desk";
  function Probe(): null {
    seen = useLightboxView();
    return null;
  }
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createTestRoot(host);
  act(() => root.render(<Probe />));
  return () => seen;
}

const at = (width: number, height: number, coarse = true): LightboxView => {
  fakeViewport({ width, height, coarse });
  return probe()();
};

const focusField = (): void => {
  const field = document.createElement("textarea");
  document.body.append(field);
  field.focus();
};

describe("useLightboxView", () => {
  it("觸控、寬大於高、高 500 以下是 landscape", () => {
    expect(at(844, 390)).toBe("landscape");
    expect(at(568, 320)).toBe("landscape");
    expect(at(900, 500)).toBe("landscape");
  });

  it("寬 640 以下是 upright", () => {
    expect(at(390, 844)).toBe("upright");
    expect(at(640, 900)).toBe("upright");
    expect(at(390, 844, false)).toBe("upright");
  });

  it("其他是 desk：電腦視窗、平板、沒有觸控的矮視窗", () => {
    expect(at(1280, 800, false)).toBe("desk");
    expect(at(1024, 768)).toBe("desk");
    expect(at(844, 390, false)).toBe("desk");
    expect(at(900, 501)).toBe("desk");
  });

  it("轉向就重判", () => {
    const view = fakeViewport({ width: 390, height: 844, coarse: true });
    const seen = probe();
    act(() => view.resize(844, 390));
    expect(seen()).toBe("landscape");
    act(() => view.resize(390, 844));
    expect(seen()).toBe("upright");
  });

  it("游標在輸入框裡而只有高度變：那是鍵盤，不重判", () => {
    const view = fakeViewport({ width: 390, height: 844, coarse: true });
    const seen = probe();
    focusField();
    act(() => view.resize(390, 350));
    expect(seen()).toBe("upright");
  });

  it("游標在輸入框裡但寬度變了：照樣重判", () => {
    const view = fakeViewport({ width: 390, height: 844, coarse: true });
    const seen = probe();
    focusField();
    act(() => view.resize(844, 390));
    expect(seen()).toBe("landscape");
  });

  it("寬度小於 2 是整頁截圖，不重判", () => {
    const view = fakeViewport({ width: 844, height: 390, coarse: true });
    const seen = probe();
    act(() => view.resize(1, 390));
    expect(seen()).toBe("landscape");
  });
});
