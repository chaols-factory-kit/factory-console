import { type CSSProperties, type RefObject, useLayoutEffect, useRef, useState } from "react";

// 量導覽裡「現在這一頁」那一格的位置，給標示元素用。
// 只在 currentKey、extraKey 變了，或容器、那一格的尺寸變了才量，不在每次 render 量。
type Box = { x: number; y: number; w: number; h: number };
type State = { box: Box; visible: boolean; instant: boolean } | null;

export type SlideIndicator = {
  style: CSSProperties | undefined;
  visible: boolean;
  instant: boolean;
};

const same = (a: Box, b: Box): boolean => a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;

export function useSlideIndicator(
  containerRef: RefObject<HTMLElement | null>,
  currentKey: string | null,
  extraKey: string,
): SlideIndicator {
  const [state, setState] = useState<State>(null);
  // 上一次量到的結果。null 表示現在不在導覽裡，或還沒量過。
  const last = useRef<Box | null>(null);

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (container === null) return;

    const target = (): HTMLElement | null =>
      currentKey === null ? null : container.querySelector<HTMLElement>('[aria-current="page"]');

    const measure = (): void => {
      const el = target();
      if (el === null) {
        last.current = null;
        setState((s) => (s === null || !s.visible ? s : { ...s, visible: false }));
        return;
      }
      const box: Box = { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight };
      const prev = last.current;
      // 第一次量到、從不在導覽回來、換行（offsetTop 不同）：這一次只淡入，不滑。
      const instant = prev === null || prev.y !== box.y;
      last.current = box;
      setState((s) => {
        if (s !== null && s.visible && same(s.box, box) && s.instant === instant) return s;
        return { box, visible: true, instant };
      });
    };

    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      const el = target();
      if (el === null) return;
      const prev = last.current;
      // 尺寸沒變就不動（observer 一掛上就會回報一次）。
      if (prev !== null && prev.x === el.offsetLeft && prev.y === el.offsetTop && prev.w === el.offsetWidth && prev.h === el.offsetHeight) return;
      measure();
    });
    ro.observe(container);
    const el = target();
    if (el !== null) ro.observe(el);
    return () => ro.disconnect();
  }, [containerRef, currentKey, extraKey]);

  if (state === null) return { style: undefined, visible: false, instant: false };
  const { box } = state;
  return {
    style: {
      "--ind-x": `${box.x}px`,
      "--ind-y": `${box.y}px`,
      "--ind-w": `${box.w}px`,
      "--ind-h": `${box.h}px`,
    } as CSSProperties,
    visible: state.visible,
    instant: state.instant,
  };
}
