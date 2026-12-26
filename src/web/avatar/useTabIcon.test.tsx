// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { useTabIcon } from "./useTabIcon.ts";

const made: { url: string; blob: Blob }[] = [];
const revoked = vi.fn();

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

beforeEach(() => {
  made.length = 0;
  revoked.mockClear();
  URL.createObjectURL = (blob: Blob | MediaSource): string => {
    const url = `blob:icon${made.length + 1}`;
    made.push({ url, blob: blob as Blob });
    return url;
  };
  URL.revokeObjectURL = revoked;
});

afterEach(() => {
  cleanupTestRoots();
  document.head.innerHTML = "";
  document.body.innerHTML = "";
});

function Probe({ repo }: { repo: string }): null {
  useTabIcon(repo);
  return null;
}

async function mount(repo: string) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  const render = (next: string) => act(async () => root.render(<Probe repo={next} />));
  await render(repo);
  return { render, unmount: () => act(async () => root.unmount()) };
}

const links = () => document.head.querySelectorAll<HTMLLinkElement>('link[rel="icon"]');

// jsdom 的 Blob 沒有 text()。
const textOf = (blob: Blob): Promise<string> =>
  new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.readAsText(blob);
  });

describe("useTabIcon", () => {
  it.each(["", "org/"])("還沒讀到名稱（%j）：不放 link、不建網址", async (repo) => {
    await mount(repo);
    expect(links()).toHaveLength(0);
    expect(made).toHaveLength(0);
  });

  it("讀到名稱：放一個 SVG 的 blob 圖示", async () => {
    const view = await mount("");
    await view.render("org/shop-admin");
    expect(links()).toHaveLength(1);
    expect(links()[0]!.type).toBe("image/svg+xml");
    expect(links()[0]!.getAttribute("href")).toBe("blob:icon1");
    expect(made[0]!.blob.type).toBe("image/svg+xml");
    expect(await textOf(made[0]!.blob)).toContain("#7f28bd");
  });

  it("名稱換了：收回舊網址，換上新的，link 還是一個", async () => {
    const view = await mount("org/shop-admin");
    await view.render("org/factory-console");
    expect(revoked).toHaveBeenCalledWith("blob:icon1");
    expect(links()).toHaveLength(1);
    expect(links()[0]!.getAttribute("href")).toBe("blob:icon2");
  });

  it("卸載：link 拿掉、網址收回", async () => {
    const view = await mount("org/shop-admin");
    await view.unmount();
    expect(links()).toHaveLength(0);
    expect(revoked).toHaveBeenCalledWith("blob:icon1");
  });

  it("本來就有的 link：改它的內容，卸載時留著", async () => {
    const own = document.createElement("link");
    own.rel = "icon";
    document.head.append(own);
    const view = await mount("org/shop-admin");
    expect(links()).toHaveLength(1);
    expect(own.getAttribute("href")).toBe("blob:icon1");
    await view.unmount();
    expect(links()).toHaveLength(1);
    expect(own.hasAttribute("href")).toBe(false);
  });

  it("兩個 repo 只有 org 不同：同一段 SVG", async () => {
    await mount("one/shop-admin");
    await mount("two/shop-admin");
    expect(await textOf(made[0]!.blob)).toBe(await textOf(made[1]!.blob));
  });
});
