import { useComputedColorScheme } from "@mantine/core";
import { useEffect, useId, useState, type ReactNode } from "react";
import { Skel } from "../skeleton/Skel.tsx";

// 文件有流程圖才會渲染到這裡，mermaid 也才動態載入。嚴格模式：圖裡的 HTML 與腳本會被清掉。
type Result = { svg: string } | { error: string };

export function MermaidBlock({ source }: { source: string }): ReactNode {
  const id = "mmd-" + useId().replace(/[^a-zA-Z0-9]/g, "");
  const [result, setResult] = useState<Result | null>(null);
  const scheme = useComputedColorScheme("light");

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const mermaid = (await import("mermaid")).default;
        mermaid.initialize({ startOnLoad: false, securityLevel: "strict", theme: scheme === "dark" ? "dark" : "default" });
        const { svg } = await mermaid.render(id, source);
        if (alive) setResult({ svg });
      } catch (e) {
        if (alive) setResult({ error: e instanceof Error ? e.message : String(e) });
      }
    })();
    return () => {
      alive = false;
    };
  }, [id, source, scheme]);

  if (result !== null && "error" in result) {
    return (
      <div className="mermaid-failed" role="alert">
        <p>流程圖畫不出來：{result.error}</p>
        <pre>
          <code>{source}</code>
        </pre>
      </div>
    );
  }
  if (result === null) return <DiagramSkel />;
  return <DiagramImage svg={result.svg} />;
}

function DiagramSkel(): ReactNode {
  return (
    <div className="mermaid-loading" role="status" aria-label="讀取中">
      <Skel h={120} w="100%" />
    </div>
  );
}

// 圖照原始大小顯示。比欄寬寬時最多縮到這個比例，再小就左右捲動。
const MIN_SCALE = 0.6;

function naturalWidth(svg: string): number | null {
  const m = /viewBox="\s*[-\d.]+[ ,]+[-\d.]+[ ,]+([\d.]+)[ ,]+[\d.]+\s*"/.exec(svg);
  const w = m ? Number(m[1]) : NaN;
  return Number.isFinite(w) && w > 0 ? w : null;
}

// SVG 做成 Blob 網址、用 <img> 顯示。不把 SVG 插進頁面：行內樣式會被 CSP 擋掉，插進頁面也要用 HTML 插入。
function DiagramImage({ svg }: { svg: string }): ReactNode {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    const u = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [svg]);
  if (url === null) return <DiagramSkel />;
  const w = naturalWidth(svg);
  const style =
    w === null ? undefined : { width: `${w}px`, maxWidth: "100%", minWidth: `${Math.round(w * MIN_SCALE)}px` };
  return (
    <div className="mermaid-diagram" style={{ overflowX: "auto" }}>
      <img src={url} alt="流程圖" style={style} />
    </div>
  );
}
