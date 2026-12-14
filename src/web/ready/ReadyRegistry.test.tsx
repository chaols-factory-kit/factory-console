// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import type { Console } from "../../shared/model.ts";
import { MobileShell } from "../mobile/MobileShell.tsx";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { Shell } from "../Shell.tsx";
import { ReadyRegistry, useIsReady, useReadyNow, useReadyWhen } from "./ReadyRegistry.tsx";

const info: Console = { repo: "acme/widgets", has_credential: true, source: "seed", now: "2026-01-01T00:00:00Z", started_at: "2026-01-01T00:00:00Z" };

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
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
  globalThis.ResizeObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  document.head.innerHTML = "";
});

function Probe(): ReactNode {
  return <p data-testid="probe" data-ready={useIsReady() ? "true" : undefined} />;
}

function Item({ k, done }: { k: string; done: boolean }): ReactNode {
  useReadyWhen(k, done);
  return null;
}

function Now(): ReactNode {
  useReadyNow();
  return null;
}

function mount(node: ReactNode): (n: ReactNode) => void {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createTestRoot(host);
  act(() => root.render(node));
  return (n) => act(() => root.render(n));
}

const ready = (): string | null => document.querySelector("[data-testid=probe]")!.getAttribute("data-ready");

describe("ReadyRegistry", () => {
  it("沒登記不放", () => {
    mount(
      <ReadyRegistry routeKey="a">
        <Probe />
      </ReadyRegistry>,
    );
    expect(ready()).toBeNull();
  });

  it("一項未完成不放", () => {
    mount(
      <ReadyRegistry routeKey="a">
        <Item k="x" done />
        <Item k="y" done={false} />
        <Probe />
      </ReadyRegistry>,
    );
    expect(ready()).toBeNull();
  });

  it("全部完成放", () => {
    mount(
      <ReadyRegistry routeKey="a">
        <Item k="x" done />
        <Item k="y" done />
        <Probe />
      </ReadyRegistry>,
    );
    expect(ready()).toBe("true");
  });

  it("useReadyNow 直接完成", () => {
    mount(
      <ReadyRegistry routeKey="a">
        <Now />
        <Probe />
      </ReadyRegistry>,
    );
    expect(ready()).toBe("true");
  });

  it("完成後某項變未完成仍放，項目卸載也仍放", () => {
    const render = mount(
      <ReadyRegistry routeKey="a">
        <Item k="x" done />
        <Probe />
      </ReadyRegistry>,
    );
    expect(ready()).toBe("true");
    render(
      <ReadyRegistry routeKey="a">
        <Item k="x" done={false} />
        <Probe />
      </ReadyRegistry>,
    );
    expect(ready()).toBe("true");
    render(
      <ReadyRegistry routeKey="a">
        <Probe />
      </ReadyRegistry>,
    );
    expect(ready()).toBe("true");
  });

  it("routeKey 變了清掉，新頁讀完才放", () => {
    const render = mount(
      <ReadyRegistry routeKey="a">
        <Item k="x" done />
        <Probe />
      </ReadyRegistry>,
    );
    expect(ready()).toBe("true");
    render(
      <ReadyRegistry routeKey="b">
        <Item k="y" done={false} />
        <Probe />
      </ReadyRegistry>,
    );
    expect(ready()).toBeNull();
    render(
      <ReadyRegistry routeKey="b">
        <Item k="y" done />
        <Probe />
      </ReadyRegistry>,
    );
    expect(ready()).toBe("true");
  });
});

describe("外殼", () => {
  it("電腦外殼：沒有登記時 main 沒有 data-ready 屬性；登記完成後有", () => {
    const wrap = (done: boolean | null): ReactNode => (
      <Providers>
        <ReadyRegistry routeKey="home">
          {done === null ? null : <Item k="x" done={done} />}
          <Shell info={info} route={{ page: "home" }}>
            <p>內容</p>
          </Shell>
        </ReadyRegistry>
      </Providers>
    );
    const render = mount(wrap(null));
    const main = (): Element => document.querySelector("main")!;
    expect(main().hasAttribute("data-ready")).toBe(false);
    render(wrap(false));
    expect(main().hasAttribute("data-ready")).toBe(false);
    render(wrap(true));
    expect(main().getAttribute("data-ready")).toBe("true");
  });

  it("手機外殼：沒有登記時 main 沒有 data-ready 屬性；登記完成後有", () => {
    const wrap = (done: boolean | null): ReactNode => (
      <Providers>
        <ReadyRegistry routeKey="m-more">
          {done === null ? null : <Item k="x" done={done} />}
          <MobileShell route={{ page: "m-more" }}>
            <p>內容</p>
          </MobileShell>
        </ReadyRegistry>
      </Providers>
    );
    const render = mount(wrap(null));
    const main = (): Element => document.querySelector("main")!;
    expect(main().hasAttribute("data-ready")).toBe(false);
    render(wrap(false));
    expect(main().hasAttribute("data-ready")).toBe(false);
    render(wrap(true));
    expect(main().getAttribute("data-ready")).toBe("true");
  });
});
