import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AddressesResponse } from "../shared/machines.ts";
import type { AppOptions } from "./app.ts";
import { createAddressReader, type AddressDeps } from "./local/addresses.ts";
import { planAddressReader } from "./main.ts";
import { createConsoleApp } from "./scoped-app.ts";

// GET /api/machines/addresses（specs/machine-address design 第 6 節 B1）。

const ROOT = resolve(import.meta.dirname, "..", "..");
const SEED = join(ROOT, "seed");
const HOST = "127.0.0.1:4870";

const dirs: string[] = [];
afterEach(() => {
  while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
});

function app(over: Partial<AppOptions>) {
  return createConsoleApp({
    port: 4870,
    repo: "a/b",
    source: "github",
    hasCredential: () => false,
    webRoot: join(ROOT, "nonexistent"),
    seedDir: SEED,
    ...over,
  });
}

async function get(a: ReturnType<typeof app>, query = ""): Promise<{ text: string; body: AddressesResponse }> {
  const res = await a.request(`/api/machines/addresses${query}`, { headers: { Host: HOST } });
  expect(res.status).toBe(200);
  expect(res.headers.get("cache-control")).toBe("no-store");
  const text = await res.text();
  return { text, body: JSON.parse(text) as AddressesResponse };
}

// ssh -G 的輸出帶帳號、金鑰路徑、機器名稱。
const OUTPUT = [
  "host zz-ssh-alpha",
  "user zz-account",
  "hostname 192.0.2.21",
  "identityfile /home/zz-account/.ssh/zz_key",
  "userknownhostsfile /home/zz-account/.ssh/known_hosts",
  "hostkeyalias zz-box.example",
  "",
].join("\n");

function reader(sshConfig: AddressDeps["sshConfig"] = async () => OUTPUT, ssh: string[] = ["zz-ssh-alpha"]) {
  const dir = mkdtempSync(join(tmpdir(), "addr-route-"));
  dirs.push(dir);
  const configFile = join(dir, "factory.json");
  const machines = ssh.map((s, i) => ({ name: `zz-host-${i}`, ssh: s, slots: 4 }));
  writeFileSync(configFile, JSON.stringify({ dispatch: { parallel: 4, machines } }));
  return createAddressReader({
    configFile,
    interfaces: () => ({ eth0: [{ address: "192.168.50.10", family: "IPv4", internal: false, netmask: "", mac: "", cidr: null }] }),
    isWsl: () => false,
    wslMode: async () => "",
    sshConfig,
    lookup: async () => {
      throw new Error("查不到");
    },
  });
}

describe("github 模式", () => {
  it("回每一台的位址", async () => {
    const { body } = await get(app({ addresses: reader() }));
    expect(body).toEqual({ addresses: { main: "192.168.50.10", h0: "192.0.2.21" } });
  });

  it("不外流：帳號、金鑰路徑、機器名稱都不在回應裡", async () => {
    const { text } = await get(app({ addresses: reader() }));
    expect(text).toContain("192.0.2.21");
    expect(text).not.toContain("zz");
  });

  it("不外流：ssh 的錯誤訊息不出去", async () => {
    const failing = reader(async () => {
      throw new Error("zz-account@zz-host: Permission denied");
    });
    const { text, body } = await get(app({ addresses: failing }));
    expect(body).toEqual({ addresses: { main: "192.168.50.10", h0: null } });
    expect(text).not.toContain("zz");
  });

  it("讀取器給的值不是 IPv4 或是本機位址，出去是 null；不是機器的鍵不出去", async () => {
    const dirty = async () => ({ main: "127.0.0.1", h0: "zz-host", h1: "192.0.2.22", "zz-name": "192.0.2.23" });
    const { body } = await get(app({ addresses: dirty }));
    expect(body).toEqual({ addresses: { main: null, h0: null, h1: "192.0.2.22" } });
  });

  it("沒有登記輔機回空的", async () => {
    const sshConfig = vi.fn(async () => OUTPUT);
    const { text } = await get(app({ addresses: reader(sshConfig, []) }));
    expect(text).toBe('{"addresses":{}}');
    expect(sshConfig).not.toHaveBeenCalled();
  });

  it("沒有讀取器、讀取器丟錯都回空的", async () => {
    expect((await get(app({}))).body).toEqual({ addresses: {} });
    const broken = async () => {
      throw new Error("zz-host");
    };
    expect((await get(app({ addresses: broken }))).text).toBe('{"addresses":{}}');
  });

  it("不讀 seed-address", async () => {
    const { body } = await get(app({ addresses: reader() }), "?seed-address=long");
    expect(body.addresses["main"]).toBe("192.168.50.10");
  });
});

describe("預覽（seed 模式）", () => {
  // 注入了也不叫：預覽不讀真位址。
  const spy = vi.fn(async () => ({ main: "192.168.50.10" }));
  const seed = () => app({ source: "seed", addresses: spy });
  afterEach(() => {
    expect(spy).not.toHaveBeenCalled();
  });

  const FAKE = {
    default: { main: "192.0.2.10", h0: "192.0.2.21", h1: "192.0.2.22" },
    fail: { main: "192.0.2.10", h0: null, h1: "192.0.2.22" },
    "fail-main": { main: null, h0: "192.0.2.21", h1: "192.0.2.22" },
    long: { main: "255.255.255.255", h0: "255.255.255.255", h1: "255.255.255.255" },
  };

  it.each(Object.entries(FAKE))("seed-address=%s", async (name, addresses) => {
    expect((await get(seed(), `?seed-address=${name}`)).body).toEqual({ addresses });
  });

  it.each(["", "?seed-address=", "?seed-address=nope", "?seed-address=LONG", "?seed-address=../factory"])(
    "不認得的名稱回 default：%s",
    async (query) => {
      expect((await get(seed(), query)).body).toEqual({ addresses: FAKE.default });
    },
  );
});

describe("main.ts 建不建真的讀取器", () => {
  it("只在 github 模式建", () => {
    const made = async () => ({});
    const create = vi.fn(() => made);
    expect(planAddressReader("seed", ROOT, create)).toBeUndefined();
    expect(create).not.toHaveBeenCalled();
    expect(planAddressReader("github", "/x", create)).toBe(made);
    expect(create).toHaveBeenCalledWith(join("/x", ".factory", "factory.json"));
  });
});
