// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Console, VersionInfo } from "../../shared/model.ts";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { UsageMenuProvider } from "../usage/UsageMenuContext.tsx";
import type { VersionState } from "../version/useVersion.ts";
import { VersionProvider } from "../version/VersionContext.tsx";
import { MobileAvatar } from "./MobileAvatar.tsx";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
});

const settle = (): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, 30))));

afterEach(async () => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  await settle();
  document.body.innerHTML = "";
  window.history.replaceState(null, "");
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const withCred: Console = { repo: "acme/widgets", has_credential: true, source: "seed", now: "2026-01-01T00:00:00Z", started_at: "2026-01-01T00:00:00Z" };
const noCred: Console = { ...withCred, has_credential: false };

const C1 = "a".repeat(40);
const C2 = "b".repeat(40);
const v1: VersionInfo = { commit: C1, merged_at: "2026-01-01T10:05:00Z", url: `https://github.com/acme/widgets/commit/${C1}` };
const v2: VersionInfo = { commit: C2, merged_at: "2026-01-02T11:30:00Z", url: `https://github.com/acme/widgets/commit/${C2}` };
const same: VersionState = { loaded: v1, current: v1 };
const newer: VersionState = { loaded: v1, current: v2 };

async function mount(props: { info: Console | null; version?: VersionState; onReload?: () => void; onOpenChange?: (o: boolean) => void }): Promise<{ host: HTMLElement; unmount: () => Promise<void> }> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(
      <Providers forceColorScheme="light">
        <VersionProvider value={props.version ?? same}>
          <UsageMenuProvider value={{ state: { usage: null, stale: false }, onOpenChange: props.onOpenChange ?? (() => {}) }}>
            <MobileAvatar info={props.info} onReload={props.onReload} />
          </UsageMenuProvider>
        </VersionProvider>
      </Providers>,
    );
  });
  return { host, unmount: () => act(async () => root.unmount()) };
}

const button = (h: HTMLElement): HTMLButtonElement => h.querySelector<HTMLButtonElement>(".m-avatar")!;
const dialog = (): HTMLElement | null => document.querySelector<HTMLElement>('[role="dialog"]');
const click = (el: Element): Promise<void> => act(async () => (el as HTMLElement).click());
const dots = (h: HTMLElement): HTMLElement[] => [...button(h).querySelectorAll<HTMLElement>(".m-avatar-dot")];

describe("MobileAvatar 沒資料", () => {
  it("info 是 null：停用按鈕，點了不開", async () => {
    const { host } = await mount({ info: null });
    expect(button(host).disabled).toBe(true);
    await click(button(host));
    expect(dialog()).toBeNull();
  });
  it("repo 是空字串：停用按鈕，點了不開", async () => {
    const { host } = await mount({ info: { ...withCred, repo: "" } });
    expect(button(host).disabled).toBe(true);
    await click(button(host));
    expect(dialog()).toBeNull();
  });
});

describe("MobileAvatar 點", () => {
  it("四種組合：沒憑證、有新版本、兩者都有只畫紅點、都沒有", async () => {
    const a = await mount({ info: noCred, version: same });
    expect(dots(a.host).map((d) => d.getAttribute("aria-label"))).toEqual(["沒有憑證"]);
    document.body.innerHTML = "";
    const b = await mount({ info: withCred, version: newer });
    expect(dots(b.host).map((d) => d.getAttribute("aria-label"))).toEqual(["有新版本"]);
    document.body.innerHTML = "";
    const c = await mount({ info: noCred, version: newer });
    expect(dots(c.host).map((d) => d.getAttribute("aria-label"))).toEqual(["沒有憑證"]);
    document.body.innerHTML = "";
    const d = await mount({ info: withCred, version: same });
    expect(dots(d.host)).toHaveLength(0);
  });
});

const face = (root: ParentNode): HTMLElement => root.querySelector<HTMLElement>(".product-avatar")!;
const layer = (root: ParentNode, kind: string): HTMLElement => root.querySelector<HTMLElement>(`.product-avatar-${kind}`)!;

describe("MobileAvatar 頭像尺寸", () => {
  it("頂端：可點範圍 44px css、頭像 32px、外圈 2px、縫 1px、字 13px", async () => {
    const { host } = await mount({ info: withCred });
    const a = face(button(host));
    expect(a.style.width).toBe("32px");
    expect(a.style.height).toBe("32px");
    expect(layer(a, "gap").style.inset).toBe("2px");
    expect(layer(a, "body").style.inset).toBe("3px");
    expect(layer(a, "body").style.fontSize).toBe("13px");
    const css = readFileSync("src/web/mobile/mobile.css", "utf8");
    const rule = css.match(/\.m-header \.m-avatar \{[^}]*\}/)![0];
    expect(rule).toContain("width: 44px");
    expect(rule).toContain("height: 44px");
    expect(rule).not.toContain("border-radius");
    expect(css).not.toMatch(/\.m-header \.m-avatar:hover/);
  });

  it("選單：頭像 40px、字 14px", async () => {
    const { host } = await mount({ info: withCred });
    await click(button(host));
    const a = face(dialog()!);
    expect(a.style.width).toBe("40px");
    expect(layer(a, "body").style.fontSize).toBe("14px");
  });

  it("名稱算出的樣式：同名不同帳號相同，不同名稱不同", async () => {
    const a = await mount({ info: { ...withCred, repo: "x/shop-admin" } });
    const one = layer(button(a.host), "body").className;
    document.body.innerHTML = "";
    const b = await mount({ info: { ...withCred, repo: "y/shop-admin" } });
    expect(layer(button(b.host), "body").className).toBe(one);
    expect(layer(button(b.host), "body").textContent).toBe("SA");
  });

  it("沒資料：灰圓，不算樣式", async () => {
    const { host } = await mount({ info: null });
    expect(face(button(host)).classList.contains("product-avatar-empty")).toBe(true);
    expect(host.querySelector(".product-avatar-body")).toBeNull();
  });
});

describe("MobileAvatar 選單", () => {
  it("有資料時點了出現 dialog：名稱、帳號、GitHub 連結、即時用量、版本", async () => {
    const { host } = await mount({ info: withCred });
    expect(dialog()).toBeNull();
    await click(button(host));
    const d = dialog()!;
    expect(d.getAttribute("aria-modal")).toBe("true");
    expect(d.textContent).toContain("widgets");
    expect(d.textContent).toContain("acme");
    expect(d.querySelector<HTMLAnchorElement>('a[aria-label="在 GitHub 開 acme/widgets"]')!.href).toBe("https://github.com/acme/widgets");
    expect(d.querySelector('[aria-label="即時用量"]')).not.toBeNull();
    expect(d.textContent).toContain("版本");
    expect(d.textContent).not.toContain("GitHub 未登入");
    expect(d.textContent).not.toContain("重新整理");
  });

  it("沒憑證有「GitHub 未登入」", async () => {
    const { host } = await mount({ info: noCred });
    await click(button(host));
    expect(dialog()!.textContent).toContain("GitHub 未登入");
    expect(dialog()!.textContent).toContain("gh auth login");
  });

  it("有憑證而有新版本：新版本與「重新整理」；按了只呼叫 onReload，沒有任何 fetch", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const onReload = vi.fn();
    const { host } = await mount({ info: withCred, version: newer, onReload });
    await click(button(host));
    const d = dialog()!;
    expect(d.textContent).toContain("新版本");
    const reload = [...d.querySelectorAll("button")].find((b) => b.textContent === "重新整理")!;
    await click(reload);
    expect(onReload).toHaveBeenCalledTimes(1);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("長名稱的元素有 title 全文", async () => {
    const long = `${"o".repeat(40)}/${"r".repeat(80)}`;
    const { host } = await mount({ info: { ...withCred, repo: long } });
    await click(button(host));
    const titles = [...dialog()!.querySelectorAll("[title]")].map((e) => e.getAttribute("title"));
    expect(titles).toContain("r".repeat(80));
    expect(titles).toContain("o".repeat(40));
  });

  it("回上一頁：dialog 消失，history.state 回到原樣", async () => {
    window.history.replaceState({ keep: 1 }, "");
    const { host } = await mount({ info: withCred });
    await click(button(host));
    expect(window.history.state).toMatchObject({ keep: 1, overlay: 1 });
    window.history.back();
    await settle();
    expect(dialog()).toBeNull();
    expect(window.history.state).toEqual({ keep: 1 });
  });

  it("叉叉：dialog 消失，沒有多記一筆（往回能退的步數沒變）", async () => {
    let pushes = 0;
    const push = window.history.pushState.bind(window.history);
    vi.spyOn(window.history, "pushState").mockImplementation((s, t, u) => {
      pushes += 1;
      push(s, t, u);
    });
    let backs = 0;
    window.addEventListener("popstate", () => (backs += 1));
    const { host } = await mount({ info: withCred });
    await click(button(host));
    expect(pushes - backs).toBe(1);
    await click(dialog()!.querySelector('button[aria-label="關閉"]')!);
    await settle();
    expect(dialog()).toBeNull();
    expect(pushes - backs).toBe(0);
  });

  it("Escape 關閉", async () => {
    const { host } = await mount({ info: withCred });
    await click(button(host));
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(dialog()).toBeNull();
  });

  it("開關回報 onOpenChange：開 true、關 false、卸載也回報 false", async () => {
    const onOpenChange = vi.fn();
    const { host, unmount } = await mount({ info: withCred, onOpenChange });
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    await click(button(host));
    expect(onOpenChange).toHaveBeenLastCalledWith(true);
    await click(dialog()!.querySelector('button[aria-label="關閉"]')!);
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    await click(button(host));
    expect(onOpenChange).toHaveBeenLastCalledWith(true);
    await unmount();
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
  });
});
