import { List, UnstyledButton } from "@mantine/core";
import { useState, type ReactNode } from "react";
import type { SpecFeature } from "../../shared/model.ts";
import { GATE_LABEL, gateStates, type Gate } from "../specs/ApprovalBar.tsx";
import { AnnotatableText } from "../article-annotate/AnnotatableText.tsx";
import { specDoc, specScope } from "../article-annotate/specDoc.ts";
import { ArticlePullSource } from "../article-lightbox/pullSource.tsx";
import { Text } from "../Text.tsx";
import { useIsMobile } from "../useIsMobile.ts";
import { ReqHits } from "./ReqHits.tsx";
import type { ReqJumpState } from "./reqJump.ts";
import { tocOf, type TocEntry } from "./titles.ts";

// 共用文件區：需求、畫面、設計、拆單四個分頁，加右側目錄。
export type DocTab = "requirements" | "screen" | "design" | "tasks";

const FILE: Record<Exclude<DocTab, "screen">, string> = {
  requirements: "requirements.md",
  design: "design.md",
  tasks: "tasks.md",
};

const STATE_LABEL = { approved: "已核准", waiting: "等你核准", unwritten: "還沒寫" } as const;

function stateOf(feature: SpecFeature, g: Gate): keyof typeof STATE_LABEL | null {
  const s = gateStates(feature);
  if (!s) return null;
  if (s[g].approved) return "approved";
  return s[g].generated ? "waiting" : "unwritten";
}

export function screenFiles(feature: SpecFeature): string[] {
  return Object.keys(feature.files).filter((f) => /^ui\/.+\.html$/.test(f));
}

export function SpecDocs({
  feature,
  errors = {},
  screen,
  narrow,
  initial = "requirements",
  tab: controlledTab,
  onTab,
  tasksView,
  tasksToc,
  toc: showToc = true,
  tabs: showTabs = true,
  annotate = false,
  reqJump = null,
}: {
  // 從拆單跳到需求的狀態。只有現在這一版才傳；active 有值時需求外面包標亮。
  reqJump?: ReqJumpState | null;
  // 文件可以選字加標註（要核准的規格才傳）。沒有來源任務的規格不標。已上線的唯讀頁不傳。
  annotate?: boolean;
  // 畫不畫分頁。任務頁左欄已經選好哪一份，傳 false；其他呼叫端不傳。
  tabs?: boolean;
  // 畫不畫自己的目錄。任務頁的目錄在右欄，傳 false。
  toc?: boolean;
  feature: SpecFeature;
  // 讀取失敗的文件與原因（鍵是分頁）。
  errors?: Partial<Record<DocTab, string>>;
  // 「畫面」分頁的內容。不傳就列出方案檔名。
  screen?: ReactNode;
  // 窄螢幕。不傳就讀視窗寬度。
  narrow?: boolean;
  initial?: DocTab;
  // 由外面決定開哪個分頁（任務頁規格站）。不傳就自己管。
  tab?: DocTab;
  onTab?: (t: DocTab) => void;
  // 拆單分頁的內容。不傳就是 tasks.md 全文。
  tasksView?: ReactNode;
  // 拆單分頁的目錄怎麼算。拆單全文的項目也是標題，傳 tocOfTasks。不傳就只列標題行。
  tasksToc?: (markdown: string) => TocEntry[];
}): ReactNode {
  const mobile = useIsMobile();
  const isNarrow = narrow ?? mobile;
  const screens = screenFiles(feature);
  const tabs: DocTab[] = ["requirements", ...(screens.length > 0 ? (["screen"] as const) : []), "design", "tasks"];
  const [picked, setPicked] = useState<DocTab>(initial);
  const want = controlledTab ?? picked;
  const tab = tabs.includes(want) ? want : "requirements";

  const label = (t: DocTab): string => (t === "screen" ? "畫面" : GATE_LABEL[t]);
  const file = tab === "screen" ? null : feature.files[FILE[tab]];
  // 只有需求那一份畫成左右對照。
  const criteria = tab === "requirements";
  const toc = !file || !showToc ? [] : tab === "tasks" && tasksToc ? tasksToc(file.content) : tocOf(file.content, true, criteria);

  let body: ReactNode;
  if (tab === "screen") {
    body = screen ?? (
      <List>
        {screens.map((f) => (
          <List.Item key={f}>{f}</List.Item>
        ))}
      </List>
    );
  } else if (errors[tab] !== undefined) {
    body = <p role="alert">讀不到：{errors[tab]}</p>;
  } else if (!file) {
    body = <p role="alert">讀不到：沒有這份文件（{FILE[tab]}）</p>;
  } else if (tab === "tasks" && tasksView !== undefined) {
    body = tasksView;
  } else if (annotate && feature.issue !== null) {
    body = (
      <AnnotatableText
        doc={specDoc(feature, tab)}
        markdown={file.content}
        scope={specScope(feature)}
        textProps={{ spec: true, criteria }}
        mobile={mobile}
      />
    );
  } else {
    body = (
      <Text spec criteria={criteria}>
        {file.content}
      </Text>
    );
  }
  if (tab === "requirements" && file && errors[tab] === undefined && reqJump !== null && reqJump.active !== null) {
    body = (
      <ReqHits jump={reqJump.active} content={file.content} onBack={reqJump.back}>
        {body}
      </ReqHits>
    );
  }

  const tocNode =
    toc.length === 0 ? null : isNarrow ? (
      <details className="spec-toc" data-toc="top">
        <summary>目錄</summary>
        <TocList toc={toc} />
      </details>
    ) : (
      <nav className="spec-toc" data-toc="side" aria-label="目錄">
        <TocList toc={toc} />
      </nav>
    );

  // 規格裡的圖，從這份規格對應任務的最新 PR 找；蓋掉外層任務的來源。
  return (
    <ArticlePullSource issue={feature.issue}>
      <div className="spec-docs" data-narrow={isNarrow}>
        {showTabs ? (
        <div role="tablist">
          {tabs.map((t) => {
            const st = t === "screen" ? null : stateOf(feature, t);
            return (
              <UnstyledButton
                key={t}
                role="tab"
                aria-selected={t === tab}
                disabled={st === "unwritten"}
                onClick={() => {
                  setPicked(t);
                  onTab?.(t);
                }}
                px="sm"
                py="xs"
              >
                {label(t)}
                {st && <span className="spec-tab-state">{STATE_LABEL[st]}</span>}
              </UnstyledButton>
            );
          })}
        </div>
        ) : null}
        <div className="spec-docs-body" style={{ display: "flex", flexDirection: isNarrow ? "column" : "row-reverse", gap: 16 }}>
          {tocNode}
          <div role="tabpanel" data-doc={tab} style={{ flex: 1, minWidth: 0 }}>
            {body}
          </div>
        </div>
      </div>
    </ArticlePullSource>
  );
}

function TocList({ toc }: { toc: { depth: number; text: string; id: string }[] }): ReactNode {
  return (
    <List listStyleType="none">
      {toc.map((h, i) => (
        <List.Item key={i} style={{ marginLeft: (h.depth - 1) * 12 }}>
          <UnstyledButton data-toc-id={h.id} onClick={() => document.getElementById(h.id)?.scrollIntoView?.()}>
            {h.text}
          </UnstyledButton>
        </List.Item>
      ))}
    </List>
  );
}
