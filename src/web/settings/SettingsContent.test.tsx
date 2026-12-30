// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { EventResult, GateSettings } from "../../shared/model.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { WithFeed } from "../feedback/WithFeed.tsx";
import { Providers } from "../Providers.tsx";
import { GATE_NAMES } from "./gateTestKit.tsx";
import { SettingsContent } from "./SettingsContent.tsx";

// 展示版案例只開這一個旗標；其他案例照本機版。
const flag = vi.hoisted(() => ({ on: false }));
vi.mock("../showcase/flag.ts", () => ({
  get SHOWCASE() {
    return flag.on;
  },
}));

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
    task_default: all("stop"),
    gate_label: "fac-gate-{gate}-{value}",
    preset: "engineer",
    parallel: 3,
    helpers: [],
    legacy: null,
    factory_sha: "sha1",
    always_stop: ["外迴圈"],
    reviewed_label: "fac-gate-reviewed",
    rerun_label: "fac-gate-rerun",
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
        <WithFeed>
          <SettingsContent load={load} save={save} />
        </WithFeed>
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
const saveBtnIn = (name: "parallel" | "gates"): HTMLButtonElement =>
  [...q(`.settings-zone-${name}`).querySelectorAll("button")].find((b) => b.textContent === "儲存")!;
const after = (a: Element, b: Element): boolean => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
const named = ():GateSettings["gates"] => IDS.map((id, i) => ({ id, name: GATE_NAMES[i]! }));
async function typeParallel(v: string): Promise<void> {
  const input = q('input[aria-label="工人數"]') as HTMLInputElement;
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

  it("模式一條四選一：名字下一行「n 關自動」；全 auto 寫「全自動」，全 stop 寫「全親自」", async () => {
    const mid = { ...all("stop"), review: "auto" as const, verify: "auto" as const };
    await render(settings({ presets: [...PRESETS, { id: "mid", name: "中間", label: "fac-gate-pm", gates: mid }] }));
    const bar = q(".settings-presets");
    expect(bar.querySelectorAll('input[type="radio"]')).toHaveLength(PRESETS.length + 1);
    const smalls = [...bar.querySelectorAll("small")].map((s) => s.textContent);
    expect(smalls).toEqual(["全親自", "全自動", "2 關自動"]);
    expect(bar.textContent).not.toContain("關人決定");
  });

  it("parallel 為 null：輸入框空白，沒有「沒有設定」", async () => {
    await render(settings({ parallel: null }));
    const input = q('input[aria-label="工人數"]') as HTMLInputElement;
    expect(input.value).toBe("");
    expect(input.getAttribute("placeholder")).toBeNull();
    expect(document.body.innerHTML).not.toContain("沒有設定");
    expect(text()).not.toContain("請填工人數");
  });

  it("工人數清成空白：寫原因「請填工人數，2 到 33 的整數」，不開放儲存", async () => {
    await render(settings());
    await typeParallel("");
    expect(text()).toContain("請填工人數，2 到 33 的整數");
    expect(saveBtn().disabled).toBe(true);
    await typeParallel("1");
    expect(text()).toContain("要在 2 到 33 之間");
    expect(saveBtn().disabled).toBe(true);
  });

  it("數字框寫總數：原值 4 寫 5；改成 4 儲存送 3；重讀原值 3 寫 4", async () => {
    const save = vi.fn(async (_b: unknown) => ({ ok: true }) as EventResult);
    const load = vi
      .fn()
      .mockResolvedValueOnce(settings({ parallel: 4 }))
      .mockResolvedValue(settings({ parallel: 3, factory_sha: "sha2" }));
    await render(settings(), save, load);
    const input = q('input[aria-label="工人數"]') as HTMLInputElement;
    expect(input.value).toBe("5");
    await typeParallel("4");
    await click(saveBtn());
    expect(save).toHaveBeenCalledWith({ parallel: 3, sha: "sha1" });
    expect(input.value).toBe("4");
    expect(findBtn("還原")).toBeUndefined();
  });

  it.each([
    ["2", 1],
    ["33", 32],
  ])("填 %s 可以存，送 %i", async (typed, sent) => {
    const save = vi.fn(async (_b: unknown) => ({ ok: true }) as EventResult);
    await render(settings({ parallel: 4 }), save);
    await typeParallel(typed);
    expect(document.querySelector('[role="alert"]')).toBeNull();
    await click(saveBtn());
    expect(save).toHaveBeenCalledWith({ parallel: sent, sha: "sha1" });
  });

  it("沒有輔機：圖示在「工人數」右邊、不在 label 裡；說明跟著數字框，不合格寫已存的總數", async () => {
    await render(settings({ parallel: 4 }));
    const icon = q('button[aria-label="主機工人數的說明"]');
    const label = q('label[for="settings-parallel-input"]');
    expect(icon.closest("label")).toBeNull();
    expect(label.textContent).toBe("工人數");
    expect(label.nextElementSibling).toBe(icon);
    const tip = async (): Promise<string> => {
      await click(icon);
      await act(async () => new Promise((r) => setTimeout(r, 200)));
      return q('[role="tooltip"]').textContent ?? "";
    };
    expect(await tip()).toContain("5 個裡固定留 1 個");
    await typeParallel("4");
    expect(await tip()).toContain("4 個裡固定留 1 個給分辨、上線、監控，其他 3 個");
    await typeParallel("34");
    expect(await tip()).toContain("5 個裡固定留 1 個");
  });

  it("沒有原值：數字框空著，說明不寫數字", async () => {
    await render(settings({ parallel: null }));
    await click(q('button[aria-label="主機工人數的說明"]'));
    await act(async () => new Promise((r) => setTimeout(r, 200)));
    expect(q('[role="tooltip"]').textContent).toBe("固定留 1 個給分辨、上線、監控，其他給規格、實作、審查、驗證。");
  });

  it("數字框：2 到 33", async () => {
    await render(settings());
    const input = q('input[aria-label="工人數"]') as HTMLInputElement;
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
    await typeParallel("33");
    await press("up");
    expect(input.value).toBe("33");
    await typeParallel("2");
    await press("down");
    expect(input.value).toBe("2");
  });

  it("拿掉的字不在頁面上；標題是「決定模式」，沒有副標與說明，沒有暫停區", async () => {
    await render(settings({ legacy: { when: ["fac-kind-copy"] } }));
    for (const gone of ["現在用的是舊的", "不論怎麼設", "下一次排任務起生效", "工廠", "暫停", "外迴圈", "開啟=自動決定", "任務貼了模式的標籤", "沒有設定"]) {
      expect(text()).not.toContain(gone);
    }
    expect(q(".settings-title").textContent).toBe("決定模式");
  });

  it("決定模式標題旁有問號，標題文字仍是「決定模式」；問號在標題外面、在「自訂」標記之前", async () => {
    await render(settings({ cells: { ...all("stop"), review: "auto" } }));
    const help = q('button[aria-label="說明：決定模式"]');
    expect(help).not.toBeNull();
    expect(q(".settings-title").textContent).toBe("決定模式");
    expect(q(".settings-title").contains(help)).toBe(false);
    expect(after(q(".settings-title"), help)).toBe(true);
    expect(after(help, q(".settings-custom"))).toBe(true);
    expect(document.querySelectorAll('button[aria-label="說明：工人數"]')).toHaveLength(0);
  });

  it("讀取中占位沒有問號；設定讀不到時沒有問號", async () => {
    await render(settings(), undefined, () => new Promise<GateSettings>(() => {}));
    expect(document.querySelector(".help-button")).toBeNull();
    document.body.innerHTML = "";
    await render(settings({ status: "unreadable", error: "壞了" }));
    expect(document.querySelector(".help-button")).toBeNull();
    document.body.innerHTML = "";
    await render(settings(), undefined, async () => {
      throw new Error("boom");
    });
    expect(document.querySelector(".help-button")).toBeNull();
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
    for (const id of IDS.filter((i) => i !== "requirements")) expect(sw(id)).not.toBeNull();
    expect(text()).not.toContain("看程式檢查結果");
    expect(text()).not.toContain("看證據後合併");
    for (const station of ["審查", "驗證"]) {
      const row = q(`section[aria-label="${station}"]`);
      expect(row.querySelector(".settings-station-title")!.textContent).toBe(station);
      expect(row.querySelector("input")!.getAttribute("aria-label")).toBe(station);
    }
    // 需求那一格的三段式字裡有「停」，是設計要的；開關那幾格不該有。
    for (const s of document.querySelectorAll(".settings-station-row .settings-switch, .settings-subgate:not([data-gate=requirements]) .settings-switch")) expect(s.textContent).not.toContain("停");
    expect(document.querySelectorAll(".settings-switch-text")).toHaveLength(0);
  });

  it("規格那一列沒有開關，它底下三個子關卡各一個；審查、驗證各一個", async () => {
    await render(settings({ gates: named() }));
    const spec = q('section[aria-label="規格"]');
    expect(spec.querySelector(".settings-station-row [role=switch]")).toBeNull();
    expect(spec.querySelector(".settings-station-row input")).toBeNull();
    // 需求那一格是三段式，所以規格底下只剩兩個開關。
    expect(spec.querySelectorAll(".settings-subgate [role=switch]")).toHaveLength(2);
    for (const station of ["審查", "驗證"]) expect(q(`section[aria-label="${station}"]`).querySelectorAll("[role=switch]")).toHaveLength(1);
    expect(document.querySelectorAll("[role=switch]")).toHaveLength(4);
    expect(document.querySelector('[aria-checked="mixed"],[data-mixed]')).toBeNull();
  });

  it("開關標字：stop 標「親自」、auto 標「自動」；開關在固定右欄", async () => {
    await render(settings({ cells: { ...all("stop"), review: "auto" } }));
    const label = (id: string): string => q(`[data-gate="${id}"] .settings-switch`).textContent ?? "";
    expect(label("review")).toContain("自動");
    expect(label("review")).not.toContain("親自");
    expect(label("verify")).toContain("親自");
    expect(label("verify")).not.toContain("自動");
    for (const id of IDS.filter((i) => i !== "requirements")) expect(q(`[data-gate="${id}"] .settings-switch`).closest(".settings-switch-col")).not.toBeNull();
  });

  it("樣式：.settings-switch 寬 52 高 24；右側欄固定寬度", () => {
    const css = readFileSync(resolve(__dirname, "../styles.css"), "utf8");
    const rule = (sel: string): string => css.match(new RegExp(`(?:^|\\n)${sel.replace(/\./g, "\\.")}\\s*\\{([^}]*)\\}`))?.[1] ?? "";
    expect(rule(".settings-switch")).toMatch(/width:\s*52px/);
    expect(rule(".settings-switch")).toMatch(/height:\s*24px/);
    expect(rule(".settings-switch-col")).toMatch(/width:\s*52px/);
    expect(css).not.toContain("settings-popover-foot");
    // Mantine 把 --switch-label-font-size 寫在 root 的 inline style，class 蓋不過；要設在 track 上。
    expect(rule(".settings-switch-track")).toMatch(/--switch-label-font-size:\s*0\.75rem/);
    // List.Item 的 wrapper 預設是直排 inline-flex，開關會掉到格名下一行；要橫排撐滿。
    expect(rule(".settings-gates .mantine-List-itemWrapper")).toMatch(/display:\s*flex/);
    expect(rule(".settings-gates .mantine-List-itemWrapper")).toMatch(/flex-direction:\s*row/);
    expect(rule(".settings-gates .mantine-List-itemLabel")).toMatch(/justify-content:\s*space-between/);
    expect(rule(".settings-parallel-input")).toMatch(/padding-right:\s*32px/);
  });

  it("開關沒有中間的小圓點", async () => {
    await render(settings({ gates: named() }));
    expect(document.querySelectorAll("[data-with-thumb-indicator]")).toHaveLength(0);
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
    expect(save).toHaveBeenCalledWith({ cells: { ...all("stop"), verify: "auto" }, sha: "sha1" });
  });

  it("規格有一格讀不懂：只有那一格寫讀不懂、不畫開關，其他格照舊", async () => {
    await render(settings({ gates: named(), cells: { ...all("stop"), design: "unreadable" }, saveable: false }));
    const row = q('section[aria-label="規格"] .settings-station-row');
    expect(row.querySelector("input")).toBeNull();
    expect(q('[data-gate="design"]').textContent).toContain("讀不懂");
    expect(q('[data-gate="design"] .settings-switch-col').textContent).toBe("讀不懂");
    expect(q('[data-gate="design"] input')).toBeNull();
    expect(q('[data-gate="requirements"] input[type="radio"]')).not.toBeNull();
  });

  describe("需求那一格三段式", () => {
    const req = (v: string): HTMLInputElement => q(`[data-gate="requirements"] input[value="${v}"]`) as HTMLInputElement;

    it("需求三個選項、其他四格是開關；四個值的說明字", async () => {
      await render(settings());
      expect(document.querySelectorAll('[data-gate="requirements"] input[type="radio"]')).toHaveLength(3);
      expect(q('[data-gate="requirements"]').textContent).toContain("有沒有畫面都停");
      for (const id of ["design", "tasks", "review", "verify"]) {
        expect(q(`[data-gate="${id}"] input[type="checkbox"]`)).not.toBeNull();
        expect(document.querySelector(`[data-gate="${id}"] input[type="radio"]`)).toBeNull();
      }
      await click(req("stop-if-ui"));
      expect(q('[data-gate="requirements"]').textContent).toContain("規格有畫面才停，沒有就自動");
      await click(req("auto"));
      expect(q('[data-gate="requirements"]').textContent).toContain("不停，派工替你過");
    });

    it("選有畫面才停存檔送 stop-if-ui，從人決定換過去會跳嚴重性視窗", async () => {
      const save = vi.fn(async () => ({ ok: true }) as EventResult);
      await render(settings(), save);
      await click(req("stop-if-ui"));
      await click(saveBtn());
      expect(findBtn("我了解")).toBeDefined();
      await click(findBtn("我了解")!);
      expect(save).toHaveBeenCalledWith({ cells: { ...all("stop"), requirements: "stop-if-ui" }, sha: "sha1" });
    });

    it("從有畫面才停換到人決定不跳視窗", async () => {
      const save = vi.fn(async () => ({ ok: true }) as EventResult);
      await render(settings({ cells: { ...all("stop"), requirements: "stop-if-ui" } }), save);
      await click(req("stop"));
      await click(saveBtn());
      expect(findBtn("我了解")).toBeUndefined();
      expect(save).toHaveBeenCalledWith({ cells: all("stop"), sha: "sha1" });
    });

    it("讀不懂照舊顯示讀不懂；展示版唯讀", async () => {
      await render(settings({ cells: { ...all("stop"), requirements: "unreadable" }, saveable: false }));
      expect(q('[data-gate="requirements"]').textContent).toContain("讀不懂");
      expect(document.querySelector('[data-gate="requirements"] input')).toBeNull();
      document.body.innerHTML = "";
      flag.on = true;
      try {
        await render(settings());
        expect(req("auto").disabled).toBe(true);
      } finally {
        flag.on = false;
      }
    });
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

  const zone = (name: "parallel" | "gates"): HTMLElement => q(`.settings-zone-${name}`);

  it("剛打開沒有還原與儲存；工人數改了才出現，在輸入框正下方；還原回原值並收起", async () => {
    await render(settings());
    expect(findBtn("儲存")).toBeUndefined();
    expect(findBtn("還原")).toBeUndefined();
    await typeParallel("5");
    expect(findBtn("儲存")).toBeDefined();
    expect(findBtn("還原")).toBeDefined();
    expect(zone("parallel").contains(findBtn("儲存")!)).toBe(true);
    expect(zone("gates").contains(findBtn("儲存")!)).toBe(false);
    expect(after(q('input[aria-label="工人數"]'), findBtn("儲存")!)).toBe(true);
    expect(after(findBtn("儲存")!, q(".settings-title"))).toBe(true);
    expect(q(".settings-zone-parallel .settings-save").previousElementSibling).toBe(q(".settings-parallel-row"));
    await click(findBtn("還原")!);
    expect((q('input[aria-label="工人數"]') as HTMLInputElement).value).toBe("4");
    expect(findBtn("儲存")).toBeUndefined();
  });

  it("決定模式改了才有存檔列：在區內底部，寫「決定模式有改動，還沒存」；還原回原值並收起", async () => {
    await render(settings());
    expect(text()).not.toContain("決定模式有改動，還沒存");
    await click(cell("review", "自動"));
    const g = zone("gates");
    expect(g.contains(findBtn("儲存")!)).toBe(true);
    expect(g.querySelector(".settings-save")!.textContent).toContain("決定模式有改動，還沒存");
    expect(g.lastElementChild).toBe(g.querySelector(".settings-save"));
    expect(zone("parallel").querySelector(".settings-save")).toBeNull();
    await click(findBtn("還原")!);
    expect(isStop("review")).toBe(true);
    expect(findBtn("儲存")).toBeUndefined();
  });

  it("外觀沒有還原與儲存：內容裡沒有外觀區", async () => {
    await render(settings());
    expect(q(".settings-content").textContent).not.toContain("外觀");
  });

  it("工人數的儲存只送 parallel 與 sha，不跳對話框，成功只換工人數草稿", async () => {
    const save = vi.fn(async (_b: unknown) => ({ ok: true }) as EventResult);
    const load = vi.fn().mockResolvedValueOnce(settings()).mockResolvedValue(settings({ parallel: 4, factory_sha: "sha2" }));
    await render(settings(), save, load);
    await typeParallel("5");
    await click(cell("verify", "自動"));
    await click(saveBtnIn("parallel"));
    expect(document.querySelector('[role="alertdialog"]')).toBeNull();
    expect(save).toHaveBeenCalledWith({ parallel: 4, sha: "sha1" });
    expect(Object.keys(save.mock.calls[0]![0] as object)).not.toContain("cells");
    expect((q('input[aria-label="工人數"]') as HTMLInputElement).value).toBe("5");
    expect(zone("parallel").querySelector(".settings-save-actions")).toBeNull();
    // 決定模式的草稿與存檔列還在。
    expect(isStop("verify")).toBe(false);
    expect(zone("gates").textContent).toContain("決定模式有改動，還沒存");
  });

  it("決定模式的儲存只送 cells 與 sha；存完另一區草稿與存檔列還在", async () => {
    const save = vi.fn(async (_b: unknown) => ({ ok: true }) as EventResult);
    const load = vi
      .fn()
      .mockResolvedValueOnce(settings())
      .mockResolvedValue(settings({ cells: { ...all("stop"), review: "auto" }, factory_sha: "sha2" }));
    await render(settings(), save, load);
    await typeParallel("7");
    await click(cell("review", "自動"));
    await click(saveBtnIn("gates"));
    await click(findBtn("我了解")!);
    expect(save).toHaveBeenCalledWith({ cells: { ...all("stop"), review: "auto" }, sha: "sha1" });
    expect(Object.keys(save.mock.calls[0]![0] as object)).not.toContain("parallel");
    expect((q('input[aria-label="工人數"]') as HTMLInputElement).value).toBe("7");
    expect(zone("parallel").contains(findBtn("儲存")!)).toBe(true);
    expect(zone("gates").querySelector(".settings-save-actions")).toBeNull();
    expect(zone("gates").textContent).toContain("已儲存");
  });

  it("一區在送時，另一區的儲存不開放", async () => {
    let release: (r: EventResult) => void = () => {};
    const save = () => new Promise<EventResult>((res) => (release = res));
    await render(settings(), save);
    await typeParallel("5");
    await click(cell("review", "自動"));
    await click(saveBtnIn("parallel"));
    expect(saveBtnIn("gates").disabled).toBe(true);
    await act(async () => release({ ok: true }));
  });

  it("「別人先改了」只換那一區：另一區草稿不動", async () => {
    const load = vi.fn().mockResolvedValueOnce(settings()).mockResolvedValue(settings({ parallel: 9, factory_sha: "sha2" }));
    await render(settings(), async () => ({ ok: false, error: "別人先改了 factory.json，請重新整理後再存" }), load);
    await click(cell("review", "自動"));
    await typeParallel("5");
    await click(saveBtnIn("parallel"));
    expect((q('input[aria-label="工人數"]') as HTMLInputElement).value).toBe("10");
    expect(isStop("review")).toBe(false);
    expect(zone("gates").textContent).toContain("決定模式有改動，還沒存");
  });

  it("送出中有狀態字", async () => {
    let release: (r: EventResult) => void = () => {};
    const save = () => new Promise<EventResult>((res) => (release = res));
    await render(settings(), save);
    await typeParallel("5");
    await click(saveBtn());
    expect(text()).toContain("已送出");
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
    await typeParallel("34");
    expect(text()).toContain("要在 2 到 33 之間");
    expect(saveBtn().disabled).toBe(true);
    await typeParallel("2.5");
    expect(text()).toContain("要是 2 到 33 的整數");
    expect(saveBtn().disabled).toBe(true);
  });

  it("改嚴直接送出，不跳提醒；成功只寫「已儲存」", async () => {
    const save = vi.fn(async () => ({ ok: true }) as EventResult);
    await render(settings({ cells: all("auto"), preset: "autopilot" }), save);
    await click(cell("review", "停"));
    await click(saveBtn());
    expect(document.querySelector('[role="alertdialog"]')).toBeNull();
    expect(save).toHaveBeenCalledWith({ cells: { ...all("auto"), review: "stop" }, sha: "sha1" });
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
    await typeParallel("5");
    await click(saveBtn());
    // 失敗在右上角的卡裡（測試用 WithFeed 攤開）
    expect(text()).toContain("送出失敗：沒有憑證，按鈕不會送出");
    expect(text()).not.toContain("已儲存");
  });

  it("「別人先改了」時重讀並顯示最新的", async () => {
    const load = vi.fn().mockResolvedValueOnce(settings()).mockResolvedValue(settings({ parallel: 9, factory_sha: "sha2" }));
    await render(settings(), async () => ({ ok: false, error: "別人先改了 factory.json，請重新整理後再存" }), load);
    await typeParallel("5");
    await click(saveBtn());
    expect(load).toHaveBeenCalledTimes(2);
    expect((q('input[aria-label="工人數"]') as HTMLInputElement).value).toBe("10");
    expect(text()).toContain("別人先改了");
  });

  describe("展示版：唯讀", () => {
    beforeEach(() => {
      flag.on = true;
    });
    afterEach(() => {
      flag.on = false;
    });

    it("畫出工人數、模式、各站開關，值等於快照；模式標選取", async () => {
      await render(settings({ gates: named(), cells: { ...all("stop"), review: "auto" }, parallel: 4 }));
      expect((q('input[aria-label="工人數"]') as HTMLInputElement).value).toBe("5");
      expect(document.querySelectorAll(".settings-presets input[type=radio]")).toHaveLength(PRESETS.length);
      expect(document.querySelectorAll("[role=switch]")).toHaveLength(4);
      expect(sw("review").checked).toBe(true);
      expect(sw("verify").checked).toBe(false);
    });

    it("模式對得上就標選取，對不到標自訂", async () => {
      await render(settings());
      expect(preset("engineer").checked).toBe(true);
      expect(text()).not.toContain("自訂");
      document.body.innerHTML = "";
      await render(settings({ cells: { ...all("stop"), review: "auto" } }));
      expect(preset("engineer").checked).toBe(false);
      expect(text()).toContain("自訂");
    });

    it("status 為 unreadable：畫出設定讀不到加固定原因字", async () => {
      await render(settings({ status: "unreadable", error: "設定讀不到" }));
      expect(text()).toContain("設定讀不到：設定讀不到");
    });

    it("工人數、模式、每個開關都 disabled；沒有儲存與還原", async () => {
      await render(settings());
      expect((q('input[aria-label="工人數"]') as HTMLInputElement).disabled).toBe(true);
      for (const r of document.querySelectorAll<HTMLInputElement>(".settings-presets input")) expect(r.disabled).toBe(true);
      for (const id of IDS.filter((i) => i !== "requirements")) expect(sw(id).disabled).toBe(true);
      for (const r of document.querySelectorAll<HTMLInputElement>('[data-gate="requirements"] input')) expect(r.disabled).toBe(true);
      expect(findBtn("儲存")).toBeUndefined();
      expect(findBtn("還原")).toBeUndefined();
    });

    it("嘗試操作後 save 沒被叫、沒有確認視窗、畫面不變", async () => {
      const save = vi.fn(async () => ({ ok: true }) as EventResult);
      await render(settings(), save);
      await click(sw("verify"));
      await click(preset("autopilot"));
      await typeParallel("9");
      expect(save).not.toHaveBeenCalled();
      expect(document.querySelector('[role="alertdialog"]')).toBeNull();
      expect(findBtn("儲存")).toBeUndefined();
      expect(sw("verify").checked).toBe(false);
    });

    it("推進計時器後 load 仍只呼叫一次", async () => {
      vi.useFakeTimers();
      try {
        const load = vi.fn(async () => settings());
        await render(settings(), undefined, load);
        await act(async () => {
          await vi.advanceTimersByTimeAsync(120_000);
        });
        expect(load).toHaveBeenCalledTimes(1);
      } finally {
        vi.useRealTimers();
      }
    });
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

    it("load 未回來：規格標題列沒有開關位置，子關卡、審查、驗證各有開關位置", async () => {
      await render(settings(), undefined, pendingLoad);
      const root = q(".settings-content");
      const groups = [...root.querySelectorAll(".settings-station")];
      // 多格的站：標題列只有站名，沒有開關位置。
      const head = groups[0]?.querySelector(".settings-station-row");
      expect(head?.querySelectorAll(".skel")).toHaveLength(1);
      // 每個子關卡、審查、驗證列：名字加開關兩塊。
      const rows = root.querySelectorAll("[data-skel-row]");
      expect(rows).toHaveLength(5);
      for (const r of rows) expect(r.querySelectorAll(".skel")).toHaveLength(2);
    });

    it("占位的開關在固定右欄裡，一列左字右開關，右緣跟真的開關同一條線", async () => {
      await render(settings(), undefined, () => new Promise<GateSettings>(() => {}));
      const rows = q(".settings-content").querySelectorAll("[data-skel-row]");
      for (const r of rows) {
        const col = r.querySelector(".settings-switch-col");
        expect(col).not.toBeNull();
        expect(col?.querySelectorAll(".skel")).toHaveLength(1);
        expect(r.lastElementChild).toBe(col);
      }
      const css = readFileSync(resolve(__dirname, "../styles.css"), "utf8");
      const m = css.match(/(?:^|\n)\.settings-subgate\s*\{([^}]*)\}/);
      expect(m?.[1]).toMatch(/display:\s*flex/);
      expect(m?.[1]).toMatch(/justify-content:\s*space-between/);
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
      expect(q('input[aria-label="工人數"]')).not.toBeNull();
    });
  });
});
