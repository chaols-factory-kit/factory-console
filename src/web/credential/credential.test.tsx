// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Console, Quota } from "../../shared/model.ts";
import { Home } from "../Home.tsx";
import { Providers } from "../Providers.tsx";
import type { RelationsState } from "../relations/useRelations.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import type { VersionState } from "../version/useVersion.ts";
import { CredentialBanner, shouldShowCredentialBanner } from "./CredentialBanner.tsx";
import { credentialPrompt } from "./credentialPrompt.ts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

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
});

const STARTED = "2026-12-12T09:40:00.000Z";
const github = (has_credential: boolean): Console => ({
  repo: "example-org/factory-console",
  has_credential,
  source: "github",
  now: "2026-12-12T10:00:00.000Z",
  started_at: STARTED,
});
const seed: Console = { ...github(false), source: "seed" };
const version: VersionState = {
  loaded: null,
  current: { commit: "ab12cd3", merged_at: "2026-12-12T10:00:00.000Z", url: "https://example.test/c" },
};
const noVersion: VersionState = { loaded: null, current: null };
const loadedNoCred: RelationsState = { phase: "loaded", status: "no-credential", relations: {} };
const loadedOk: RelationsState = { phase: "loaded", status: "ok", relations: {} };

let host: HTMLDivElement;
beforeEach(() => {
  host = document.createElement("div");
  document.body.appendChild(host);
});
afterEach(() => {
  cleanupTestRoots();
  host.remove();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function mount(node: ReactNode): void {
  const root = createTestRoot(host);
  act(() => root.render(<Providers>{node}</Providers>));
}

const banner = (): Element | null => host.querySelector(".cred-banner");

describe("credentialPrompt", () => {
  const input = { repo: "example-org/factory-console", source: "github", version: version.current, startedAt: STARTED };
  it("含 repo、資料來源、版本與 commit、啟動時間、憑證從哪裡拿、修好要重啟", () => {
    const text = credentialPrompt(input);
    expect(text).toContain("example-org/factory-console");
    expect(text).toContain("github");
    expect(text).toContain("12-12 10:00");
    expect(text).toContain("ab12cd3");
    expect(text).toContain("12-12 09:40");
    expect(text).toContain("gh auth token");
    expect(text).toContain("重啟");
  });
  it("版本是 null 時寫版本未知，其餘照常", () => {
    const text = credentialPrompt({ ...input, version: null });
    expect(text).toContain("版本未知");
    expect(text).toContain("example-org/factory-console");
    expect(text).toContain("gh auth token");
    expect(text).toContain("12-12 09:40");
  });
  it("commit 是 null 也寫版本未知", () => {
    expect(credentialPrompt({ ...input, version: { commit: null } })).toContain("版本未知");
  });
  it("假 token 不會出現在輸出", () => {
    const fake = "ghp_FAKE_TOKEN_1234567890";
    const text = credentialPrompt({ ...input, ...({ token: fake } as object) });
    expect(text).not.toContain(fake);
  });
});

describe("shouldShowCredentialBanner", () => {
  it("github 沒憑證：要", () => {
    expect(shouldShowCredentialBanner(github(false), { phase: "loading" })).toBe(true);
  });
  it("github 有憑證：不要", () => {
    expect(shouldShowCredentialBanner(github(true), loadedOk)).toBe(false);
  });
  it("seed 而 relations 是 no-credential：要", () => {
    expect(shouldShowCredentialBanner(seed, loadedNoCred)).toBe(true);
  });
  it("seed 而 ok：不要", () => {
    expect(shouldShowCredentialBanner(seed, loadedOk)).toBe(false);
  });
});

describe("CredentialBanner", () => {
  it("沒憑證：全文一打開就在 DOM，不含 token", () => {
    mount(<CredentialBanner info={github(false)} version={version} relations={undefined} />);
    const el = banner();
    expect(el).not.toBeNull();
    const text = el?.textContent ?? "";
    expect(text).toContain("沒有憑證，大部分資料讀不到");
    expect(text).not.toContain("先處理這個");
    expect(text).not.toContain("只重新整理頁面不會好");
    expect(text).toContain("gh auth token");
    expect(text).toContain("重啟");
    expect(text).toContain("複製給 agent");
    expect(text).not.toMatch(/ghp_|gho_|github_pat_/);
  });
  it("主句與次要的字各在獨立元素，重級", () => {
    mount(<CredentialBanner info={github(false)} version={version} relations={undefined} />);
    const el = banner()!;
    expect(el.classList.contains("banner-heavy")).toBe(true);
    expect(el.querySelector(".banner-main")?.textContent).toBe("⚠ 沒有憑證，大部分資料讀不到");
    expect(el.querySelector(".banner-sub")?.textContent).toBe("修好 gh auth token 之後重啟控制台。");
  });
  it("有憑證：不在", () => {
    mount(<CredentialBanner info={github(true)} version={version} relations={loadedOk} />);
    expect(banner()).toBeNull();
  });
  it("info 還沒有：不在", () => {
    mount(<CredentialBanner info={null} version={version} relations={undefined} />);
    expect(banner()).toBeNull();
  });
  it("複製成功：按鈕寫已複製，約兩秒後回來", async () => {
    vi.useFakeTimers();
    const writeText = vi.fn(async () => {});
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    mount(<CredentialBanner info={github(false)} version={noVersion} relations={undefined} />);
    const btn = host.querySelector<HTMLButtonElement>(".cred-banner button");
    await act(async () => {
      btn?.click();
    });
    expect(writeText).toHaveBeenCalledTimes(1);
    const sent = (writeText.mock.calls as unknown as string[][])[0]?.[0] ?? "";
    expect(sent).toContain("版本未知");
    expect(host.querySelector(".cred-banner button")?.textContent).toBe("已複製");
    await act(async () => {
      vi.advanceTimersByTime(2100);
    });
    expect(host.querySelector(".cred-banner button")?.textContent).toBe("複製給 agent");
  });
  it("剪貼簿拒絕：寫複製失敗，並顯示那段話的文字區", async () => {
    vi.stubGlobal("navigator", { clipboard: { writeText: async () => { throw new Error("denied"); } } });
    mount(<CredentialBanner info={github(false)} version={version} relations={undefined} />);
    expect(host.querySelector("textarea")).toBeNull();
    await act(async () => {
      host.querySelector<HTMLButtonElement>(".cred-banner button")?.click();
    });
    expect(banner()?.textContent).toContain("複製失敗");
    const area = host.querySelector<HTMLTextAreaElement>(".cred-banner textarea");
    expect(area?.readOnly).toBe(true);
    expect(area?.value).toContain("example-org/factory-console");
  });
  it("剪貼簿不存在：同樣寫複製失敗", async () => {
    vi.stubGlobal("navigator", {});
    mount(<CredentialBanner info={github(false)} version={version} relations={undefined} />);
    await act(async () => {
      host.querySelector<HTMLButtonElement>(".cred-banner button")?.click();
    });
    expect(banner()?.textContent).toContain("複製失敗");
    expect(host.querySelector(".cred-banner textarea")).not.toBeNull();
  });
});

describe("Home 放標示", () => {
  const quota: Quota = { state: "low", remaining: 10, reset_at: "2026-12-12T11:00:00.000Z" };
  it("github 沒憑證：標示排在 QuotaBanner 之前", () => {
    mount(<Home tasks={[]} info={github(false)} version={version} quota={quota} />);
    const b = banner();
    const q = host.querySelector("[data-quota]");
    expect(b).not.toBeNull();
    expect(q).not.toBeNull();
    expect(b !== null && q !== null && (b.compareDocumentPosition(q) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0).toBe(true);
  });
  it("github 有憑證：沒有標示", () => {
    mount(<Home tasks={[]} info={github(true)} version={version} relations={loadedOk} />);
    expect(banner()).toBeNull();
  });
  it("seed 而 no-credential：有；seed 而 ok：沒有", () => {
    mount(<Home tasks={[]} info={seed} version={version} relations={loadedNoCred} />);
    expect(banner()).not.toBeNull();
    cleanupTestRoots();
    host.replaceChildren();
    mount(<Home tasks={[]} info={seed} version={version} relations={loadedOk} />);
    expect(banner()).toBeNull();
  });
});
