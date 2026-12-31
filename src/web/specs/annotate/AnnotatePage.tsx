import { Anchor, Button, Group, Stack, Text, Title } from "@mantine/core";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AnnotateMode, Pin, PlansResponse, SubmitBody } from "../../../shared/annotate.ts";
import type { EventResult, SpecFeature, Task } from "../../../shared/model.ts";
import { beginSpecDecision, settleSpecDecision, useSpecDecision } from "../../actions/decidedSpec.ts";
import { lockButton, settleButton } from "../../actions/sentDecision.ts";
import { getPlans, submitAnnotations } from "../../api.ts";
import { useSendFeed } from "../../feedback/SendFeed.tsx";
import { SHOWCASE } from "../../showcase/flag.ts";
import { Skel } from "../../skeleton/Skel.tsx";
import { useSeenAt } from "../../task/DecisionQueueContext.tsx";
import { approvableGate } from "../ApprovalBar.tsx";
import { AnnotationList, attachFiles, type Draft } from "./AnnotationList.tsx";
import { useFrameMessages } from "./useFrameMessages.ts";

const SEND_LABEL = "送出並退回 requirements";

// SpecPage 的入口。requirements 在等核准、有來源任務、而且方案目錄有 .html 才有按鈕。
// 方案清單只在符合前兩個條件時才讀，開頁面時一次。
export function AnnotateEntry({
  feature,
  task,
  onDone,
  fetchPlans,
}: {
  feature: SpecFeature;
  task?: Task;
  onDone?: () => void;
  fetchPlans?: () => Promise<PlansResponse>;
}) {
  const eligible = !SHOWCASE && feature.issue !== null && approvableGate(feature) === "requirements";
  const [plans, setPlans] = useState<PlansResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const decision = useSpecDecision(feature);
  const fetcher = useRef(fetchPlans);
  fetcher.current = fetchPlans;

  useEffect(() => {
    if (!eligible) return;
    let live = true;
    (fetcher.current ?? (() => getPlans(feature.name)))().then(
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
  }, [eligible, feature.name]);

  if (!eligible) return null;
  // 這一版決定過了：不再給入口。已經開著的標註畫面留著，送出結果還看得到。
  if (decision !== null && !open) return null;
  if (error !== null) return <Text role="alert">{error}</Text>;
  if (plans === null) {
    return (
      <div role="status" aria-label="讀取中">
        <Skel shape="pill" w="10em" h="2em" />
      </div>
    );
  }
  if (plans.plans.length === 0) return null;
  if (open) {
    return (
      <AnnotatePage
        feature={feature}
        {...(task === undefined ? {} : { task })}
        plans={plans}
        send={(b) => submitAnnotations(feature.name, b)}
        onClose={() => setOpen(false)}
        onDone={() => {
          setOpen(false);
          onDone?.();
        }}
      />
    );
  }
  return (
    <Group>
      <Button type="button" variant="default" onClick={() => setOpen(true)}>
        標註畫面方案
      </Button>
    </Group>
  );
}

export function AnnotatePage({
  feature,
  task,
  plans,
  send,
  onClose,
  onDone,
}: {
  feature: SpecFeature;
  task?: Task;
  plans: PlansResponse;
  send: (body: SubmitBody) => Promise<EventResult>;
  onClose: () => void;
  onDone: () => void;
}) {
  const names = plans.plans;
  const [cur, setCur] = useState(() => names.find((p) => p.ok)?.name ?? names[0]?.name ?? "");
  const [mode, setMode] = useState<Exclude<AnnotateMode, "off">>("element");
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [picked, setPicked] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<EventResult | null>(null);
  const feed = useSendFeed();
  // 按下那一刻的框：待決定列表的卡照它變灰。
  const seenAt = useSeenAt(feature.issue, task);
  const nextId = useRef(1);
  const frame = useRef<HTMLIFrameElement | null>(null);
  const curPlan = names.find((p) => p.name === cur);

  const post = useFrameMessages(frame, (msg) => {
    if (msg.type === "annotate:pick") {
      setDrafts((d) => [
        ...d,
        { id: nextId.current++, n: 0, plan: cur, kind: "element", selector: msg.selector, text: msg.text, rect: msg.rect, viewport: msg.viewport, note: "", images: [] },
      ]);
    } else if (msg.type === "annotate:region") {
      setDrafts((d) => [...d, { id: nextId.current++, n: 0, plan: cur, kind: "region", rect: msg.rect, viewport: msg.viewport, note: "", images: [] }]);
    }
  });

  // 編號是全部標註裡的位置加一。刪掉一個，後面的編號往前，所以重送釘。
  const pins = useMemo<Pin[]>(() => drafts.flatMap((d, i) => (d.plan === cur ? [{ n: i + 1, rect: d.rect }] : [])), [drafts, cur]);
  useEffect(() => {
    post({ type: "annotate:pins", pins });
  }, [pins, post]);
  useEffect(() => {
    post({ type: "annotate:mode", mode });
  }, [mode, post]);

  const update = useCallback((id: number, patch: (d: Draft) => Draft) => setDrafts((all) => all.map((d) => (d.id === id ? patch(d) : d))), []);

  const onFiles = useCallback(
    async (id: number, files: File[]) => {
      const base = drafts.find((d) => d.id === id);
      if (!base) return;
      const r = await attachFiles(base.images, files);
      update(id, (d) => ({ ...d, images: r.images, error: r.error }));
    },
    [drafts, update],
  );

  const empty = drafts.length === 0 && picked === null;

  const submit = async () => {
    setError(null);
    setPending(true);
    const body: SubmitBody = {
      picked,
      annotations: drafts.map((d, i) => ({
        n: i + 1,
        plan: d.plan,
        kind: d.kind,
        ...(d.kind === "element" ? { selector: d.selector, text: d.text } : {}),
        rect: d.rect,
        viewport: d.viewport,
        note: d.note,
        images: d.images,
      })),
      sha: feature.spec_json.sha,
      doc_sha: feature.files["requirements.md"]?.sha ?? "",
    };
    const id = feed.begin({
      task: feature.issue,
      actionKey: `${feature.issue ?? "-"}:annotate-requirements`,
      label: "標註並退回 requirements",
      doneLabel: "已退回 requirements",
    });
    // 結果回來之前版本可能換了：記在按下去的這一版。
    const at = feature;
    beginSpecDecision(at, "return");
    // 這也是一種退回：跟核准列的「退回」記同一把按鈕鎖。
    const lockKey = `${at.issue ?? "-"}:spec-return`;
    if (at.issue !== null) lockButton(lockKey, at.issue, seenAt);
    try {
      const r = await send(body);
      settleSpecDecision(at, r.ok);
      settleButton(lockKey, r.ok);
      if (r.ok) {
        feed.settle(id, { ok: true });
        setDone(r);
      } else {
        feed.settle(id, { ok: false, error: r.error });
        setError(r.error);
      }
    } catch (e) {
      settleSpecDecision(at, false);
      settleButton(lockKey, false);
      feed.settle(id, { ok: false, error: e instanceof Error ? e.message : String(e) });
      setError(`送不出去：${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setPending(false);
    }
  };

  return (
    <Stack component="section" gap="sm" aria-label="標註畫面方案">
      <Group justify="space-between" gap="xs">
        <Title order={3}>標註畫面方案</Title>
        <Button type="button" variant="default" size="xs" onClick={onClose}>
          關閉標註畫面
        </Button>
      </Group>

      <Group gap="xs" role="tablist" aria-label="方案">
        {names.map((p) => (
          <Button
            key={p.name}
            type="button"
            role="tab"
            size="xs"
            variant={p.name === cur ? "filled" : "default"}
            color={p.ok ? undefined : "red"}
            aria-selected={p.name === cur}
            data-name={p.name}
            data-ok={p.ok}
            onClick={() => setCur(p.name)}
          >
            {p.name}
          </Button>
        ))}
      </Group>
      {names
        .filter((p) => !p.ok)
        .map((p) => (
          <Text key={p.name} fz="xs" c="red.7" data-plan-error="">
            {p.name} 讀不到：{p.error ?? "原因不明"}
          </Text>
        ))}

      <Group align="flex-start" wrap="nowrap" gap="md">
        <Stack gap="xs" style={{ flex: 1 }} miw={0}>
          <Group gap="xs">
            <Button type="button" size="xs" variant={mode === "element" ? "filled" : "default"} aria-pressed={mode === "element"} onClick={() => setMode("element")}>
              點元素
            </Button>
            <Button type="button" size="xs" variant={mode === "region" ? "filled" : "default"} aria-pressed={mode === "region"} onClick={() => setMode("region")}>
              框區域
            </Button>
            <Button
              type="button"
              size="xs"
              variant="default"
              disabled={!curPlan?.ok}
              aria-pressed={picked === cur}
              onClick={() => setPicked((p) => (p === cur ? null : cur))}
            >
              {picked === cur ? "取消選這個" : "選這個方案"}
            </Button>
            <Text fz={13} c="dimmed">
              {picked === null ? "還沒選" : `已選 ${picked}`}
            </Text>
          </Group>
          {curPlan?.ok ? (
            <iframe
              key={cur}
              ref={frame}
              title={`方案 ${cur}`}
              src={`${plans.origin}/plan/${encodeURIComponent(feature.name)}/${encodeURIComponent(cur)}`}
              sandbox="allow-scripts"
              style={{ width: "100%", height: 560, border: "1px solid var(--mantine-color-default-border)", background: "#fff" }}
              onLoad={() => {
                post({ type: "annotate:mode", mode });
                post({ type: "annotate:pins", pins });
              }}
            />
          ) : (
            <Text role="alert">{cur ? `${cur} 讀不到：${curPlan?.error ?? "原因不明"}` : "沒有方案"}</Text>
          )}
          <Text fz={13} c="dimmed">
            方案在另一個來源的框架裡渲染，只標一打開就看得到的畫面。
          </Text>
        </Stack>

        <Stack gap="xs" w={340} style={{ flexShrink: 0 }}>
          <Text fz="md" fw={400}>
            標註（<span className="tabular-nums">{drafts.length}</span>）
          </Text>
          <AnnotationList
            items={drafts}
            disabled={pending || done !== null}
            onNote={(id, note) => update(id, (d) => ({ ...d, note }))}
            onFiles={(id, files) => void onFiles(id, files)}
            onRemoveImage={(id, k) => update(id, (d) => ({ ...d, images: d.images.filter((_, i) => i !== k), error: undefined }))}
            onDelete={(id) => setDrafts((all) => all.filter((d) => d.id !== id))}
          />
          <Button type="button" disabled={empty || pending || done !== null} onClick={() => void submit()}>
            {SEND_LABEL}
          </Button>
          {empty ? <Text fz={13} c="dimmed">沒有標註也沒選方案，沒有東西可退回</Text> : null}
          {picked === null && drafts.length > 0 ? <Text fz={13} c="dimmed">沒選方案也能送，意思是「都不對，照標註重畫」</Text> : null}
          {pending ? <Text>送出中</Text> : null}
          {error !== null ? <Text role="alert">{error}</Text> : null}
          {done?.ok ? (
            <Stack gap="xs">
              <Text>
                已送出，requirements 已退回。
                {done.url ? (
                  <>
                    {" "}
                    <Anchor href={done.url} target="_blank" rel="noreferrer">
                      看那則留言
                    </Anchor>
                  </>
                ) : null}
              </Text>
              <Button type="button" variant="default" onClick={onDone}>
                回規格頁
              </Button>
            </Stack>
          ) : null}
        </Stack>
      </Group>
    </Stack>
  );
}
