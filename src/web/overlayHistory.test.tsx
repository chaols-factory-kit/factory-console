// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { useBackCloses } from "./overlayHistory.ts";
import { cleanupTestRoots, createTestRoot } from "./testRoots.ts";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

const settle = (): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, 30))));

afterEach(async () => {
  expect(cleanupTestRoots()).toBe(0);
  // 卸載退的那一格還沒收到 popstate，等它收完再進下一條。
  await settle();
  document.body.innerHTML = "";
  window.history.replaceState(null, "");
  vi.restoreAllMocks();
});

function Win({ open, onClose, enabled = true }: { open: boolean; onClose: () => void; enabled?: boolean }): ReactNode {
  useBackCloses(open, onClose, enabled);
  return null;
}

function mount(): { render: (node: ReactNode) => void } {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  return { render: (node) => act(() => root.render(node)) };
}

// 往回能退幾步 = push 次數 − 已經退掉的次數。jsdom 的 history.length 不會因為退一格變小，所以不量它。
function track(): { steps: () => number } {
  let pushes = 0;
  const push = window.history.pushState.bind(window.history);
  vi.spyOn(window.history, "pushState").mockImplementation((s, t, u) => {
    pushes += 1;
    push(s, t, u);
  });
  let backs = 0;
  window.addEventListener("popstate", () => (backs += 1));
  return { steps: () => pushes - backs };
}

describe("useBackCloses", () => {
  it("手機版開視窗：多一步、網址不變", () => {
    const url = window.location.href;
    const t = track();
    const m = mount();
    m.render(<Win open onClose={() => {}} />);
    expect(t.steps()).toBe(1);
    expect(window.location.href).toBe(url);
    expect(window.history.state).toMatchObject({ overlay: 1 });
  });

  it("popstate 關視窗一次、網址不變", async () => {
    const url = window.location.href;
    const onClose = vi.fn();
    const m = mount();
    m.render(<Win open onClose={onClose} />);
    window.history.back();
    await settle();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(window.location.href).toBe(url);
  });

  it("叉叉關：退一格，onClose 不被叫", async () => {
    const onClose = vi.fn();
    const back = vi.spyOn(window.history, "back");
    const m = mount();
    m.render(<Win open onClose={onClose} />);
    m.render(<Win open={false} onClose={onClose} />);
    await settle();
    expect(back).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
    expect(window.history.state).toBeNull();
  });

  it("開關重複五次：往回能退的步數與開之前一樣", async () => {
    const t = track();
    const m = mount();
    for (let i = 0; i < 5; i++) {
      m.render(<Win open onClose={() => {}} />);
      m.render(<Win open={false} onClose={() => {}} />);
      await settle();
    }
    expect(t.steps()).toBe(0);
  });

  it("疊兩個視窗：一次 popstate 只關最上面一個", async () => {
    const a = vi.fn();
    const b = vi.fn();
    const m = mount();
    m.render(
      <>
        <Win open onClose={a} />
        <Win open onClose={b} />
      </>,
    );
    expect(window.history.state).toMatchObject({ overlay: 2 });
    window.history.back();
    await settle();
    expect(b).toHaveBeenCalledTimes(1);
    expect(a).not.toHaveBeenCalled();
  });

  // 外層視窗裡面後來又開一個（抽屜裡的「對應需求」）。整個外層收掉時，外層的收尾先跑。
  function Nested({ inner }: { inner: boolean }): ReactNode {
    useBackCloses(true, () => {}, true);
    return <Win open={inner} onClose={() => {}} />;
  }

  it("裡外兩個一起收掉：回到開之前那一筆", async () => {
    window.history.replaceState({ before: true }, "");
    const m = mount();
    m.render(<Nested inner={false} />);
    m.render(<Nested inner />);
    expect(window.history.state).toEqual({ before: true, overlay: 2 });
    m.render(null);
    await settle();
    expect(window.history.state).toEqual({ before: true });
  });

  it("裡外兩個一起收掉、但已經導到別的紀錄：一格都不退", async () => {
    const back = vi.spyOn(window.history, "back");
    const go = vi.spyOn(window.history, "go");
    const m = mount();
    m.render(<Nested inner={false} />);
    m.render(<Nested inner />);
    window.history.pushState(null, ""); // 開整頁
    m.render(null);
    await settle();
    expect(back).not.toHaveBeenCalled();
    expect(go).not.toHaveBeenCalled();
  });

  it("只收掉裡面那一個：退一格，外層還關得掉", async () => {
    const outer = vi.fn();
    function Pair({ inner }: { inner: boolean }): ReactNode {
      useBackCloses(true, outer, true);
      return <Win open={inner} onClose={() => {}} />;
    }
    const m = mount();
    m.render(<Pair inner={false} />);
    m.render(<Pair inner />);
    m.render(<Pair inner={false} />);
    await settle();
    expect(window.history.state).toMatchObject({ overlay: 1 });
    window.history.back();
    await settle();
    expect(outer).toHaveBeenCalledTimes(1);
  });

  it("state 已有記號：不再 push，並且回上一頁關得掉", async () => {
    window.history.replaceState({ overlay: 1 }, "");
    const push = vi.spyOn(window.history, "pushState");
    const onClose = vi.fn();
    const m = mount();
    m.render(<Win open onClose={onClose} />);
    expect(push).not.toHaveBeenCalled();
    window.history.pushState(null, "");
    window.history.back();
    await settle();
    // 退回到有記號的那一筆：深度 1 不小於 1，不關。
    expect(onClose).not.toHaveBeenCalled();
  });

  it("電腦版：不 push、不聽 popstate", async () => {
    const push = vi.spyOn(window.history, "pushState");
    const back = vi.spyOn(window.history, "back");
    const onClose = vi.fn();
    const m = mount();
    m.render(<Win open onClose={onClose} enabled={false} />);
    window.history.pushState(null, "");
    window.history.back();
    await settle();
    m.render(<Win open={false} onClose={onClose} enabled={false} />);
    expect(push).toHaveBeenCalledTimes(1); // 只有測試自己那一次
    expect(back).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("卸載時視窗還開著：退掉自己那一筆", async () => {
    const back = vi.spyOn(window.history, "back");
    const m = mount();
    m.render(<Win open onClose={() => {}} />);
    m.render(null);
    await settle();
    expect(back).toHaveBeenCalledTimes(1);
  });

  it("開著時已經導到別的紀錄：卸載不把導覽退掉", async () => {
    const back = vi.spyOn(window.history, "back");
    const m = mount();
    m.render(<Win open onClose={() => {}} />);
    window.history.pushState(null, ""); // 點進任務頁
    m.render(null);
    await settle();
    expect(back).not.toHaveBeenCalled();
  });
});
