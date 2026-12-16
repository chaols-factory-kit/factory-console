import { List } from "@mantine/core";
import { useEffect, useState, type ReactNode } from "react";
import type { SpecFeature } from "../../shared/model.ts";
import { useReadyWhen } from "../ready/ReadyRegistry.tsx";
import { GATES, GATE_LABEL, gateStates } from "../specs/ApprovalBar.tsx";
import type { SpecItem } from "../../shared/update-log.ts";
import { Text } from "../Text.tsx";

const DOCS = ["requirements.md", "design.md", "tasks.md"] as const;

// 規格書清單。只讀，每一筆連到手機內頁。名稱與階段是別人寫的，當文字節點放。
export function MobileSpecs(): ReactNode {
  const [specs, setSpecs] = useState<SpecItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch("/api/specs");
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        setSpecs(((await res.json()) as { specs: SpecItem[] }).specs);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    })();
  }, []);
  useReadyWhen("specs", specs !== null || error !== null);
  if (error !== null) return <p role="alert">讀不到：{error}</p>;
  if (specs === null) return <p>讀取中</p>;
  if (specs.length === 0) return <p>沒有規格</p>;
  return (
    <List className="m-spec-list">
      {specs.map((s) => (
        <List.Item key={s.name}>
          <a href={`#/m/specs/${encodeURIComponent(s.name)}`}>{s.name}</a>
          {s.issue === null ? null : <span>　#{s.issue}</span>}
          {s.phase === null ? null : <span>　{s.phase}</span>}
        </List.Item>
      ))}
    </List>
  );
}

const BACK = (
  <a className="m-back" href="#/m/specs">
    ‹ 規格書
  </a>
);

// 規格書內頁。三道狀態與三份文件，只讀：沒有核准、沒有編輯、不畫 spec.json。
export function MobileSpecView({ name }: { name: string }): ReactNode {
  const [feature, setFeature] = useState<SpecFeature | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch(`/api/specs/${encodeURIComponent(name)}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        setFeature((await res.json()) as SpecFeature);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    })();
  }, [name]);

  useReadyWhen("spec", feature !== null || error !== null);
  if (error !== null) {
    return (
      <section>
        {BACK}
        <p role="alert">讀不到：{error}</p>
      </section>
    );
  }
  if (feature === null) {
    return (
      <section>
        {BACK}
        <p>讀取中</p>
      </section>
    );
  }
  const states = gateStates(feature);
  return (
    <section>
      {BACK}
      <h2>{feature.name}</h2>
      {states === null ? (
        <p role="alert">讀不到三道的狀態</p>
      ) : (
        <div className="m-steps">
          {GATES.map((g) => (
            <p key={g} data-gate={g}>
              {GATE_LABEL[g]}：{states[g].approved ? "已核准" : states[g].generated ? "待核准" : "還沒寫"}
            </p>
          ))}
        </div>
      )}
      {DOCS.map((f) => {
        const doc = feature.files[f];
        return (
          <article key={f} className="m-doc" aria-label={f} data-doc={f}>
            <h3>{f}</h3>
            {doc ? <Text>{doc.content}</Text> : <p>讀不到這份文件</p>}
          </article>
        );
      })}
    </section>
  );
}
