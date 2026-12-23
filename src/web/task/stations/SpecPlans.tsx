import { Button, Group, Text as MText } from "@mantine/core";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { PlansResponse } from "../../../shared/annotate.ts";
import { getPlans } from "../../api.ts";
import { Busy } from "../../ready/ColumnBusy.tsx";
import { Skel } from "../../skeleton/Skel.tsx";

// 畫面方案的只讀顯示：方案放進方案伺服器那個來源的框架裡，不管核准了沒有都看得到。
// 好幾個方案時用按鈕切換。標註入口另外放（AnnotateEntry），這裡不送任何東西。
export function SpecPlans({
  feature,
  fetchPlans,
}: {
  feature: string;
  fetchPlans?: () => Promise<PlansResponse>;
}): ReactNode {
  const [plans, setPlans] = useState<PlansResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cur, setCur] = useState<string | null>(null);
  const fetcher = useRef(fetchPlans);
  fetcher.current = fetchPlans;

  useEffect(() => {
    let live = true;
    (fetcher.current ?? (() => getPlans(feature)))().then(
      (p) => {
        if (!live) return;
        setPlans(p);
        setError(null);
      },
      (e: unknown) => {
        if (live) setError(`讀不到畫面方案：${e instanceof Error ? e.message : String(e)}`);
      },
    );
    return () => {
      live = false;
    };
  }, [feature]);

  if (error !== null) return <MText role="alert">{error}</MText>;
  if (plans === null) {
    return (
      <Busy>
        <div role="status" aria-label="讀取中">
          <Skel w="100%" h="12em" />
        </div>
      </Busy>
    );
  }
  if (plans.plans.length === 0) return <MText className="round-none">還沒有畫面方案</MText>;
  const name = cur ?? plans.plans.find((p) => p.ok)?.name ?? plans.plans[0]!.name;
  const plan = plans.plans.find((p) => p.name === name);
  return (
    <div data-block="spec-plans" aria-label="畫面方案">
      {plans.plans.length > 1 ? (
        <Group gap="xs" role="tablist" aria-label="方案">
          {plans.plans.map((p) => (
            <Button
              key={p.name}
              type="button"
              role="tab"
              size="xs"
              variant={p.name === name ? "filled" : "default"}
              aria-selected={p.name === name}
              data-name={p.name}
              onClick={() => setCur(p.name)}
            >
              {p.name}
            </Button>
          ))}
        </Group>
      ) : null}
      {plan?.ok === true ? (
        <iframe
          key={name}
          title={`方案 ${name}`}
          src={`${plans.origin}/plan/${encodeURIComponent(feature)}/${encodeURIComponent(name)}`}
          sandbox="allow-scripts"
          style={{ width: "100%", height: 560, border: "1px solid var(--mantine-color-default-border)", background: "#fff" }}
        />
      ) : (
        <MText role="alert">{`${name} 讀不到：${plan?.error ?? "原因不明"}`}</MText>
      )}
    </div>
  );
}
