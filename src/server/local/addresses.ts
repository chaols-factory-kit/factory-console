// 每一台機器的位址（specs/machine-address design 第 6 節 B1）。
// 不連輔機、不讀金鑰：只問系統的 ssh -G 套用後的連線設定，它只印不連。
// 出去的值只有 IPv4 或 null。指令的輸出與錯誤訊息帶帳號與機器名稱，一律不往外帶、不寫日誌。
import { execFile } from "node:child_process";
import { lookup } from "node:dns/promises";
import { isIPv4 } from "node:net";
import { networkInterfaces, release, type NetworkInterfaceInfo } from "node:os";
import type { AddressesResponse } from "../../shared/machines.ts";
import { pickLanAddress } from "../pairing.ts";
import { readJsonCached } from "./fs-cache.ts";
import { registered } from "./machines.ts";

export interface AddressDeps {
  configFile: string;
  interfaces: () => Record<string, NetworkInterfaceInfo[] | undefined>;
  isWsl: () => boolean;
  // wslinfo --networking-mode 印出來的字。
  wslMode: () => Promise<string>;
  // ssh -G -- <target> 印出來的字。
  sshConfig: (target: string) => Promise<string>;
  // 名稱的 IPv4。
  lookup: (name: string) => Promise<string>;
  now?: () => number;
}

export type AddressReader = () => Promise<AddressesResponse["addresses"]>;

const CACHE_MS = 60_000;
const STEP_MS = 3_000;
// 容器的虛擬介面。它們的位址在區域網路上連不到。
const VIRTUAL = /^(docker|br-|veth|virbr)/;

// 回應的每一個值出去之前都過這裡：是 IPv4 而且不是本機位址，否則是 null。
export function publicIPv4(value: unknown): string | null {
  return typeof value === "string" && isIPv4(value) && !value.startsWith("127.") && !value.startsWith("0.") ? value : null;
}

function within<T>(work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error("超過時間")), STEP_MS);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

async function mainAddress(deps: AddressDeps): Promise<string | null> {
  // WSL 的內部位址跟區域網路位址長得一樣，只有網路模式分得出來。
  if (deps.isWsl()) {
    const mode = (await within(deps.wslMode())).trim();
    if (mode !== "mirrored" && mode !== "bridged") return null;
  }
  const real = Object.fromEntries(Object.entries(deps.interfaces()).filter(([name]) => !VIRTUAL.test(name)));
  return publicIPv4(pickLanAddress(real));
}

// 只取這兩行，其他丟掉。
function parseSsh(output: string): { hostname: string; proxyjump: string } {
  const found = { hostname: "", proxyjump: "" };
  for (const line of output.split("\n")) {
    const m = /^(hostname|proxyjump)\s+(.*)$/.exec(line.trim());
    if (m) found[m[1] as "hostname" | "proxyjump"] = (m[2] as string).trim();
  }
  return found;
}

// proxyjump 最後一段的主機名：去掉 ssh://、帳號@、:埠。
function lastHop(proxyjump: string): string {
  const last = (proxyjump.split(",").at(-1) ?? "").trim().replace(/^ssh:\/\//, "").replace(/\/$/, "");
  const host = last.slice(last.lastIndexOf("@") + 1);
  const bracket = /^\[(.*)\](:\d+)?$/.exec(host);
  return bracket ? (bracket[1] as string) : host.replace(/^([^:]*):\d+$/, "$1");
}

async function helperAddress(deps: AddressDeps, target: string): Promise<string | null> {
  const first = parseSsh(await within(deps.sshConfig(target)));
  let host = first.hostname;
  if (first.proxyjump !== "" && first.proxyjump !== "none") {
    const hop = lastHop(first.proxyjump);
    // 以 - 開頭會被當成 ssh 的選項。
    if (hop === "" || hop.startsWith("-")) return null;
    // 只做這一層。
    host = parseSsh(await within(deps.sshConfig(hop))).hostname;
  }
  if (host === "" || host.includes(":")) return null; // 冒號是 IPv6
  return publicIPv4(isIPv4(host) ? host : await within(deps.lookup(host)));
}

// 輔機的 ssh 目標，照登記順序。判法與派工同一份（registered）；讀不到就當沒有輔機。
function targets(configFile: string): string[] {
  try {
    const dispatch = (readJsonCached(configFile) as { dispatch?: { machines?: { ssh: string }[] } } | null)?.dispatch;
    // registered 是整份算或整份不算，順序不變，所以第 i 台就是清單的第 i 列。
    return registered(dispatch).map((_helper, i) => dispatch?.machines?.[i]?.ssh ?? "");
  } catch {
    return [];
  }
}

async function readAll(deps: AddressDeps, helpers: string[]): Promise<AddressesResponse["addresses"]> {
  const nothing = (): null => null;
  const entries = await Promise.all([
    mainAddress(deps)
      .catch(nothing)
      .then((v) => ["main", v] as const),
    ...helpers.map((target, i) =>
      helperAddress(deps, target)
        .catch(nothing)
        .then((v) => [`h${i}`, v] as const),
    ),
  ]);
  return Object.fromEntries(entries);
}

// 結果留 60 秒；讀取中進來的請求共用同一次。沒有輔機時什麼都不讀。
export function createAddressReader(deps: AddressDeps): AddressReader {
  const now = deps.now ?? Date.now;
  let held: { until: number; value: Promise<AddressesResponse["addresses"]> } | undefined;
  return () => {
    const helpers = targets(deps.configFile);
    if (helpers.length === 0) return Promise.resolve({});
    if (held && now() < held.until) return held.value;
    // readAll 每一台各自接住錯誤，不會失敗。
    const entry = { until: Number.POSITIVE_INFINITY, value: readAll(deps, helpers) };
    held = entry;
    void entry.value.then(() => {
      entry.until = now() + CACHE_MS;
    });
    return entry.value;
  };
}

type Run = (cmd: string, args: string[]) => Promise<string>;

// execFile，不經過 shell。
const runFile: Run = (cmd, args) =>
  new Promise((resolve, reject) => {
    execFile(cmd, args, { encoding: "utf8", timeout: STEP_MS }, (error, stdout) => {
      if (error) reject(new Error(`${cmd} 失敗`));
      else resolve(stdout);
    });
  });

export function systemAddressDeps(configFile: string, run: Run = runFile): AddressDeps {
  return {
    configFile,
    interfaces: () => networkInterfaces(),
    isWsl: () => release().toLowerCase().includes("microsoft"),
    wslMode: () => run("wslinfo", ["--networking-mode"]),
    sshConfig: (target) => run("ssh", ["-G", "--", target]),
    lookup: async (name) => (await lookup(name, { family: 4 })).address,
  };
}
