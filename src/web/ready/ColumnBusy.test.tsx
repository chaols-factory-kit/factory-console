// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { ColumnBusyScope, useBusy } from "./ColumnBusy.tsx";
import { ReadyRegistry, useIsReady } from "./ReadyRegistry.tsx";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
});

function Probe(): ReactNode {
  return <p data-testid="probe" data-ready={useIsReady() ? "true" : undefined} />;
}

// 同一個旗標畫骨架，也報忙。
function Part({ loading }: { loading: boolean }): ReactNode {
  const wait = useBusy(loading);
  return wait ? <div role="status" aria-label="讀取中" /> : <p>讀完</p>;
}

function Page({ left, middle }: { left: boolean; middle: boolean }): ReactNode {
  return (
    <ReadyRegistry routeKey="t">
      <ColumnBusyScope name="col-left">
        <Part loading={left} />
      </ColumnBusyScope>
      <ColumnBusyScope name="col-middle">
        <Part loading={middle} />
      </ColumnBusyScope>
      <Probe />
    </ReadyRegistry>
  );
}

function mount(node: ReactNode): (n: ReactNode) => void {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createTestRoot(host);
  act(() => root.render(node));
  return (n) => act(() => root.render(n));
}

const ready = (): string | null => document.querySelector("[data-testid=probe]")!.getAttribute("data-ready");
const skeletons = (): number => document.querySelectorAll('[role="status"]').length;

describe("ColumnBusyScope", () => {
  it("有一欄還在讀就不放；全部讀完才放，放的時候沒有骨架", () => {
    const rerender = mount(<Page left={false} middle={true} />);
    expect(ready()).toBeNull();
    expect(skeletons()).toBe(1);
    rerender(<Page left={false} middle={false} />);
    expect(ready()).toBe("true");
    expect(skeletons()).toBe(0);
  });

  it("第一次繪製就讀完的欄，也要等掛上之後才報完成", () => {
    mount(<Page left={false} middle={false} />);
    expect(ready()).toBe("true");
  });

  it("兩欄都還在讀，只讀完一欄不放", () => {
    const rerender = mount(<Page left={true} middle={true} />);
    rerender(<Page left={false} middle={true} />);
    expect(ready()).toBeNull();
  });

  it("沒有包在欄裡的元件什麼都不做", () => {
    mount(<Part loading={true} />);
    expect(skeletons()).toBe(1);
  });
});
