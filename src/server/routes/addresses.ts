import { join } from "node:path";
import type { Hono } from "hono";
import type { AddressesResponse } from "../../shared/machines.ts";
import type { Source } from "../config.ts";
import { publicIPv4, type AddressReader } from "../local/addresses.ts";
import { readJsonCached } from "../local/fs-cache.ts";

export interface AddressRouteOptions {
  source: Source;
  // 真的讀取器。main.ts 只在 github 模式注入；seed 模式給了也不叫。
  addresses?: AddressReader;
  // seed/ 所在的目錄。預覽的假位址讀它底下的 addresses/。
  seedDir?: string;
}

// 預覽情境的名稱只認小寫字母與連字號，拼不出別的路徑。
const SCENARIO = /^[a-z-]+$/;
// 鍵同 MachineRow.key。
const MACHINE_KEY = /^(main|h\d+)$/;

function seedAddresses(seedDir: string, name: string): unknown {
  for (const file of SCENARIO.test(name) ? [name, "default"] : ["default"]) {
    try {
      return (readJsonCached(join(seedDir, "addresses", `${file}.json`)) as { addresses?: unknown } | null)?.addresses;
    } catch {
      // 不認得的名稱讀 default。
    }
  }
  return undefined;
}

// 出去的每一個鍵與值都在這裡過一次，不管是誰給的。
function outgoing(addresses: unknown): AddressesResponse {
  const entries = typeof addresses === "object" && addresses !== null ? Object.entries(addresses) : [];
  return {
    addresses: Object.fromEntries(entries.filter(([key]) => MACHINE_KEY.test(key)).map(([key, value]) => [key, publicIPv4(value)])),
  };
}

// 只有 GET。回應沒有錯誤訊息欄：錯誤訊息帶帳號與機器名稱。
export function registerAddressRoutes(app: Hono, opts: AddressRouteOptions): void {
  app.get("/api/machines/addresses", async (c) => {
    c.header("Cache-Control", "no-store");
    if (opts.source === "seed") {
      return c.json(outgoing(opts.seedDir ? seedAddresses(opts.seedDir, c.req.query("seed-address") ?? "") : undefined));
    }
    const addresses = await opts.addresses?.().catch(() => undefined);
    return c.json(outgoing(addresses));
  });
}
