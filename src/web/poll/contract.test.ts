import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const contract = JSON.parse(readFileSync(join(ROOT, ".factory/contract.json"), "utf8")) as {
  preview: { scenarios: { name: string; how: string; from: string }[] };
  allowance: { kind: string; value: string; why: string }[];
  allowance_why: string;
};
const code = ["src/shared/poll.ts", "src/web/poll/usePoll.ts"].map((f) => readFileSync(join(ROOT, f), "utf8")).join("\n");

const mine = contract.preview.scenarios.filter((s) => s.from === "specs/pipeline-standing/");

describe("合約宣告登記了重讀與時鐘的預覽情境", () => {
  it("scenarios 多三條，from 是 specs/pipeline-standing/", () => {
    expect(mine).toHaveLength(3);
    for (const s of mine) {
      expect(s.name.length).toBeGreaterThan(0);
      expect(s.how.length).toBeGreaterThan(0);
    }
  });

  it("每一條 how 裡的網址參數名稱都在 poll.ts 或 usePoll.ts 找得到", () => {
    for (const s of mine) {
      const names = [...s.how.matchAll(/[?&]([a-z-]+)=/g)].map((m) => m[1]!);
      expect(names.length, s.name).toBeGreaterThan(0);
      for (const n of names) expect(code, `${s.name} 的 ${n}`).toContain(`"${n}"`);
    }
  });

  it("用到三個預覽參數", () => {
    const all = mine.map((s) => s.how).join("\n");
    for (const n of ["seed-poll-ms", "seed-poll-script", "seed-speed"]) expect(all).toContain(n);
  });

  it("容許清單有 .age-badge，說明「等了多久每秒會變」", () => {
    const a = contract.allowance.find((x) => x.value === ".age-badge");
    expect(a?.kind).toBe("selector");
    expect(a?.why).toContain("等了多久每秒會變");
  });

  it("容許清單有 .mc-age，說明產線卡片的等待時間", () => {
    const a = contract.allowance.find((x) => x.value === ".mc-age");
    expect(a?.kind).toBe("selector");
    expect(a?.why).toContain("N分");
    expect(contract.allowance_why).toContain("產線卡片");
  });

  it("allowance_why 不再寫「畫面其他地方只顯示絕對時間」，而且提到 .age-badge 那一項", () => {
    expect(contract.allowance_why).not.toContain("畫面其他地方只顯示絕對時間");
    expect(contract.allowance_why).toContain("等了多久");
  });
});
