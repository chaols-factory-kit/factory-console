// 畫流程圖的函式。mermaid.initialize 是全域的，所以一次只畫一張，每次畫之前先 initialize。
export type DiagramResult = { svg: string } | { error: string };

let queue: Promise<unknown> = Promise.resolve();

export function renderDiagram(source: string, theme: "default" | "dark", id: string): Promise<DiagramResult> {
  const run = async (): Promise<DiagramResult> => {
    try {
      const mermaid = (await import("mermaid")).default;
      mermaid.initialize({ startOnLoad: false, securityLevel: "strict", theme });
      const { svg } = await mermaid.render(id, source);
      // 嚴格模式清理 HTML 時會把 <br/> 寫回 <br>。<img> 只收合法的 XML，一個沒收尾整張就載不出來。
      return { svg: svg.replace(/<br(\s[^<>]*?)?\/?>/g, "<br$1/>") };
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) };
    }
  };
  const result = queue.then(run);
  queue = result;
  return result;
}

// 淺色版 SVG 的 Blob 網址，失敗回 null。呼叫的人負責 URL.revokeObjectURL。
export async function lightSvgUrl(source: string): Promise<string | null> {
  const id = "mmd-light-" + Math.random().toString(36).slice(2);
  const r = await renderDiagram(source, "default", id);
  if ("error" in r) return null;
  return URL.createObjectURL(new Blob([r.svg], { type: "image/svg+xml" }));
}
