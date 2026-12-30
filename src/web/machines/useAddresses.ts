import { useEffect, useState } from "react";
import type { AddressesResponse } from "../../shared/machines.ts";
import { SHOWCASE } from "../showcase/flag.ts";

// 兩個選單共用（specs/machine-address design 第 6 節 B1）。withheld 是展示版：不發請求，不畫位址那一行。
export type AddressState = "withheld" | "loading" | "failed" | AddressesResponse["addresses"];

const FAILED = "位址讀取失敗";

// 預覽情境開關：網址的 seed-address 只認小寫字母與連字號。做法照 api.ts 的 machinesUrl。
export function addressesUrl(search: string): string {
  const raw = new URLSearchParams(search).get("seed-address");
  return raw !== null && /^[a-z-]+$/.test(raw) ? `/api/machines/addresses?seed-address=${raw}` : "/api/machines/addresses";
}

// 位址那一行寫什麼。undefined 是沒有那一行；空字串是那一行在、還沒讀到。
export function addressText(state: AddressState, key: string): string | undefined {
  if (state === "withheld") return undefined;
  if (state === "loading") return "";
  if (state === "failed") return FAILED;
  return state[key] || FAILED;
}

async function fetchAddresses(signal: AbortSignal): Promise<AddressState> {
  try {
    const res = await fetch(addressesUrl(window.location.search), { signal });
    if (!res.ok) return "failed";
    const addresses = ((await res.json()) as Partial<AddressesResponse> | null)?.addresses;
    return typeof addresses === "object" && addresses !== null ? addresses : "failed";
  } catch {
    return "failed";
  }
}

// enabled 變成 true 時讀一次。不輪詢：選單開著不重讀。
export function useAddresses(enabled: boolean): AddressState {
  const [state, setState] = useState<AddressState>("loading");
  useEffect(() => {
    if (!enabled || SHOWCASE) return;
    const ctl = new AbortController();
    void fetchAddresses(ctl.signal).then((next) => {
      if (!ctl.signal.aborted) setState(next);
    });
    return () => ctl.abort();
  }, [enabled]);
  return SHOWCASE ? "withheld" : state;
}
