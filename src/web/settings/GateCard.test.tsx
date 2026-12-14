// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { EventResult } from "../../shared/model.ts";
import { cleanupTestRoots } from "../testRoots.ts";
import { GateCard } from "./GateCard.tsx";
import { all, button, click, mount, settings, stubMatchMedia, task, text } from "./gateTestKit.tsx";

beforeAll(stubMatchMedia);
afterEach(() => {
  expect(cleanupTestRoots()).toBe(0);
  document.body.innerHTML = "";
});

const NAMES = ["工程師", "autopilot", "照預設"];
const pressable = (): string[] => NAMES.filter((n) => button(n) !== undefined);

describe("GateCard", () => {
  it("來源三種各有文字", async () => {
    await mount(<GateCard task={task(1, { gate_labels: ["fac-gate-autopilot"] })} settings={settings()} />);
    expect(text()).toContain("這一筆另外設的");
    document.body.innerHTML = "";
    await mount(<GateCard task={task(2)} parent={task(1, { gate_labels: ["fac-gate-autopilot"] })} settings={settings()} />);
    expect(text()).toContain("沿用主任務");
    expect(text()).toContain("#1");
    document.body.innerHTML = "";
    await mount(<GateCard task={task(3)} settings={settings()} />);
    expect(text()).toContain("整座工廠的預設");
  });

  it("列出實際生效的五格", async () => {
    await mount(<GateCard task={task(1, { gate_labels: ["fac-gate-autopilot"] })} settings={settings()} />);
    const t = text();
    for (const id of ["requirements", "design", "tasks", "review", "verify"]) expect(t).toContain(`格-${id}`);
    expect(t).toContain("自動決定");
  });

  it("三種值各寫對的字", async () => {
    const s = settings();
    const cells = { requirements: "auto", design: "stop", tasks: "unreadable" } as unknown as typeof s.cells;
    await mount(<GateCard task={task(1)} settings={{ ...s, cells }} />);
    expect(document.querySelector('[data-gate="requirements"]')!.textContent).toContain("：自動決定");
    expect(document.querySelector('[data-gate="design"]')!.textContent).toContain("：人決定");
    expect(document.querySelector('[data-gate="tasks"]')!.textContent).toContain("：讀不懂");
  });

  it("stop-if-ui 顯示「有畫面才停」而不是讀不懂", async () => {
    const s = settings();
    const cells = { requirements: "stop-if-ui", design: "stop" } as unknown as typeof s.cells;
    await mount(<GateCard task={task(1)} settings={{ ...s, cells }} />);
    expect(document.querySelector('[data-gate="requirements"]')!.textContent).toContain("：有畫面才停");
  });

  it("子任務沿用時沒有可按的鈕", async () => {
    await mount(<GateCard task={task(2)} parent={task(1, { gate_labels: ["fac-gate-autopilot"] })} settings={settings()} />);
    expect(pressable()).toEqual([]);
  });

  it("已關的任務沒有可按的鈕", async () => {
    await mount(<GateCard task={task(3, { state: "closed" })} settings={settings()} />);
    expect(pressable()).toEqual([]);
  });

  it("選比現在嚴的模式直接送，只送這一筆", async () => {
    const send = vi.fn(async (): Promise<EventResult> => ({ ok: true }));
    const onDone = vi.fn();
    await mount(
      <GateCard
        task={task(5, { gate_labels: ["fac-gate-autopilot"] })}
        settings={settings()}
        send={send}
        onDone={onDone}
      />,
    );
    await click(button("工程師"));
    expect(document.querySelector('[role="alertdialog"]')).toBeNull();
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith("/api/tasks/5/gate", { seen: ["fac-gate-autopilot"], add: "fac-gate-engineer" });
    expect(onDone).toHaveBeenCalled();
  });

  it("照預設送 add 是 null", async () => {
    const send = vi.fn(async (): Promise<EventResult> => ({ ok: true }));
    await mount(<GateCard task={task(5, { gate_labels: ["fac-gate-autopilot"] })} settings={settings()} send={send} onDone={() => {}} />);
    await click(button("照預設"));
    expect(send).toHaveBeenCalledWith("/api/tasks/5/gate", { seen: ["fac-gate-autopilot"], add: null });
  });

  it("選比現在鬆的模式先跳提醒，按我了解才送", async () => {
    const send = vi.fn(async (): Promise<EventResult> => ({ ok: true }));
    await mount(<GateCard task={task(5)} settings={settings()} send={send} onDone={() => {}} />);
    await click(button("autopilot"));
    expect(send).not.toHaveBeenCalled();
    expect(document.querySelector('[role="alertdialog"]')).not.toBeNull();
    await click(button("取消"));
    expect(send).not.toHaveBeenCalled();
    await click(button("autopilot"));
    await click(button("我了解"));
    expect(send).toHaveBeenCalledWith("/api/tasks/5/gate", { seen: [], add: "fac-gate-autopilot" });
  });

  it("預設是鬆的，照預設比現在嚴時不跳提醒；現在是嚴的、預設是鬆的，照預設要跳", async () => {
    const send = vi.fn(async (): Promise<EventResult> => ({ ok: true }));
    await mount(
      <GateCard
        task={task(5, { gate_labels: ["fac-gate-engineer"] })}
        settings={settings({ cells: all("auto") })}
        send={send}
        onDone={() => {}}
      />,
    );
    await click(button("照預設"));
    expect(document.querySelector('[role="alertdialog"]')).not.toBeNull();
    expect(send).not.toHaveBeenCalled();
  });

  it("失敗顯示原因，不顯示成功，也不重讀頁面", async () => {
    const send = vi.fn(async (): Promise<EventResult> => ({ ok: false, error: "GitHub 說不行" }));
    const onDone = vi.fn();
    await mount(<GateCard task={task(5, { gate_labels: ["fac-gate-autopilot"] })} settings={settings()} send={send} onDone={onDone} />);
    await click(button("工程師"));
    expect(text()).toContain("GitHub 說不行");
    expect(text()).not.toContain("已換成");
    expect(onDone).not.toHaveBeenCalled();
  });

  it("帶兩個模式標籤時寫出來", async () => {
    await mount(<GateCard task={task(5, { gate_labels: ["fac-gate-engineer", "fac-gate-autopilot"] })} settings={settings()} />);
    expect(text()).toContain("帶了兩個模式標籤");
  });

  it("設定讀不到時不給改", async () => {
    await mount(<GateCard task={task(5)} settings={settings({ status: "unreadable", error: "壞了" })} />);
    expect(pressable()).toEqual([]);
    expect(text()).not.toContain("整座工廠的預設");
  });

  it("沒有設定時（還在讀）不畫鈕", async () => {
    await mount(<GateCard task={task(5)} settings={null} />);
    expect(pressable()).toEqual([]);
  });
});
