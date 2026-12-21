// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import type { MediaAnnotation } from "../article-annotate/types.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { TestShell } from "../testing.tsx";
import { MarkList } from "./MarkList.tsx";
import { useVideoMarks } from "./useVideoMarks.ts";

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
afterEach(() => {
  expect(cleanupTestRoots()).toBe(0);
  document.body.innerHTML = "";
});

const mk = (id: string, start: number, end: number): MediaAnnotation => ({
  kind: "media",
  id,
  doc: "media:7",
  place: "v.webm",
  file: "v.webm",
  rect: { x: 0, y: 0, w: 10, h: 10 },
  size: { w: 100, h: 100 },
  t: { start, end },
  note: id,
});
const marks = [mk("a", 10, 20), mk("b", 30, 30)];

class FakeVideo extends EventTarget {
  currentTime = 0;
  duration = 60;
}

describe("useVideoMarks", () => {
  it("timeupdate 連發一百次，列表重畫次數不超過亮起集合改變的次數", async () => {
    const video = new FakeVideo();
    let renders = 0;
    let changes = 0;
    let last = "";
    const Probe = (): ReactNode => {
      const { active } = useVideoMarks(video as unknown as HTMLVideoElement, marks);
      return (
        <ListCounter
          active={active}
          onRender={() => {
            renders++;
            const k = active.join(",");
            if (k !== last) changes++;
            last = k;
          }}
        />
      );
    };
    const host = document.createElement("div");
    document.body.append(host);
    const root = createTestRoot(host);
    await act(async () => {
      root.render(
        <TestShell>
          <Probe />
        </TestShell>,
      );
    });
    const base = renders;
    // 0 → 40 秒，每次 0.4 秒；只有進出 10–20 與 30±0.25 會改變
    for (let i = 0; i < 100; i++) {
      video.currentTime = i * 0.4;
      await act(async () => {
        video.dispatchEvent(new Event("timeupdate"));
      });
    }
    const newRenders = renders - base;
    // a 亮起、熄滅，b 亮起、熄滅：最多四次
    expect(newRenders).toBeLessThanOrEqual(4);
    expect(newRenders).toBeGreaterThan(0);
    expect(changes).toBeGreaterThan(0);
  });

});

function ListCounter({ active, onRender }: { active: string[]; onRender: () => void }): ReactNode {
  onRender();
  const noop = (): void => {};
  return <MarkList marks={marks} active={active} card={null} onJump={noop} onNote={noop} onCancel={noop} onEdit={noop} onSave={noop} onRemove={noop} />;
}
