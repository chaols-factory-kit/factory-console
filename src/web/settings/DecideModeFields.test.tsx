// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { GateCell } from "../../shared/model.ts";
import { cleanupTestRoots } from "../testRoots.ts";
import { DecideModeFields, type DecideModeFieldsProps } from "./DecideModeFields.tsx";
import { all, click, GATE_NAMES, IDS, mount, PRESETS, stubMatchMedia } from "./gateTestKit.tsx";

beforeAll(() => {
  stubMatchMedia();
  globalThis.ResizeObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
});
afterEach(() => {
  expect(cleanupTestRoots()).toBe(0);
  document.body.innerHTML = "";
});

const GATES = IDS.map((id, i) => ({ id, name: GATE_NAMES[i]! }));

async function render(over: Partial<DecideModeFieldsProps> = {}) {
  const onChange = vi.fn<(next: Record<string, GateCell>) => void>();
  await mount(<DecideModeFields gates={GATES} presets={PRESETS} value={all("stop")} onChange={onChange} {...over} />);
  return { onChange };
}
const q = (sel: string): HTMLElement => document.querySelector<HTMLElement>(sel)!;
const gate = (id: string): HTMLElement => q(`[data-gate="${id}"]`);
const after = (a: Element, b: Element): boolean => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

describe("DecideModeFields", () => {
  it("給 head：畫在標題下面、模式上面", async () => {
    await render({ head: <p data-testid="source">來源</p> });
    const head = q('[data-testid="source"]');
    expect(after(q(".settings-title"), head)).toBe(true);
    expect(after(head, q(".settings-presets"))).toBe(true);
  });

  it("row 給 note 而且 control: true：note 與開關都畫，note 在前", async () => {
    await render({ row: (id) => (id === "review" || id === "design" ? { note: <b className="n">正在等你</b>, control: true } : undefined) });
    for (const id of ["review", "design"]) {
      const note = gate(id).querySelector(".n")!;
      const sw = gate(id).querySelector('[role="switch"]')!;
      expect(note.textContent).toBe("正在等你");
      expect(after(note, sw)).toBe(true);
    }
    expect(gate("verify").querySelector(".n")).toBeNull();
    expect(gate("verify").querySelector('[role="switch"]')).not.toBeNull();
  });

  it("control: false 的列只畫 note：開關與三段式都不畫，其他列照舊", async () => {
    await render({ row: (id) => (id === "requirements" || id === "verify" ? { note: "已經過了", control: false } : undefined) });
    for (const id of ["requirements", "verify"]) {
      expect(gate(id).textContent).toContain("已經過了");
      expect(gate(id).querySelector("input")).toBeNull();
      expect(gate(id).querySelector('[role="switch"]')).toBeNull();
    }
    for (const id of ["design", "tasks", "review"]) expect(gate(id).querySelector('[role="switch"]')).not.toBeNull();
    // 站名與圖示照畫。
    expect(q('section[aria-label="驗證"] .settings-station-title svg')).not.toBeNull();
  });

  it("onChange 拿到整份五格：按模式、翻開關、三段式", async () => {
    const { onChange } = await render();
    await click(q('.settings-presets input[value="autopilot"]'));
    expect(onChange).toHaveBeenLastCalledWith(all("auto"));
    await click(gate("review").querySelector('input[type="checkbox"]')!);
    expect(onChange).toHaveBeenLastCalledWith({ ...all("stop"), review: "auto" });
    await click(gate("requirements").querySelector('input[value="stop-if-ui"]')!);
    expect(onChange).toHaveBeenLastCalledWith({ ...all("stop"), requirements: "stop-if-ui" });
  });

  it("組合不是任何一個模式就寫「自訂」", async () => {
    await render({ value: { ...all("stop"), review: "auto" } });
    expect(q(".settings-custom").textContent).toBe("自訂");
  });

  it("disabled：模式與每一格都按不動，onChange 不叫", async () => {
    const { onChange } = await render({ disabled: true });
    const inputs = [...document.querySelectorAll<HTMLInputElement>("input")];
    expect(inputs.length).toBeGreaterThan(0);
    expect(inputs.every((i) => i.disabled)).toBe(true);
    for (const i of inputs) await act(async () => i.click());
    expect(onChange).not.toHaveBeenCalled();
  });
});
