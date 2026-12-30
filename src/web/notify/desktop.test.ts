import { afterEach, describe, expect, it, vi } from "vitest";
import type { PendingGate } from "../../shared/gate-notify.ts";
import { desktopState, sendDesktop } from "./desktop.ts";

const g = (number: number, gate: PendingGate["gate"], title = `標題${number}`, auto = false): PendingGate => ({
  number,
  title,
  gate,
  key: `${number}:${gate}`,
  handling: auto ? "auto" : "owner",
});

interface Made {
  title: string;
  options: Record<string, unknown>;
  onclick?: () => void;
}
const made: Made[] = [];

function stub(permission: string, throws = false): void {
  made.length = 0;
  class FakeNotification {
    static permission = permission;
    onclick?: () => void;
    constructor(title: string, options: Record<string, unknown>) {
      if (throws) throw new Error("boom");
      made.push({ title, options, onclick: undefined });
      const rec = made[made.length - 1]!;
      Object.defineProperty(this, "onclick", {
        set: (fn: () => void) => {
          rec.onclick = fn;
        },
      });
    }
  }
  vi.stubGlobal("Notification", FakeNotification);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("desktopState", () => {
  it("沒有 Notification 是 unsupported", () => {
    vi.stubGlobal("Notification", undefined);
    expect(desktopState()).toBe("unsupported");
  });
  it.each(["granted", "default", "denied"])("讀 %s", (p) => {
    stub(p);
    expect(desktopState()).toBe(p);
  });
});

describe("sendDesktop", () => {
  it.each(["default", "denied"])("權限是 %s 時不呼叫 Notification", (p) => {
    stub(p);
    sendDesktop([g(1, "驗證關卡")]);
    expect(made).toHaveLength(0);
  });

  it("unsupported 時不丟錯", () => {
    vi.stubGlobal("Notification", undefined);
    expect(() => sendDesktop([g(1, "驗證關卡")])).not.toThrow();
  });

  it("空批不送", () => {
    stub("granted");
    sendDesktop([]);
    expect(made).toHaveLength(0);
  });

  it("建構丟錯時不往外丟", () => {
    stub("granted", true);
    expect(() => sendDesktop([g(1, "驗證關卡")])).not.toThrow();
  });

  it("一筆：標題、內文、tag、選項", () => {
    stub("granted");
    sendDesktop([g(109, "驗證關卡", "某個標題")]);
    expect(made).toHaveLength(1);
    expect(made[0]!.title).toBe("#109 到了驗證關卡");
    expect(made[0]!.options).toEqual({ body: "某個標題", tag: "gate-109:驗證關卡", silent: true });
  });

  it("外迴圈任務：通知標題寫「到了外迴圈」", () => {
    stub("granted");
    sendDesktop([g(9960, "外迴圈")]);
    expect(made[0]!.title).toBe("#9960 到了外迴圈");
  });

  it("多筆只送一則，內文最多三行", () => {
    stub("granted");
    sendDesktop([g(1, "規格關卡"), g(2, "審查關卡"), g(3, "待補充"), g(4, "待裁決")]);
    expect(made).toHaveLength(1);
    expect(made[0]!.title).toBe("4 筆任務在等你");
    expect(made[0]!.options.body).toBe("#1 規格關卡\n#2 審查關卡\n#3 待補充");
    expect(made[0]!.options.tag).toBe("gate-batch");
    expect(made[0]!.options.silent).toBe(true);
  });

  it("一筆代處理：標題加（代處理），tag 不變；要介入的不加", () => {
    stub("granted");
    sendDesktop([g(109, "驗證關卡", "某個標題", true)]);
    expect(made[0]!.title).toBe("#109 到了驗證關卡（自動決定）");
    expect(made[0]!.options.tag).toBe("gate-109:驗證關卡");
    expect(made[0]!.options.body).toBe("某個標題");
    sendDesktop([g(110, "驗證關卡")]);
    expect(made[1]!.title).not.toContain("自動決定");
  });

  it("多筆：只有代處理那幾筆加（代處理），標題與 tag 不變", () => {
    stub("granted");
    sendDesktop([g(1, "規格關卡", "a", true), g(2, "審查關卡"), g(3, "驗證關卡", "c", true)]);
    expect(made[0]!.title).toBe("3 筆任務在等你");
    expect(made[0]!.options.body).toBe("#1 規格關卡（自動決定）\n#2 審查關卡\n#3 驗證關卡（自動決定）");
    expect(made[0]!.options.tag).toBe("gate-batch");
  });

  it("選項只有 body、tag、silent：沒有圖示、requireInteraction、網址", () => {
    stub("granted");
    sendDesktop([g(1, "規格關卡")]);
    expect(Object.keys(made[0]!.options).sort()).toEqual(["body", "silent", "tag"]);
  });

  it("內容只有編號、標題與關卡名", () => {
    stub("granted");
    sendDesktop([g(7, "待裁決", "只有這個")]);
    const text = `${made[0]!.title}${made[0]!.options.body}`;
    expect(text).toBe("#7 到了待裁決只有這個");
  });

  it("點擊：一筆時導到那一筆任務", () => {
    stub("granted");
    const focus = vi.fn();
    vi.stubGlobal("window", { focus, location: { hash: "" } });
    sendDesktop([g(42, "驗證關卡")]);
    made[0]!.onclick!();
    expect(focus).toHaveBeenCalled();
    expect(window.location.hash).toBe("#/task/42");
  });

  it("點擊：多筆時只 focus，不導頁", () => {
    stub("granted");
    const focus = vi.fn();
    vi.stubGlobal("window", { focus, location: { hash: "" } });
    sendDesktop([g(1, "規格關卡"), g(2, "審查關卡")]);
    made[0]!.onclick!();
    expect(focus).toHaveBeenCalled();
    expect(window.location.hash).toBe("");
  });
});
