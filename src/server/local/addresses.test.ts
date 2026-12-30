import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createAddressReader, systemAddressDeps, type AddressDeps } from "./addresses.ts";

// 位址來源的判法（specs/machine-address design 第 6 節 B1）。位址、帳號、機器名稱都是編的。

const dirs: string[] = [];
afterEach(() => {
  vi.useRealTimers();
  while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
});

// 主機位址要私有網段才過得了判斷。
const MAIN = "192.168.50.10";
const HELPER = "192.0.2.21";

function configFile(ssh: string[]): string {
  const dir = mkdtempSync(join(tmpdir(), "addr-"));
  dirs.push(dir);
  const file = join(dir, "factory.json");
  const machines = ssh.map((s, i) => ({ name: `zz-host-${i}`, ssh: s, slots: 4 }));
  writeFileSync(file, JSON.stringify({ dispatch: { parallel: 4, machines } }));
  return file;
}

const nic = (address: string) => [{ address, family: "IPv4" as const, internal: false, netmask: "", mac: "", cidr: null }];

// sshOutput：ssh 目標 → ssh -G 印出來的字。沒列的目標當成指令失敗。
function fake(sshOutput: Record<string, string>, over: Partial<AddressDeps> = {}) {
  const deps = {
    configFile: configFile(["zz-ssh-alpha"]),
    interfaces: vi.fn(() => ({ eth0: nic(MAIN) })),
    isWsl: vi.fn(() => false),
    wslMode: vi.fn(async () => "mirrored\n"),
    sshConfig: vi.fn(async (target: string) => {
      const out = sshOutput[target];
      if (out === undefined) throw new Error("ssh 失敗");
      return out;
    }),
    lookup: vi.fn(async (_name: string): Promise<string> => {
      throw new Error("查不到");
    }),
  };
  // 型別照假的那一份，測試才看得到叫了幾次。
  return { ...deps, ...over } as typeof deps;
}

const G = (hostname: string, jump?: string): string =>
  `host x\nuser zz-account\nhostname ${hostname}\nport 22\n${jump === undefined ? "" : `proxyjump ${jump}\n`}`;

const read = (deps: AddressDeps) => createAddressReader(deps)();

describe("有 ProxyJump：寫最後一跳那一台的位址", () => {
  it.each([
    ["一段", "zz-hop"],
    ["帶帳號與埠", "zz-account@zz-hop:2222"],
    ["ssh:// 寫法", "ssh://zz-account@zz-hop:2222"],
    ["多段取最後一段", "zz-first,zz-account@zz-hop:22"],
  ])("%s", async (_what, jump) => {
    const deps = fake({ "zz-ssh-alpha": G("192.0.2.99", jump), "zz-hop": G(HELPER, "zz-deeper") });
    expect(await read(deps)).toEqual({ main: MAIN, h0: HELPER });
    // 只做這一層：最後一跳自己的 proxyjump 不再往下追。
    expect(deps.sshConfig.mock.calls.map((c) => c[0])).toEqual(["zz-ssh-alpha", "zz-hop"]);
  });

  it.each([
    ["主機名是空的", "zz-account@"],
    ["以 - 開頭", "zz-account@-oProxyCommand=x"],
  ])("%s 就是 null，不再跑 ssh", async (_what, jump) => {
    const deps = fake({ "zz-ssh-alpha": G("192.0.2.99", jump) });
    expect(await read(deps)).toEqual({ main: MAIN, h0: null });
    expect(deps.sshConfig).toHaveBeenCalledTimes(1);
  });
});

describe("沒有 ProxyJump：寫設定的位址", () => {
  it.each([
    ["沒有那一行", G(HELPER)],
    ["proxyjump none", G(HELPER, "none")],
  ])("%s", async (_what, out) => {
    const deps = fake({ "zz-ssh-alpha": out });
    expect(await read(deps)).toEqual({ main: MAIN, h0: HELPER });
    expect(deps.sshConfig).toHaveBeenCalledTimes(1);
    expect(deps.lookup).not.toHaveBeenCalled();
  });

  it("設定的是名稱就寫那個名稱查到的 IP", async () => {
    const deps = fake({ "zz-ssh-alpha": G("zz-box.example") }, { lookup: vi.fn(async () => HELPER) });
    expect(await read(deps)).toEqual({ main: MAIN, h0: HELPER });
    expect(deps.lookup).toHaveBeenCalledWith("zz-box.example");
  });

  it("多台照登記順序給 h0、h1，一台讀不到不影響另一台", async () => {
    const deps = fake({ "zz-ssh-beta": G("192.0.2.22") }, { configFile: configFile(["zz-ssh-alpha", "zz-ssh-beta"]) });
    expect(await read(deps)).toEqual({ main: MAIN, h0: null, h1: "192.0.2.22" });
  });
});

describe("本機位址與查不到：一律 null", () => {
  it.each([
    ["127.0.0.1", "127.0.0.1", "10.0.0.1"],
    ["0 開頭", "0.0.0.0", "10.0.0.1"],
    ["localhost", "localhost", "127.0.0.1"],
    ["名稱查到本機位址", "zz-box.example", "127.0.1.1"],
    ["IPv6", "2001:db8::1", "10.0.0.1"],
  ])("%s", async (_what, hostname, looked) => {
    const deps = fake({ "zz-ssh-alpha": G(hostname) }, { lookup: vi.fn(async () => looked) });
    expect(await read(deps)).toEqual({ main: MAIN, h0: null });
  });

  it("查詢失敗", async () => {
    expect(await read(fake({ "zz-ssh-alpha": G("zz-box.example") }))).toEqual({ main: MAIN, h0: null });
  });

  it("ssh -G 失敗", async () => {
    expect(await read(fake({}))).toEqual({ main: MAIN, h0: null });
  });

  it("輸出裡沒有 hostname", async () => {
    expect(await read(fake({ "zz-ssh-alpha": "user zz-account\n" }))).toEqual({ main: MAIN, h0: null });
  });

  it.each([
    ["ssh -G", { sshConfig: () => new Promise<string>(() => {}) }],
    ["名稱查詢", { sshConfig: async () => G("zz-box.example"), lookup: () => new Promise<string>(() => {}) }],
  ])("%s 超過 3 秒", async (_what, over) => {
    vi.useFakeTimers();
    const got = read(fake({}, over));
    await vi.advanceTimersByTimeAsync(3000);
    expect(await got).toEqual({ main: MAIN, h0: null });
  });
});

describe("主機在 WSL", () => {
  const wsl = (mode: () => Promise<string>, over: Partial<AddressDeps> = {}) =>
    fake({ "zz-ssh-alpha": G(HELPER) }, { isWsl: () => true, wslMode: mode, ...over });

  it.each([
    ["nat", async () => "nat\n"],
    ["問不到", async () => Promise.reject(new Error("沒有 wslinfo"))],
  ])("%s 是 null", async (_what, mode) => {
    expect(await read(wsl(mode))).toEqual({ main: null, h0: HELPER });
  });

  it.each(["mirrored", "bridged"])("%s 寫位址", async (mode) => {
    expect(await read(wsl(async () => `${mode}\n`))).toEqual({ main: MAIN, h0: HELPER });
  });

  it("容器的虛擬介面排在前面也不寫它", async () => {
    const interfaces = () => ({
      docker0: nic("172.17.0.1"),
      "br-0a1b2c": nic("172.18.0.1"),
      veth9f: nic("172.19.0.1"),
      virbr0: nic("192.168.122.1"),
      eth0: nic(MAIN),
    });
    expect(await read(wsl(async () => "mirrored", { interfaces }))).toEqual({ main: MAIN, h0: HELPER });
  });

  it("只剩虛擬介面是 null", async () => {
    const deps = fake({ "zz-ssh-alpha": G(HELPER) }, { interfaces: () => ({ docker0: nic("172.17.0.1") }) });
    expect(await read(deps)).toEqual({ main: null, h0: HELPER });
  });

  it("不在 WSL 不問網路模式", async () => {
    const deps = fake({ "zz-ssh-alpha": G(HELPER) });
    expect(await read(deps)).toEqual({ main: MAIN, h0: HELPER });
    expect(deps.wslMode).not.toHaveBeenCalled();
  });
});

describe("沒有登記輔機", () => {
  it.each([
    ["清單是空的", () => configFile([])],
    ["設定檔不存在", () => join(tmpdir(), "addr-nonexistent", "factory.json")],
    ["寫錯一台就整份不算", () => configFile(["zz-ssh-alpha", "-zz"])],
  ])("%s：回空的，什麼都沒讀", async (_what, file) => {
    const deps = fake({ "zz-ssh-alpha": G(HELPER) }, { configFile: file() });
    expect(await read(deps)).toEqual({});
    for (const f of [deps.interfaces, deps.isWsl, deps.wslMode, deps.sshConfig, deps.lookup]) expect(f).not.toHaveBeenCalled();
  });
});

describe("請求預算", () => {
  const counted = () => fake({ "zz-ssh-alpha": G("192.0.2.99", "zz-hop"), "zz-hop": G(HELPER) });

  it("60 秒內叫 10 次，ssh -G 次數跟叫 1 次一樣", async () => {
    let at = 1_000_000;
    const deps = { ...counted(), now: () => at };
    const reader = createAddressReader(deps);
    await reader();
    const once = deps.sshConfig.mock.calls.length;
    expect(once).toBe(2);
    for (let i = 0; i < 9; i += 1) {
      at += 6_000;
      expect(await reader()).toEqual({ main: MAIN, h0: HELPER });
    }
    expect(deps.sshConfig).toHaveBeenCalledTimes(once);
    expect(deps.interfaces).toHaveBeenCalledTimes(1);
  });

  it("同時進來的請求共用同一次讀取", async () => {
    const deps = counted();
    const reader = createAddressReader(deps);
    const all = await Promise.all([reader(), reader(), reader()]);
    expect(all).toEqual(Array(3).fill({ main: MAIN, h0: HELPER }));
    expect(deps.sshConfig).toHaveBeenCalledTimes(2);
  });

  it("超過 60 秒重讀，網路介面換了就寫新的", async () => {
    let at = 1_000_000;
    let address = MAIN;
    const deps = { ...counted(), now: () => at, interfaces: () => ({ eth0: nic(address) }) };
    const reader = createAddressReader(deps);
    await reader();
    address = "192.168.50.11";
    at += 60_001;
    expect(await reader()).toEqual({ main: "192.168.50.11", h0: HELPER });
    expect(deps.sshConfig).toHaveBeenCalledTimes(4);
  });
});

describe("系統的讀法", () => {
  it("ssh 只跑 -G、wslinfo 只問網路模式，目標放在 -- 後面", async () => {
    const run = vi.fn(async () => "out");
    const deps = systemAddressDeps("factory.json", run);
    await deps.sshConfig("zz-ssh-alpha");
    await deps.wslMode();
    expect(run.mock.calls).toEqual([
      ["ssh", ["-G", "--", "zz-ssh-alpha"]],
      ["wslinfo", ["--networking-mode"]],
    ]);
    expect(deps.configFile).toBe("factory.json");
  });
});
