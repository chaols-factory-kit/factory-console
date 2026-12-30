import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(import.meta.dirname, "..", "..");
const contract = JSON.parse(readFileSync(join(ROOT, ".factory", "contract.json"), "utf8")) as {
  preview: { up_command: string; ready_selector: string | null; scenarios: { name: string; how: string; from: string }[] };
  allowance: { kind: string; value: string; why: string }[];
  allowance_why: string;
  design?: { system?: string };
};

describe(".factory/contract.json：讀完了的訊號", () => {
  it("ready_selector 是 main[data-ready=\"true\"]（ready-marker）", () => {
    expect(contract.preview.ready_selector).toBe('main[data-ready="true"]');
  });
});

describe(".factory/contract.json：讀取畫面", () => {
  it("up_command 在 seed 模式不帶讀取延遲，build 之後、start 之前起展示版", () => {
    const steps = contract.preview.up_command.split(" && ");
    expect(steps).toContain("node scripts/showcase/start.mjs");
    expect(steps.indexOf("node scripts/showcase/start.mjs")).toBeGreaterThan(steps.indexOf("npm run build"));
    expect(contract.preview.up_command).not.toContain("CONSOLE_SEED_DELAY_MS");
    expect(contract.preview.up_command.endsWith("CONSOLE_SOURCE=seed npm start")).toBe(true);
  });

  it("up_command 先建一般版，再用樣本快照建展示版並放進 dist/showcase，最後才起 server", () => {
    const steps = contract.preview.up_command.split(" && ");
    const at = (s: string) => steps.findIndex((x) => x.startsWith(s));
    // 派工放好現成的依賴、鎖定檔也對得上，才跳過安裝；其他情況照舊裝（腳手架 #353）。
    expect(steps[0]).toBe("(sha256sum -c --status .factory/tmp/deps.sha256 || npm ci)");
    expect(at("npm run build")).toBe(1);
    expect(at("npm run showcase:seed")).toBeGreaterThan(at("npm run build"));
    expect(at("npm run build:showcase")).toBeGreaterThan(at("npm run showcase:seed"));
    expect(at("cp -r .factory/tmp/showcase-seed/. dist/showcase/")).toBeGreaterThan(at("npm run build:showcase"));
    expect(at("CONSOLE_SOURCE=seed")).toBe(steps.length - 1);
  });

  it("有一條展示版的情境，網址在 preview.address 底下的 /showcase/，來自 showcase-snapshot", () => {
    const s = contract.preview.scenarios.find((x) => x.name === "展示版");
    expect(s?.from).toBe("specs/showcase-snapshot/");
    expect(s?.how).toContain("http://127.0.0.1:4870/showcase/");
  });

  it("展示版：address 與 ready_check 不動，有一條 4871 的情境", () => {
    const p = contract.preview as unknown as { address: string };
    expect(p.address).toBe("http://127.0.0.1:4870");
    const s = contract.preview.scenarios.filter((x) => x.from === "specs/showcase-preview/");
    expect(s).toHaveLength(1);
    expect(s[0].how).toContain("http://127.0.0.1:4871/");
  });

  it("allowance 有 .loading-screen，而且每一項都有理由", () => {
    expect(contract.allowance).toContainEqual({
      kind: "selector",
      value: ".loading-screen",
      why: "讀取畫面的秒數與百分比每次都不同",
    });
    // 第四項 .age-badge 是 pipeline-standing 3.4 加的，第五項 .bell-time 是 bell-skipped 3.3 加的。
    // 第六項 .bell-foot-loading 是 bell-notifications 4.1 加的（清單底端「讀取中」）。
    // 第七項 .box-count 是 blocked-by-who 3.2 加的（產線圖框標題的筆數）。
    // 第八項 .of-parent 是 subtask-of-parent 2.2 加的（子任務編號旁的 of #N）。
    // 第九項 .mc-age 是 showcase-drawer-stable 2.1 加的（產線卡片上的等待時間）。
    // 第十、十一項 .saved-run-time、.saved-log-time 是 finished-run-log 3.1 加的（存下來的輪與 log 的時間）。
    // 第十二到十四項 .run-started、.run-span、.run-live-call 是 task-run-record 1.3 加的（執行紀錄的開始時間、右欄跑多久、正在跑的動作列）。
    // 第十五項是 subtask-title-parent 1.1 加的，task-head-stepper 1.1 把選擇器換成 .crumb-parent（任務頁頂端標題列的主任務段）。
    // 第十六項是 outer-loop-entry 2.2 加的（頁首跑動中的外迴圈 icon）。
    expect(contract.allowance).toHaveLength(16);
    const mcAge = contract.allowance.find((a) => a.value === ".mc-age");
    expect(mcAge?.kind).toBe("selector");
    expect(mcAge?.why).not.toBe("");
    // 不遮編號與標題
    for (const a of contract.allowance) {
      expect(a.value).not.toContain(".mc-no");
      expect(a.value).not.toContain("data-title");
    }
    expect(contract.allowance.map((a) => a.value)).toContain(".bell-time");
    expect(contract.allowance.map((a) => a.value)).toContain(".bell-foot-loading");
    expect(contract.allowance.map((a) => a.value)).toContain(".box-count");
    expect(contract.allowance.map((a) => a.value)).toContain(".of-parent");
    for (const a of contract.allowance) expect(a.why).not.toBe("");
    expect(contract.allowance_why).toContain("十六項");
    expect(contract.allowance.map((a) => a.value)).toContain(".crumb-parent");
  });

  it("preview.scenarios：舊的「鈴鐺：紀錄有幾筆」沒了，換成 bell-notifications 的三列", () => {
    const names = contract.preview.scenarios.map((s) => s.name);
    expect(names).not.toContain("鈴鐺：紀錄有幾筆");
    for (const n of ["鈴鐺：沒有通知", "鈴鐺：超過三頁", "鈴鐺：讀取失敗"]) expect(names).toContain(n);
    const bell = contract.preview.scenarios.filter((s) => s.name.startsWith("鈴鐺："));
    expect(bell).toHaveLength(3);
    for (const s of bell) expect(s.from).toBe("specs/bell-notifications/");
    expect(bell.map((s) => s.how).join("\n")).toMatch(/seed-notify=empty[\s\S]*seed-notify=many[\s\S]*seed-notify=fail/);
  });
});

describe(".factory/contract.json：usage-updating-ready 的三列情境", () => {
  it("三列 from 是本規格，how 各含自己的網址參數，address 沒動", () => {
    const rows = contract.preview.scenarios.filter((s) => s.from === "specs/usage-updating-ready/");
    expect(rows).toHaveLength(3);
    const how = (p: string) => rows.filter((r) => r.how.includes(p));
    expect(how("seed-where=slow")).toHaveLength(1);
    expect(how("seed-timeline=slow")).toHaveLength(1);
    expect(how("seed-update-log=refreshing")).toHaveLength(1);
    expect((contract.preview as unknown as { address: string }).address).toBe("http://127.0.0.1:4870");
  });
});

describe(".factory/contract.json：task-middle-column 的三列情境", () => {
  const rows = contract.preview.scenarios.filter((s) => s.from === "specs/task-middle-column/");
  it("分辨那一列寫的類型字樣與畫面一樣（文案的顯示名是「文字」）", () => {
    const row = rows.find((r) => r.how.includes("#/task/9110"));
    expect(row?.how).toContain("「文字」");
    expect(row?.how).not.toContain("「文案」");
  });
  it("目錄那一列點「需求」那一步，而且只寫現在有的電腦版", () => {
    const row = rows.find((r) => r.how.includes("#/task/9112"));
    expect(row?.how).toContain("「需求」");
    expect(row?.how).not.toContain("「規格」那一步");
    expect(row?.how).not.toContain("電腦與手機都要看");
  });
});

describe(".factory/contract.json：設計規範路徑", () => {
  it("design.system 指向 docs/design-system.md，而且那個檔案存在", () => {
    expect(contract.design?.system).toBe("docs/design-system.md");
    expect(existsSync(join(ROOT, contract.design?.system ?? "__missing__"))).toBe(true);
  });
});
