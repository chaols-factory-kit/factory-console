import { afterEach, describe, expect, it } from "vitest";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pickPorts } from "./ports.mjs";

const dirs = [];
function tmp() {
  const d = mkdtempSync(join(tmpdir(), "ports-"));
  dirs.push(d);
  return d;
}
afterEach(() => {
  while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true });
});

const free = async () => true;

function otherConfig(base, id, cfg) {
  mkdirSync(join(base, `factory-console-${id}`), { recursive: true });
  writeFileSync(join(base, `factory-console-${id}`, "console.config.json"), JSON.stringify(cfg));
}

describe("pickPorts", () => {
  it("全空時 4880/4881", async () => {
    expect(await pickPorts({ base: tmp(), probe: free })).toEqual({ port: 4880, annotate_port: 4881 });
  });
  it("4880 被 probe 擋掉時 4882/4883", async () => {
    const probe = async (p) => p !== 4880;
    expect(await pickPorts({ base: tmp(), probe })).toEqual({ port: 4882, annotate_port: 4883 });
  });
  it("別份設定占著的略過（port 與 annotate_port 都算）", async () => {
    const base = tmp();
    otherConfig(base, "a-111111", { port: 4880, annotate_port: 4881 });
    otherConfig(base, "b-222222", { port: 4890, annotate_port: 4883 });
    expect(await pickPorts({ base, probe: free })).toEqual({ port: 4884, annotate_port: 4885 });
  });
  it("別份設定壞掉不擋安裝", async () => {
    const base = tmp();
    mkdirSync(join(base, "factory-console-x-000000"), { recursive: true });
    writeFileSync(join(base, "factory-console-x-000000", "console.config.json"), "{壞");
    expect(await pickPorts({ base, probe: free })).toEqual({ port: 4880, annotate_port: 4881 });
  });
  it("資料基底不存在也行", async () => {
    expect(await pickPorts({ base: join(tmp(), "沒有"), probe: free })).toEqual({ port: 4880, annotate_port: 4881 });
  });
  it("指定的撞了別份設定就失敗，不替換", async () => {
    const base = tmp();
    otherConfig(base, "a-111111", { port: 5000, annotate_port: 5001 });
    await expect(pickPorts({ base, probe: free, want: { port: 5000, annotate_port: 5100 } })).rejects.toThrow(/5000/);
  });
  it("指定的撞了自己控制台的預設 4870、4879 就失敗", async () => {
    await expect(pickPorts({ base: tmp(), probe: free, want: { port: 4870, annotate_port: 5100 } })).rejects.toThrow(/4870/);
    await expect(pickPorts({ base: tmp(), probe: free, want: { port: 5100, annotate_port: 4879 } })).rejects.toThrow(/4879/);
  });
  it("指定的 probe 失敗就失敗", async () => {
    const probe = async (p) => p !== 5100;
    await expect(pickPorts({ base: tmp(), probe, want: { port: 5100, annotate_port: 5101 } })).rejects.toThrow(/5100/);
  });
  it("指定的兩個相等就失敗", async () => {
    await expect(pickPorts({ base: tmp(), probe: free, want: { port: 5100, annotate_port: 5100 } })).rejects.toThrow();
  });
  it("指定的沒問題就原樣用", async () => {
    expect(await pickPorts({ base: tmp(), probe: free, want: { port: 5100, annotate_port: 5200 } })).toEqual({
      port: 5100,
      annotate_port: 5200,
    });
  });
  it("只指定一個：另一個自己挑，而且兩個不相等", async () => {
    const r = await pickPorts({ base: tmp(), probe: free, want: { port: 4880 } });
    expect(r.port).toBe(4880);
    expect(r.annotate_port).not.toBe(4880);
  });
  it("到 65000 都找不到就失敗", async () => {
    await expect(pickPorts({ base: tmp(), probe: async () => false })).rejects.toThrow(/65000/);
  });
  it("兩個埠永遠不相等", async () => {
    const r = await pickPorts({ base: tmp(), probe: free });
    expect(r.port).not.toBe(r.annotate_port);
  });
});
