// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { EventResult, GateSettings } from "../../shared/model.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { Providers } from "../Providers.tsx";
import { GATE_NAMES } from "./gateTestKit.tsx";
import { SettingsContent } from "./SettingsContent.tsx";

beforeAll(() => {
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  // Mantine 的 SegmentedControl 會用到。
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

const IDS = ["requirements", "design", "tasks", "review", "verify"];
const all = (v: "stop" | "auto"): Record<string, "stop" | "auto"> => Object.fromEntries(IDS.map((i) => [i, v]));
const PRESETS = [
  { id: "engineer", name: "工程師", label: "fac-gate-engineer", gates: all("stop") },
  { id: "autopilot", name: "autopilot", label: "fac-gate-autopilot", gates: all("auto") },
];

function settings(over: Partial<GateSettings> = {}): GateSettings {
  return {
    status: "ok",
    gates: IDS.map((id) => ({ id, name: `格-${id}` })),
    presets: PRESETS,
    cells: all("stop"),
    preset: "engineer",
    parallel: 3,
    legacy: null,
    factory_sha: "sha1",
    always_stop: ["外迴圈"],
    reviewed_label: "fac-gate-reviewed",
    saveable: true,
    ...over,
  };
}

async function render(s: GateSettings, save: (b: unknown) => Promise<EventResult> = async () => ({ ok: true } as EventResult), load = async () => s) {
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(
      <Providers>
        <SettingsContent load={load} save={save} />
      </Providers>,
    );
  });
}
const q = (sel: string): HTMLElement => document.querySelector<HTMLElement>(sel)!;
const text = (): string => document.body.textContent ?? "";
const findBtn = (name: string): HTMLButtonElement | undefined =>
  [...document.querySelectorAll("button")].find((b) => b.textContent === name);
const saveBtn = (): HTMLButtonElement => findBtn("儲存")!;
const click = (el: Element): Promise<void> => act(async () => (el as HTMLElement).click());
const presetInput = (id: string): HTMLInputElement => q(`.settings-presets input[value="${id}"]`) as HTMLInputElement;
const preset = (id: string): HTMLInputElement => presetInput(id);
// 開關：自動決定 = 打開。click 一下就翻面。
const sw = (id: string): HTMLInputElement => q(`[data-gate="${id}"] input[type="checkbox"]`) as HTMLInputElement;
const cell = (id: string, label: "停" | "自動"): HTMLInputElement => {
  const el = sw(id);
  // 要的狀態跟現在一樣就什麼都不做：回傳的元素 click 之後不翻面。
  return (el.checked === (label === "自動") ? ({ click: () => {} } as unknown as HTMLInputElement) : el);
};
const isStop = (id: string): boolean => !sw(id).checked;
// 站列的開關（審查、驗證一列；規格站列）。
const stationSw = (station: string): HTMLInputElement =>
  q(`section[aria-label="${station}"] .settings-station-row input[type="checkbox"]`) as HTMLInputElement;
const SPEC_IDS = ["requirements", "design", "tasks"];
const named = (): GateSettings["gates"] => IDS.map((id, i) => ({ id, name: GATE_NAMES[i]! }));
async function typeParallel(v: string): Promise<void> {
  const input = q('input[aria-label="最大工人數量"]') as HTMLInputElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, v);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("SettingsContent", () => {
  it("選模式只填格，不送出", async () => {
    const save = vi.fn();
    await render(settings(), save);
    await click(preset("autopilot"));
    expect(isStop("review")).toBe(false);
    expect(save).not.toHaveBeenCalled();
  });

  it("改一格後重新判斷：變自訂（不是按鈕），改回又等於模式、自訂消失", async () => {
    await render(settings());
    expect(text()).not.toContain("自訂");
    await click(cell("review", "自動"));
    expect(preset("engineer").checked).toBe(false);
    expect(preset("autopilot").checked).toBe(false);
    const badge = [...document.querySelectorAll("*")].find((e) => e.children.length === 0 && e.textContent === "自訂")!;
    expect(badge).toBeDefined();
    expect(badge.closest("button")).toBeNull();
    expect(badge.closest("input,label")).toBeNull();
    await click(cell("review", "停"));
    expect(preset("engineer").checked).toBe(true);
    expect(text()).not.toContain("自訂");
  });

  it("模式一條四選一：名字下一行「N 關人決定」；沒有停的寫「全自動」", async () => {
    await render(settings());
    const bar = q(".settings-presets");
    expect(bar.querySelectorAll('input[type="radio"]')).toHaveLength(PRESETS.length);
    expect(bar.textContent).toContain(`${IDS.length} 關人決定`);
    expect(bar.textContent).toContain("全自動");
    expect(bar.textContent).not.toMatch(/停 /);
    expect(bar.textContent).not.toContain("不停");
  });

  it("parallel 為 null：「沒有設定」只在數字框裡，只出現一次", async () => {
    await render(settings({ parallel: null }));
    const input = q('input[aria-label="最大工人數量"]') as HTMLInputElement;
    expect(input.value).toBe("");
    expect(input.getAttribute("placeholder")).toBe("沒有設定");
    expect(text()).not.toContain("沒有設定");
    expect(document.body.innerHTML.split("沒有設定")).toHaveLength(2);
  });

  it("數字框：1 到 32", async () => {
    await render(settings());
    const input = q('input[aria-label="最大工人數量"]') as HTMLInputElement;
    const press = async (dir: "up" | "down"): Promise<void> => {
      await act(async () => {
        input.dispatchEvent(new KeyboardEvent("keydown", { key: dir === "up" ? "ArrowUp" : "ArrowDown", bubbles: true }));
        // Mantine 按上下鍵之後用 setTimeout(0) 移游標。等它跑完，不然收尾時偶爾還剩一個計時器。
        await new Promise((r) => setTimeout(r, 0));
      });
    };
    await typeParallel("5");
    await press("up");
    expect(input.value).toBe("6");
    await typeParallel("32");
    await press("up");
    expect(input.value).toBe("32");
    await typeParallel("1");
    await press("down");
    expect(input.value).toBe("1");
  });

  it("拿掉的字不在頁面上；標題是「決定模式」，有副標與說明，沒有暫停區", async () => {
    await render(settings({ legacy: { when: ["fac-kind-copy"] } }));
    for (const gone of ["現在用的是舊的", "不論怎麼設", "下一次排任務起生效", "工廠", "暫停", "外迴圈"]) {
      expect(text()).not.toContain(gone);
    }
    expect(q(".settings-title").textContent).toBe("決定模式");
    expect(text()).toContain("開啟=自動決定");
    expect(text()).toContain("任務貼了模式的標籤，會蓋過這裡的設定");
  });

  it("五格按站分組：站名順序跟 gates 一致、站名旁有圖示；審查、驗證一列沒有格名；開關旁沒有停或自動", async () => {
    await render(settings({ gates: named() }));
    const stations = [...document.querySelectorAll(".settings-station-title")];
    const expected: string[] = [];
    for (const n of GATE_NAMES) {
      const s = n.split("：")[0]!;
      if (expected[expected.length - 1] !== s) expected.push(s);
    }
    expect(stations.map((s) => s.textContent)).toEqual(expected);
    for (const s of stations) expect(s.querySelector("svg")).not.toBeNull();
    for (const id of IDS) expect(sw(id)).not.toBeNull();
    expect(text()).not.toContain("看風險說明");
    expect(text()).not.toContain("看證據後合併");
    for (const station of ["審查", "驗證"]) {
      const row = q(`section[aria-label="${station}"]`);
      expect(row.textContent).toBe(station);
      expect(row.querySelector("input")!.getAttribute("aria-label")).toBe(station);
    }
    for (const s of document.querySelectorAll(".settings-station")) expect(s.textContent).not.toMatch(/停|自動/);
    expect(document.querySelectorAll(".settings-switch-text")).toHaveLength(0);
  });

  it("規格一列加三個縮排的子關卡；審查、驗證沒有子關卡", async () => {
    await render(settings({ gates: named() }));
    const spec = q('section[aria-label="規格"]');
    expect(spec.querySelectorAll(".settings-subgate")).toHaveLength(3);
    expect(spec.textContent).toContain("需求與畫面");
    expect(spec.textContent).toContain("技術設計");
    expect(spec.textContent).toContain("拆任務");
    expect(q('section[aria-label="審查"]').querySelectorAll(".settings-subgate")).toHaveLength(0);
    expect(q('section[aria-label="驗證"]').querySelectorAll(".settings-subgate")).toHaveLength(0);
  });

  it("開關：auto 打開、stop 關掉；切換存成 auto／stop", async () => {
    const save = vi.fn(async () => ({ ok: true }) as EventResult);
    await render(settings({ cells: { ...all("stop"), review: "auto" } }), save);
    expect(sw("review").checked).toBe(true);
    expect(sw("verify").checked).toBe(false);
    await click(sw("verify"));
    await click(sw("review"));
    await click(saveBtn());
    await click(findBtn("我了解")!);
    expect(save).toHaveBeenCalledWith({ cells: { ...all("stop"), verify: "auto" }, parallel: 3, sha: "sha1" });
  });

  it("規格開關：三格全 auto 打開、全 stop 關掉、其餘混合", async () => {
    await render(settings({ gates: named(), cells: all("auto") }));
    expect(stationSw("規格").checked).toBe(true);
    expect(stationSw("規格").getAttribute("aria-checked")).toBeNull();
    await click(sw("design"));
    expect(stationSw("規格").getAttribute("aria-checked")).toBe("mixed");
    await click(sw("requirements"));
    await click(sw("tasks"));
    expect(stationSw("規格").checked).toBe(false);
    expect(stationSw("規格").getAttribute("aria-checked")).toBeNull();
  });

  it("規格開關：混合切成三格全 auto；全 auto 切成三格全 stop", async () => {
    await render(settings({ gates: named(), cells: { ...all("stop"), design: "auto" } }));
    expect(stationSw("規格").getAttribute("aria-checked")).toBe("mixed");
    await click(stationSw("規格"));
    for (const id of SPEC_IDS) expect(isStop(id)).toBe(false);
    await click(stationSw("規格"));
    for (const id of SPEC_IDS) expect(isStop(id)).toBe(true);
  });

  it("規格有一格讀不懂：規格列寫讀不懂、沒有開關，子關卡各自照舊", async () => {
    await render(settings({ gates: named(), cells: { ...all("stop"), design: "unreadable" }, saveable: false }));
    const row = q('section[aria-label="規格"] .settings-station-row');
    expect(row.textContent).toContain("讀不懂");
    expect(row.querySelector("input")).toBeNull();
    expect(q('[data-gate="design"]').textContent).toContain("讀不懂");
    expect(q('[data-gate="requirements"] input[type="checkbox"]')).not.toBeNull();
  });

  it("gates 為空：只有標題與模式排", async () => {
    await render(settings({ gates: [], cells: {}, presets: PRESETS.map((p) => ({ ...p, gates: {} })) }));
    expect(q(".settings-title").textContent).toBe("決定模式");
    expect(q(".settings-presets")).not.toBeNull();
    expect(document.querySelectorAll(".settings-station")).toHaveLength(0);
  });

  it("沒有冒號的格名：不分組標題，整個名字當格名", async () => {
    await render(settings());
    expect(document.querySelectorAll(".settings-station-title")).toHaveLength(0);
    expect(q('[data-gate="review"]').textContent).toContain("格-review");
  });

  it("剛打開沒有儲存列；改一格後有「還原」與「儲存」，還原回原值並收起；列在中間之後", async () => {
    await render(settings());
    expect(findBtn("儲存")).toBeUndefined();
    expect(findBtn("還原")).toBeUndefined();
    await click(cell("review", "自動"));
    await typeParallel("5");
    expect(findBtn("儲存")).toBeDefined();
    expect(findBtn("還原")).toBeDefined();
    const content = q(".settings-content");
    expect(content.contains(findBtn("儲存")!)).toBe(true);
    await click(findBtn("還原")!);
    expect(isStop("review")).toBe(true);
    expect((q('input[aria-label="最大工人數量"]') as HTMLInputElement).value).toBe("3");
    expect(findBtn("儲存")).toBeUndefined();
  });

  it("儲存列畫進外框給的位置（portal），在中間之後", async () => {
    const slot = document.createElement("div");
    const host = document.createElement("div");
    document.body.append(host, slot);
    await act(async () => {
      createTestRoot(host).render(
        <Providers>
          <SettingsContent load={async () => settings()} save={async () => ({ ok: true }) as EventResult} saveSlot={slot} />
        </Providers>,
      );
    });
    expect(slot.childElementCount).toBe(0);
    await click(cell("review", "自動"));
    expect(slot.textContent).toContain("儲存");
    expect(host.textContent).not.toContain("儲存");
    expect(host.compareDocumentPosition(slot) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("送出中有狀態字", async () => {
    let release: (r: EventResult) => void = () => {};
    const save = () => new Promise<EventResult>((res) => (release = res));
    await render(settings(), save);
    await typeParallel("4");
    await click(saveBtn());
    expect(text()).toContain("送出中");
    await act(async () => release({ ok: true }));
  });

  it("沒有改動時沒有儲存列", async () => {
    await render(settings());
    expect(findBtn("儲存")).toBeUndefined();
  });

  it("讀失敗寫原因，不開放儲存", async () => {
    await render(settings({ status: "unreadable", error: "gates.json 讀不到" }));
    expect(text()).toContain("gates.json 讀不到");
    expect([...document.querySelectorAll("button")].some((b) => b.textContent === "儲存")).toBe(false);
  });

  it("讀不懂的格顯示讀不懂、沒有開關，不開放儲存", async () => {
    await render(settings({ cells: { ...all("stop"), review: "unreadable" }, preset: "unreadable", saveable: false }));
    expect(q('[data-gate="review"]').textContent).toContain("讀不懂");
    expect(q('[data-gate="review"]').querySelector('input[type="checkbox"]')).toBeNull();
    expect(q('[data-gate="design"]').querySelector('input[type="checkbox"]')).not.toBeNull();
    await click(cell("design", "自動"));
    expect(saveBtn().disabled).toBe(true);
  });

  it("工人數量非法時欄位旁有原因且灰掉", async () => {
    await render(settings());
    await typeParallel("33");
    expect(text()).toContain("要在 1 到 32 之間");
    expect(saveBtn().disabled).toBe(true);
    await typeParallel("2.5");
    expect(text()).toContain("要是 1 到 32 的整數");
    expect(saveBtn().disabled).toBe(true);
  });

  it("改嚴直接送出，不跳提醒；成功只寫「已儲存」", async () => {
    const save = vi.fn(async () => ({ ok: true }) as EventResult);
    await render(settings({ cells: all("auto"), preset: "autopilot" }), save);
    await click(cell("review", "停"));
    await click(saveBtn());
    expect(document.querySelector('[role="alertdialog"]')).toBeNull();
    expect(save).toHaveBeenCalledWith({ cells: { ...all("auto"), review: "stop" }, parallel: 3, sha: "sha1" });
    expect(q(".settings-save").textContent).toContain("已儲存");
    expect(text()).not.toContain("生效");
  });

  it("改鬆先跳提醒；取消不送，我了解才送", async () => {
    const save = vi.fn(async () => ({ ok: true }) as EventResult);
    await render(settings(), save);
    await click(cell("verify", "自動"));
    await click(saveBtn());
    expect(q('[role="alertdialog"]').textContent).toContain("格-verify");
    await click([...document.querySelectorAll("button")].find((b) => b.textContent === "取消")!);
    expect(save).not.toHaveBeenCalled();
    await click(saveBtn());
    await click([...document.querySelectorAll("button")].find((b) => b.textContent === "我了解")!);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("失敗顯示原文，不顯示成功", async () => {
    await render(settings(), async () => ({ ok: false, error: "沒有憑證，按鈕不會送出" }));
    await typeParallel("4");
    await click(saveBtn());
    expect(text()).toContain("儲存失敗：沒有憑證，按鈕不會送出");
    expect(text()).not.toContain("已儲存");
  });

  it("「別人先改了」時重讀並顯示最新的", async () => {
    const load = vi.fn().mockResolvedValueOnce(settings()).mockResolvedValue(settings({ parallel: 9, factory_sha: "sha2" }));
    await render(settings(), async () => ({ ok: false, error: "別人先改了 factory.json，請重新整理後再存" }), load);
    await typeParallel("4");
    await click(saveBtn());
    expect(load).toHaveBeenCalledTimes(2);
    expect((q('input[aria-label="最大工人數量"]') as HTMLInputElement).value).toBe("9");
    expect(text()).toContain("別人先改了");
  });

  describe("讀取中占位", () => {
    const pendingLoad = (): Promise<GateSettings> => new Promise(() => {});
    const skels = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>(".skel")];

    it("load 未回來：1 列工人數、4 塊模式、3 組 3／1／1，沒有舊文字，所有 .skel 都 aria-hidden", async () => {
      await render(settings(), undefined, pendingLoad);
      const root = q(".settings-content");
      expect(root.getAttribute("role")).toBe("status");
      expect(root.getAttribute("aria-label")).toBe("讀取中");
      expect(text()).not.toContain("讀取設定中");
      expect(root.querySelectorAll(".settings-parallel-row")).toHaveLength(1);
      expect(root.querySelectorAll(".settings-parallel-row .skel")).toHaveLength(2);
      expect(root.querySelectorAll(".settings-presets .skel")).toHaveLength(4);
      const groups = [...root.querySelectorAll(".settings-station")];
      expect(groups).toHaveLength(3);
      const rows = groups.map((g) => g.querySelectorAll("[data-skel-row]").length);
      expect(rows).toEqual([3, 1, 1]);
      expect(skels().length).toBeGreaterThan(0);
      expect(skels().every((s) => s.getAttribute("aria-hidden") === "true")).toBe(true);
      expect(document.querySelector(".settings-save")).toBeNull();
    });

    it("load 失敗：沒有 .skel，畫失敗訊息", async () => {
      await render(settings(), undefined, async () => {
        throw new Error("boom");
      });
      expect(skels()).toHaveLength(0);
      expect(text()).toContain("設定讀不到：boom");
    });

    it("status 不是 ok：沒有 .skel", async () => {
      await render(settings({ status: "unreadable", error: "壞了" }));
      expect(skels()).toHaveLength(0);
      expect(text()).toContain("設定讀不到");
    });

    it("load 回來後 .skel 為 0 並出現內容", async () => {
      await render(settings());
      expect(skels()).toHaveLength(0);
      expect(q('input[aria-label="最大工人數量"]')).not.toBeNull();
    });
  });
});
