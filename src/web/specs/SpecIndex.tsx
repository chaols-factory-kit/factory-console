import { List } from "@mantine/core";
import { useEffect, useState, type ReactNode } from "react";
import { useReadyWhen } from "../ready/ReadyRegistry.tsx";

export interface SpecItem {
  name: string;
  issue: number | null;
  phase: string | null;
}

export function SpecList({ specs }: { specs: SpecItem[] }): ReactNode {
  if (specs.length === 0) return <p>沒有規格</p>;
  return (
    <List>
      {specs.map((s) => (
        <List.Item key={s.name}>
          <a href={`#/specs/${encodeURIComponent(s.name)}`}>{s.name}</a>
          {s.issue === null ? null : <span>　#{s.issue}</span>}
          {s.phase === null ? null : <span>　{s.phase}</span>}
        </List.Item>
      ))}
    </List>
  );
}

// 讀列表再畫出來。讀失敗就顯示原因。
export function SpecIndex(): ReactNode {
  const [specs, setSpecs] = useState<SpecItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch("/api/specs");
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        setSpecs(((await res.json()) as { specs: SpecItem[] }).specs);
      } catch (e) {
        setError(`讀不到：${e instanceof Error ? e.message : String(e)}`);
      }
    })();
  }, []);
  useReadyWhen("specs", specs !== null || error !== null);
  if (error !== null) return <p role="alert">{error}</p>;
  if (specs === null) return <p>讀取中</p>;
  return <SpecList specs={specs} />;
}
