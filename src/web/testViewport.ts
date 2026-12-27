// 測試用：可以轉向的假視窗。matchMedia 照現在的寬高回答；改大小時叫 change，再送 resize。

export interface Viewport {
  resize: (width: number, height: number) => void;
}

export function fakeViewport(init: { width: number; height: number; coarse: boolean }): Viewport {
  let { width, height } = init;
  const lists: { query: string; fns: Set<() => void>; was: boolean }[] = [];
  const matches = (query: string): boolean => {
    if (query === "(pointer: coarse)") return init.coarse;
    const m = /^\(max-width: ([\d.]+)px\)$/.exec(query);
    return m !== null && width <= Number(m[1]);
  };
  window.matchMedia = ((query: string) => {
    const list = { query, fns: new Set<() => void>(), was: matches(query) };
    lists.push(list);
    return {
      get matches() {
        return matches(query);
      },
      media: query,
      onchange: null,
      addEventListener: (_: string, fn: () => void): void => void list.fns.add(fn),
      removeEventListener: (_: string, fn: () => void): void => void list.fns.delete(fn),
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    } as unknown as MediaQueryList;
  }) as typeof window.matchMedia;
  Object.defineProperty(window, "innerWidth", { configurable: true, get: () => width });
  Object.defineProperty(window, "innerHeight", { configurable: true, get: () => height });
  return {
    resize(w, h) {
      width = w;
      height = h;
      for (const list of lists) {
        const now = matches(list.query);
        if (now === list.was) continue;
        list.was = now;
        for (const fn of [...list.fns]) fn();
      }
      window.dispatchEvent(new Event("resize"));
    },
  };
}
