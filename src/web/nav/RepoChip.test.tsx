// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Console, VersionInfo } from "../../shared/model.ts";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import type { VersionState } from "../version/useVersion.ts";
import { RepoChip } from "./RepoChip.tsx";

beforeAll(() => {
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const info: Console = { repo: "o/r", has_credential: false, source: "seed", now: "2026-01-01T03:20:00Z", started_at: "2026-01-01T00:00:00Z" };

const C1 = "a".repeat(40);
const C2 = "b".repeat(40);
const v1: VersionInfo = { commit: C1, merged_at: "2026-01-01T10:05:00Z", url: `https://github.com/o/r/commit/${C1}` };
const v2: VersionInfo = { commit: C2, merged_at: "2026-01-02T11:30:00Z", url: `https://github.com/o/r/commit/${C2}` };
const none: VersionInfo = { commit: null };
const same: VersionState = { loaded: v1, current: v1 };
const newer: VersionState = { loaded: v1, current: v2 };

async function mount(props: { info?: Console | null; version?: VersionState; onReload?: () => void }): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(
      <Providers forceColorScheme="light">
        <p id="outside">外面</p>
        <RepoChip info={props.info === undefined ? info : props.info} version={props.version} onReload={props.onReload} />
      </Providers>,
    );
  });
  return host;
}

const chip = (h: HTMLElement): HTMLElement => h.querySelector<HTMLElement>(".repo-chip")!;
const button = (h: HTMLElement): HTMLButtonElement => h.querySelector<HTMLButtonElement>(".repo-chip-button")!;
const pop = (h: HTMLElement): HTMLElement | null => h.querySelector<HTMLElement>(".repo-popover");
const open = (h: HTMLElement): Promise<void> => act(async () => button(h).click());
const dots = (h: HTMLElement): HTMLElement[] => [...button(h).querySelectorAll<HTMLElement>(".repo-chip-dot")];

const hoverIn = (el: HTMLElement): Promise<void> =>
  act(async () => {
    el.dispatchEvent(new MouseEvent("mouseover", { bubbles: true, relatedTarget: document.body }));
  });
const key = (k: string): Promise<void> =>
  act(async () => {
    document.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));
  });

describe("RepoChip 平常的畫面", () => {
  it("選單沒開：圓鈕只有縮寫，aria-label 是全名", async () => {
    for (const has of [true, false]) {
      document.body.innerHTML = "";
      const h = await mount({ info: { ...info, repo: "factory-console", has_credential: has } });
      expect(pop(h)).toBeNull();
      expect(button(h).textContent).toBe("FC");
      expect(button(h).getAttribute("aria-label")).toBe("factory-console");
      expect(button(h).getAttribute("aria-expanded")).toBe("false");
      expect(button(h).className).toContain("round-btn");
    }
  });

  it("長 repo 名不改變圓鈕的 class", async () => {
    const a = await mount({ info: { ...info, repo: "a-b" } });
    const short = button(a).className;
    document.body.innerHTML = "";
    const b = await mount({ info: { ...info, repo: "a-very-long-repository-name-that-goes-on-and-on" } });
    expect(button(b).className).toBe(short);
    expect(button(b).textContent).toBe("AV");
  });

  it("info 是 null 或 repo 是空字串：停用的灰圓，沒有字、紅點、aria 開關屬性；hover、focus、click 都不開選單", async () => {
    for (const i of [null, { ...info, repo: "" }]) {
      document.body.innerHTML = "";
      const h = await mount({ info: i });
      expect(button(h).disabled).toBe(true);
      expect(button(h).textContent).toBe("");
      expect(button(h).hasAttribute("aria-label")).toBe(false);
      expect(button(h).hasAttribute("aria-expanded")).toBe(false);
      expect(button(h).hasAttribute("aria-controls")).toBe(false);
      expect(h.querySelector(".repo-chip-dot")).toBeNull();
      await hoverIn(chip(h));
      await act(async () => button(h).focus());
      await act(async () => button(h).click());
      expect(pop(h)).toBeNull();
    }
  });

  it("選單開著時 info 變成 null：選單消失；再給資料不會自動彈開", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createTestRoot(host);
    const render = (i: Console | null): Promise<void> =>
      act(async () => {
        root.render(
          <Providers forceColorScheme="light">
            <RepoChip info={i} />
          </Providers>,
        );
      });
    await render(info);
    await open(host);
    expect(pop(host)).not.toBeNull();
    await render(null);
    expect(pop(host)).toBeNull();
    await render(info);
    expect(pop(host)).toBeNull();
  });

  it("圓鈕是一顆 button；aria-controls 有值", async () => {
    const h = await mount({});
    expect(button(h).tagName).toBe("BUTTON");
    expect(button(h).getAttribute("type")).toBe("button");
    expect(button(h).getAttribute("aria-controls")).toBeTruthy();
  });
});

describe("RepoChip 點了才開", () => {
  it("點一下開、再點一下收；aria-expanded 跟著", async () => {
    const h = await mount({});
    await open(h);
    expect(pop(h)).not.toBeNull();
    expect(button(h).getAttribute("aria-expanded")).toBe("true");
    expect(pop(h)!.id).toBe(button(h).getAttribute("aria-controls"));
    await open(h);
    expect(pop(h)).toBeNull();
  });

  it("滑鼠移上去不開，鍵盤聚焦也不開", async () => {
    const h = await mount({});
    await hoverIn(chip(h));
    expect(pop(h)).toBeNull();
    await act(async () => button(h).focus());
    expect(pop(h)).toBeNull();
  });

  it("開了之後焦點離開不收", async () => {
    const h = await mount({});
    await open(h);
    await act(async () => button(h).blur());
    expect(pop(h)).not.toBeNull();
  });

  it("Escape 收", async () => {
    const h = await mount({});
    await open(h);
    await key("Escape");
    expect(pop(h)).toBeNull();
  });

  it("點外面收", async () => {
    const h = await mount({});
    await open(h);
    await act(async () => {
      h.querySelector("#outside")!.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    });
    expect(pop(h)).toBeNull();
  });

  it("點選單裡面不收", async () => {
    const h = await mount({});
    await open(h);
    await act(async () => {
      pop(h)!.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    });
    expect(pop(h)).not.toBeNull();
  });
});

describe("RepoChip 頂端身分", () => {
  it("縮寫圓圖、repo 名稱、帳號分開寫；名稱與帳號單行截斷並給 title", async () => {
    const h = await mount({ info: { ...info, repo: "owner/some-repo" } });
    await open(h);
    const p = pop(h)!;
    expect(p.querySelector(".repo-popover-avatar")!.textContent).toBe("SR");
    const name = p.querySelector<HTMLElement>(".repo-popover-repo")!;
    expect(name.textContent).toBe("some-repo");
    expect(name.getAttribute("title")).toBe("some-repo");
    const account = p.querySelector<HTMLElement>(".repo-popover-account")!;
    expect(account.textContent).toBe("owner");
    expect(account.getAttribute("title")).toBe("owner");
  });

  it("外部連結：新分頁、noopener noreferrer、有 aria-label、指到 repo 頁", async () => {
    const h = await mount({ info: { ...info, repo: "owner/some-repo" } });
    await open(h);
    const a = pop(h)!.querySelector<HTMLAnchorElement>("a.repo-popover-link")!;
    expect(a.getAttribute("href")).toBe("https://github.com/owner/some-repo");
    expect(a.getAttribute("target")).toBe("_blank");
    expect(a.getAttribute("rel")).toBe("noopener noreferrer");
    expect(a.getAttribute("aria-label")).toBeTruthy();
  });

  it("有憑證：沒有憑證列", async () => {
    const h = await mount({ info: { ...info, has_credential: true } });
    await open(h);
    expect(pop(h)!.querySelector('[data-top="credential"]')).toBeNull();
    expect(pop(h)!.textContent).not.toContain("GitHub 未登入");
    expect(pop(h)!.textContent).not.toContain("gh auth login");
  });

  it("沒有憑證：頂端下方兩行 `GitHub 未登入` 與 `gh auth login`", async () => {
    const h = await mount({});
    await open(h);
    const lines = [...pop(h)!.querySelectorAll('[data-top="credential"] > *')].map((e) => e.textContent);
    expect(lines).toEqual(["GitHub 未登入", "gh auth login"]);
  });

  it("選單裡不放更新時間，也沒有送出事件的表單", async () => {
    const h = await mount({});
    await open(h);
    expect(pop(h)!.textContent).not.toMatch(/更新/);
    expect(pop(h)!.querySelector("form, input")).toBeNull();
  });
});

describe("RepoChip 底部版本", () => {
  it("`版本 MM-DD HH:mm`，Code 樣式，提示給 commit 前 7 碼，點了在新分頁開 url", async () => {
    const h = await mount({ version: same });
    await open(h);
    const a = pop(h)!.querySelector<HTMLAnchorElement>("a.repo-popover-version")!;
    expect(a.textContent).toBe("版本 01-01 10:05");
    expect(a.querySelector("code")).not.toBeNull();
    expect(a.getAttribute("title")).toBe("a".repeat(7));
    expect(a.getAttribute("href")).toBe(v1.url);
    expect(a.getAttribute("target")).toBe("_blank");
    expect(a.getAttribute("rel")).toBe("noopener noreferrer");
  });

  it("有新版本：底部版本是這個分頁載入時的，不是 server 現在的", async () => {
    const h = await mount({ version: newer });
    await open(h);
    const a = pop(h)!.querySelector<HTMLAnchorElement>("a.repo-popover-version")!;
    expect(a.textContent).toBe("版本 01-01 10:05");
    expect(a.getAttribute("title")).toBe("a".repeat(7));
    expect(a.getAttribute("href")).toBe(v1.url);
    expect(pop(h)!.querySelector('[data-top="new-version"]')!.textContent).toContain("新版本 01-02 11:30");
  });

  it("commit 是 null：寫 `版本未知`，不是連結", async () => {
    const h = await mount({ version: { loaded: none, current: none } });
    await open(h);
    const el = pop(h)!.querySelector<HTMLElement>(".repo-popover-version")!;
    expect(el.textContent).toBe("版本未知");
    expect(el.tagName).not.toBe("A");
    expect(el.hasAttribute("href")).toBe(false);
  });

  it("還沒讀到版本：寫 `版本未知`", async () => {
    const h = await mount({});
    await open(h);
    expect(pop(h)!.querySelector(".repo-popover-version")!.textContent).toBe("版本未知");
  });
});

describe("RepoChip 新版本", () => {
  it("沒有新版本：沒有新版本那一列，沒有藍點", async () => {
    const h = await mount({ version: same, info: { ...info, has_credential: true } });
    expect(dots(h)).toHaveLength(0);
    await open(h);
    expect(pop(h)!.querySelector('[data-top="new-version"]')).toBeNull();
    expect(pop(h)!.textContent).not.toContain("重新整理");
  });

  it("任一邊 commit 是 null 不判新版本", async () => {
    for (const version of [{ loaded: none, current: v2 }, { loaded: v1, current: none }]) {
      document.body.innerHTML = "";
      const h = await mount({ version, info: { ...info, has_credential: true } });
      expect(dots(h)).toHaveLength(0);
      await open(h);
      expect(pop(h)!.querySelector('[data-top="new-version"]')).toBeNull();
    }
  });

  it("有新版本：頂端與用量之間多一列 `新版本 MM-DD HH:mm` 與 `重新整理`；選單不自己彈開", async () => {
    const h = await mount({ version: newer, info: { ...info, has_credential: true } });
    expect(pop(h)).toBeNull();
    await open(h);
    const row = pop(h)!.querySelector<HTMLElement>('[data-top="new-version"]')!;
    expect(row.textContent).toContain("新版本 01-02 11:30");
    expect([...row.querySelectorAll("button")].map((b) => b.textContent)).toEqual(["重新整理"]);
  });

  it("重新整理只呼叫 reload，沒有任何網路請求", async () => {
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    const onReload = vi.fn();
    const h = await mount({ version: newer, onReload });
    await open(h);
    await act(async () => pop(h)!.querySelector<HTMLButtonElement>('[data-top="new-version"] button')!.click());
    expect(onReload).toHaveBeenCalledTimes(1);
    expect(f).not.toHaveBeenCalled();
  });

  it("有新版本不自動重載", async () => {
    const onReload = vi.fn();
    await mount({ version: newer, onReload });
    expect(onReload).not.toHaveBeenCalled();
  });
});

describe("RepoChip 圓鈕的點", () => {
  it("沒憑證、沒新版本：只有紅點，aria-label `沒有憑證`", async () => {
    const h = await mount({ version: same });
    expect(dots(h).map((d) => d.getAttribute("aria-label"))).toEqual(["沒有憑證"]);
    expect(dots(h)[0]!.className).not.toContain("repo-chip-dot-new");
  });

  it("有憑證、有新版本：只有藍點，aria-label `有新版本`", async () => {
    const h = await mount({ version: newer, info: { ...info, has_credential: true } });
    expect(dots(h).map((d) => d.getAttribute("aria-label"))).toEqual(["有新版本"]);
    expect(dots(h)[0]!.className).toContain("repo-chip-dot-new");
  });

  it("沒憑證又有新版本：只亮紅點，新版本那一列照樣在", async () => {
    const h = await mount({ version: newer });
    expect(dots(h).map((d) => d.getAttribute("aria-label"))).toEqual(["沒有憑證"]);
    await open(h);
    expect(pop(h)!.querySelector('[data-top="new-version"]')).not.toBeNull();
  });

  it("有憑證、沒新版本：沒有點", async () => {
    const h = await mount({ version: same, info: { ...info, has_credential: true } });
    expect(dots(h)).toHaveLength(0);
  });
});

// jsdom 會把顏色正規化，所以拿同一個值先過一次 style 再比。
const norm = (c: string): string => {
  const el = document.createElement("i");
  el.style.backgroundColor = c;
  return el.style.backgroundColor;
};

describe("RepoChip 產品頭像", () => {
  const body = (root: ParentNode): HTMLElement => root.querySelector<HTMLElement>(".product-avatar-body")!;

  it("factory-console：綠底點點、藍圈水滴、黑字 FC", async () => {
    const h = await mount({ info: { ...info, repo: "o/factory-console", has_credential: true } });
    const av = button(h).querySelector<HTMLElement>(".product-avatar")!;
    expect(av.style.width).toBe("36px");
    expect(av.style.height).toBe("36px");
    expect(body(av).textContent).toBe("FC");
    expect(body(av).className).toContain("product-avatar-s3");
    expect(body(av).className).toContain("product-avatar-p2");
    expect(body(av).style.backgroundColor).toBe(norm("#52bd28"));
    expect(body(av).style.color).toBe(norm("#000"));
    expect(av.querySelector<HTMLElement>(".product-avatar-ring")!.style.background).toBe(norm("#2688d9"));
  });

  it("shop-admin：紫底素面、綠圈六角、白字 SA", async () => {
    const h = await mount({ info: { ...info, repo: "o/shop-admin", has_credential: true } });
    const av = button(h).querySelector<HTMLElement>(".product-avatar")!;
    expect(body(av).textContent).toBe("SA");
    expect(body(av).className).toContain("product-avatar-s2");
    expect(body(av).className).toContain("product-avatar-p0");
    expect(body(av).style.backgroundColor).toBe(norm("#7f28bd"));
    expect(body(av).style.color).toBe(norm("#fff"));
    expect(av.querySelector<HTMLElement>(".product-avatar-ring")!.style.background).toBe(norm("#26d950"));
  });

  it("右上角 36px、外圈 2.5px、縫 1.5px、字 13px", async () => {
    const h = await mount({ info: { ...info, has_credential: true } });
    const av = button(h).querySelector<HTMLElement>(".product-avatar")!;
    expect(av.querySelector<HTMLElement>(".product-avatar-gap")!.style.inset).toBe("2.5px");
    expect(body(av).style.inset).toBe("4px");
    expect(body(av).style.fontSize).toBe("13px");
  });

  it("選單裡 40px、字 14px", async () => {
    const h = await mount({ info: { ...info, has_credential: true } });
    await open(h);
    const av = pop(h)!.querySelector<HTMLElement>(".product-avatar")!;
    expect(av.style.width).toBe("40px");
    expect(av.style.height).toBe("40px");
    expect(body(av).style.fontSize).toBe("14px");
  });

  it("沒有資料：灰圓，不畫三層", async () => {
    const h = await mount({ info: null });
    expect(button(h).querySelector(".product-avatar-body")).toBeNull();
    expect(button(h).className).toContain("repo-chip-empty");
  });

  it("點用頭像的點樣式，位置不變", async () => {
    const h = await mount({});
    expect(dots(h)[0]!.className).toContain("product-avatar-dot");
    const h2 = await mount({ version: newer, info: { ...info, has_credential: true } });
    expect(dots(h2)[0]!.className).toContain("product-avatar-dot-new");
  });
});

describe("RepoChip 樣式規則", () => {
  const css = (): string => readFileSync(join(import.meta.dirname, "..", "styles.css"), "utf8");
  const block = (sel: string): string => new RegExp(`\\.${sel}\\s*\\{[^}]*\\}`).exec(css())?.[0] ?? "";

  it("styles.css：圓鈕沒有舊的圓框，hover 沒有背景色", () => {
    expect(block("repo-chip-button")).not.toMatch(/border:\s*1px/);
    expect(block("repo-chip-button")).not.toMatch(/background:\s*var/);
    expect(css()).not.toMatch(/\.repo-chip-button:hover/);
  });

  it("styles.css：圓鈕沒有自己的寬高（與鈴鐺共用 round-btn），紅點定位在圓鈕角上", () => {
    expect(block("repo-chip-button")).not.toMatch(/(^|[^-])(width|height):/);
    expect(block("repo-chip-dot")).toContain("position: absolute");
  });

  it("styles.css：選單固定 360px 寬；名稱與帳號單行截斷", () => {
    expect(block("repo-popover")).toMatch(/(^|[^-])width:\s*360px/);
    expect(block("repo-popover-clip")).toContain("text-overflow: ellipsis");
    expect(block("repo-popover-clip")).toContain("white-space: nowrap");
  });
});
