// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { MachineName } from "./MachineName.tsx";
import { addressesUrl, addressText, useAddresses, type AddressState } from "./useAddresses.ts";

// 位址的前端讀取與兩行名稱（specs/machine-address design 第 6 節 B1）。

const flag = vi.hoisted(() => ({ showcase: false }));
vi.mock("../showcase/flag.ts", () => ({
  get SHOWCASE() {
    return flag.showcase;
  },
}));

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  flag.showcase = false;
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

const BODY = { addresses: { main: "192.0.2.10", h0: null } };

const reply = (body: unknown = BODY, ok = true) => vi.fn(async (_url: string) => ({ ok, json: async () => body }) as Response);

function Rows({ enabled }: { enabled: boolean }) {
  const addresses = useAddresses(enabled);
  return (
    <>
      {["main", "h0"].map((key) => (
        <div key={key} data-row={key}>
          <MachineName label={key === "main" ? "主機" : "輔機"} address={addressText(addresses, key)} />
        </div>
      ))}
    </>
  );
}

async function mount(enabled = true) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  const render = async (on: boolean) => {
    await act(async () => {
      root.render(<Rows enabled={on} />);
    });
  };
  await render(enabled);
  const lines = () => [...host.querySelectorAll("[data-machine-address]")].map((e) => e.textContent);
  return { host, render, lines };
}

describe("addressesUrl", () => {
  it("只帶小寫字母與連字號的 seed-address", () => {
    expect(addressesUrl("?seed-address=fail-main")).toBe("/api/machines/addresses?seed-address=fail-main");
    for (const q of ["", "?seed-address=LONG", "?seed-address=../x", "?seed-address=a%26b%3D1"]) {
      expect(addressesUrl(q)).toBe("/api/machines/addresses");
    }
  });
});

describe("addressText", () => {
  it.each<[AddressState, string, string | undefined]>([
    ["withheld", "main", undefined],
    ["loading", "main", ""],
    ["failed", "main", "位址讀取失敗"],
    [{ main: null }, "main", "位址讀取失敗"],
    [{ main: "192.0.2.10" }, "h0", "位址讀取失敗"],
    [{ main: "192.0.2.10" }, "main", "192.0.2.10"],
  ])("%j 的 %s", (state, key, text) => {
    expect(addressText(state, key)).toBe(text);
  });
});

describe("兩個選單共用的名稱與位址", () => {
  it("展示版：只有名稱，沒有位址那一行，一次請求都沒有", async () => {
    flag.showcase = true;
    const fetch = reply();
    vi.stubGlobal("fetch", fetch);
    const { host, render, lines } = await mount();
    await render(true);
    expect(lines()).toEqual([]);
    expect(host.textContent).toBe("主機輔機");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("還沒讀到：第二行在、是空的", async () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => {})));
    const { lines } = await mount();
    expect(lines()).toEqual(["", ""]);
  });

  it("有值寫位址，null 寫位址讀取失敗", async () => {
    vi.stubGlobal("fetch", reply());
    const { host, lines } = await mount();
    expect(lines()).toEqual(["192.0.2.10", "位址讀取失敗"]);
    expect(host.querySelector('[data-row="main"]')?.textContent).toBe("主機192.0.2.10");
  });

  it.each([
    ["回應不是 2xx", reply(BODY, false)],
    ["回應讀不懂", reply({ removed: "x" })],
    ["連不上", vi.fn(async () => Promise.reject(new Error("x")))],
  ])("%s：兩行都寫位址讀取失敗", async (_what, fetch) => {
    vi.stubGlobal("fetch", fetch);
    const { lines } = await mount();
    expect(lines()).toEqual(["位址讀取失敗", "位址讀取失敗"]);
  });

  it("開著期間畫面重畫好幾輪，介面只被叫 1 次", async () => {
    const fetch = reply();
    vi.stubGlobal("fetch", fetch);
    const { render } = await mount();
    for (let i = 0; i < 5; i += 1) await render(true);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("enabled 變成 true 才讀", async () => {
    const fetch = reply();
    vi.stubGlobal("fetch", fetch);
    const { render, lines } = await mount(false);
    expect(fetch).not.toHaveBeenCalled();
    await render(true);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(lines()).toEqual(["192.0.2.10", "位址讀取失敗"]);
  });

  it("網址上的 seed-address 帶給介面", async () => {
    window.history.replaceState(null, "", "/?seed-address=long#/");
    const fetch = reply();
    vi.stubGlobal("fetch", fetch);
    await mount();
    expect(fetch.mock.calls[0]?.[0]).toBe("/api/machines/addresses?seed-address=long");
  });

  it("位址那一行行高固定（空著也占高度），不折行、不截斷", () => {
    const css = readFileSync(join(import.meta.dirname, "MachineName.module.css"), "utf8");
    const rule = /\.address\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(rule).toMatch(/\bheight: 16px;/);
    expect(rule).toMatch(/line-height: 16px;/);
    expect(rule).toMatch(/white-space: nowrap;/);
    expect(css).not.toMatch(/text-overflow|overflow:/);
  });
});
