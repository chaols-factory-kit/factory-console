import { useEffect, useId, useState, type ReactNode } from "react";

// 文件有流程圖才會渲染到這裡，mermaid 也才動態載入。嚴格模式：圖裡的 HTML 與腳本會被清掉。
type Result = { svg: string } | { error: string };

export function MermaidBlock({ source }: { source: string }): ReactNode {
  const id = "mmd-" + useId().replace(/[^a-zA-Z0-9]/g, "");
  const [result, setResult] = useState<Result | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const mermaid = (await import("mermaid")).default;
        mermaid.initialize({ startOnLoad: false, securityLevel: "strict" });
        const { svg } = await mermaid.render(id, source);
        if (alive) setResult({ svg });
      } catch (e) {
        if (alive) setResult({ error: e instanceof Error ? e.message : String(e) });
      }
    })();
    return () => {
      alive = false;
    };
  }, [id, source]);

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
  if (result === null) return <div className="mermaid-loading">流程圖載入中</div>;
  return <div className="mermaid-diagram" dangerouslySetInnerHTML={{ __html: result.svg }} />;
}
